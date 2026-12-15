package db

import (
	"context"
	"errors"
	"fmt"
	"sync"
	"time"

	"github.com/Netcracker/qubership-apihub/backend/api-linter-service/view"
	"github.com/go-pg/pg/v10"
	log "github.com/sirupsen/logrus"
)

const (
	poolSize   = 20
	maxRetries = 5

	pgErrorFieldCode           = 'C'
	pgCodeInvalidPassword      = "28P01"
	pgCodeInvalidAuthorization = "28000"

	// credentialsRefreshMinInterval limits how often the credentials are reread when the authentication keeps failing.
	credentialsRefreshMinInterval = 10 * time.Second
	// credentialsWatchInterval is how often the credentials source is polled for changes.
	credentialsWatchInterval = 15 * time.Second
	// retiredPoolCloseDelay gives queries that run on the replaced pool time to finish.
	retiredPoolCloseDelay = time.Minute
	// credentialsRereadDelay is the wait after an authentication error before the credentials are reread:
	// kubelet delivers a changed Secret to the pod with a delay after the operator changed the password.
	credentialsRereadDelay = 3 * time.Second
	// connectValidationAttempts is how many times the first connection is checked, with a reread of the
	// credentials after each authentication error.
	connectValidationAttempts = 3
	// connectValidationTimeout limits one check of the first connection.
	connectValidationTimeout = 5 * time.Second
)

// CredentialsReloader rereads the database credentials, e.g. from the Secret mounted by the DBaaS operator.
type CredentialsReloader func() (*view.DbCredentials, error)

type ConnectionProvider interface {
	GetConnection() *pg.DB
}

type connectionProviderImpl struct {
	mu          sync.RWMutex
	creds       view.DbCredentials
	db          *pg.DB
	reload      CredentialsReloader
	lastRefresh time.Time
	// rereadDelay is the wait before the credentials are reread after an authentication error.
	rereadDelay time.Duration
	// validateOnConnect makes the first connection run SELECT 1 and reread the credentials on an authentication error.
	validateOnConnect bool
}

// NewConnectionProvider creates the provider. When reload is not nil (DBaaS is enabled), the credentials are
// reread and the connection pool is replaced if they changed, either after a query fails with an
// authentication error or when the background watcher sees that the credentials source has changed.
func NewConnectionProvider(creds *view.DbCredentials, reload CredentialsReloader) ConnectionProvider {
	c := &connectionProviderImpl{creds: *creds, reload: reload}
	if reload != nil {
		c.rereadDelay = credentialsRereadDelay
		c.validateOnConnect = true
		go c.watchCredentials()
	}
	return c
}

func (c *connectionProviderImpl) GetConnection() *pg.DB {
	c.mu.RLock()
	db := c.db
	c.mu.RUnlock()
	if db != nil {
		return db
	}

	c.mu.Lock()
	defer c.mu.Unlock()
	if c.db == nil {
		if c.validateOnConnect {
			c.db = c.connectValidated()
		} else {
			c.db = c.connect(c.creds)
		}
	}
	return c.db
}

// connectValidated creates the first pool the way the DBaaS Postgres client of Netcracker does: it checks
// the connection and, if the database rejects the credentials, waits, rereads them and reconnects.
// Other errors (the database is not reachable yet) are left to the queries. The caller must hold c.mu.
func (c *connectionProviderImpl) connectValidated() *pg.DB {
	db := c.newPool(c.creds)
	for attempt := 1; attempt <= connectValidationAttempts; attempt++ {
		err := pingPool(db)
		if !isAuthenticationError(err) {
			break
		}
		log.Warnf("Database rejected the credentials on connect (attempt %d of %d): %v", attempt, connectValidationAttempts, err)
		time.Sleep(c.rereadDelay)
		newCreds, reloadErr := c.reload()
		if reloadErr != nil {
			log.Errorf("Cannot reread the database credentials: %v", reloadErr)
			continue
		}
		if *newCreds == c.creds {
			continue
		}
		log.Infof("Database credentials changed, reconnecting: host=%s port=%d name=%s user=%s",
			newCreds.Host, newCreds.Port, newCreds.Database, newCreds.Username)
		if closeErr := db.Close(); closeErr != nil {
			log.Errorf("Failed to close the rejected database pool: %v", closeErr)
		}
		c.creds = *newCreds
		db = c.newPool(c.creds)
	}
	db.AddQueryHook(&authErrorHook{cp: c, db: db})
	return db
}

func pingPool(db *pg.DB) error {
	ctx, cancel := context.WithTimeout(context.Background(), connectValidationTimeout)
	defer cancel()
	_, err := db.WithContext(ctx).Exec("SELECT 1")
	return err
}

func (c *connectionProviderImpl) newPool(creds view.DbCredentials) *pg.DB {
	return pg.Connect(&pg.Options{
		Addr:       fmt.Sprintf("%s:%d", creds.Host, creds.Port),
		User:       creds.Username,
		Password:   creds.Password,
		Database:   creds.Database,
		PoolSize:   poolSize,
		MaxRetries: maxRetries,
	})
}

func (c *connectionProviderImpl) connect(creds view.DbCredentials) *pg.DB {
	db := c.newPool(creds)
	if c.reload != nil {
		db.AddQueryHook(&authErrorHook{cp: c, db: db})
	}
	return db
}

// refreshCredentials replaces the pool failedDb with a new one built from the reread credentials.
// It waits before rereading, without holding the lock, because the Secret reaches the pod with a delay.
func (c *connectionProviderImpl) refreshCredentials(failedDb *pg.DB) {
	if !c.startRefresh(failedDb) {
		return
	}
	time.Sleep(c.rereadDelay)

	newCreds, err := c.reload()
	if err != nil {
		log.Errorf("Database authentication failed and the credentials cannot be reread: %v", err)
		return
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.db != failedDb {
		// Another goroutine has already replaced this pool.
		return
	}
	if *newCreds == c.creds {
		log.Warnf("Database authentication failed, but the credentials in the mounted Secret have not changed (user=%s)", newCreds.Username)
		return
	}
	c.replacePool(newCreds, "authentication error")
}

// startRefresh reports whether the caller has to reread the credentials for the failed pool.
func (c *connectionProviderImpl) startRefresh(failedDb *pg.DB) bool {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.db != failedDb || time.Since(c.lastRefresh) < credentialsRefreshMinInterval {
		return false
	}
	c.lastRefresh = time.Now()
	return true
}

// replacePool switches to a new connection pool built from newCreds. The caller must hold c.mu.
func (c *connectionProviderImpl) replacePool(newCreds *view.DbCredentials, reason string) {
	log.Infof("Database credentials changed (%s), reconnecting: host=%s port=%d name=%s user=%s",
		reason, newCreds.Host, newCreds.Port, newCreds.Database, newCreds.Username)
	retired := c.db
	c.creds = *newCreds
	if retired == nil {
		// Not connected yet, the new credentials are used by the first GetConnection.
		return
	}
	c.db = c.connect(c.creds)
	time.AfterFunc(retiredPoolCloseDelay, func() {
		if err := retired.Close(); err != nil {
			log.Errorf("Failed to close the replaced database pool: %v", err)
		}
	})
}

// watchCredentials polls the credentials source and replaces the pool when the credentials change.
// The Secret files are updated atomically by Kubernetes, so reading them again is enough to notice a rotation.
func (c *connectionProviderImpl) watchCredentials() {
	ticker := time.NewTicker(credentialsWatchInterval)
	defer ticker.Stop()
	lastErr := ""
	for range ticker.C {
		if err := c.refreshIfChanged(); err != nil {
			if err.Error() != lastErr {
				log.Errorf("Database credentials watcher: cannot reread credentials: %v", err)
				lastErr = err.Error()
			}
			continue
		}
		lastErr = ""
	}
}

// refreshIfChanged rereads the credentials and replaces the pool if they differ from the current ones.
func (c *connectionProviderImpl) refreshIfChanged() error {
	newCreds, err := c.reload()
	if err != nil {
		return err
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	if *newCreds == c.creds {
		return nil
	}
	c.replacePool(newCreds, "credentials source changed")
	return nil
}

type authErrorHook struct {
	cp *connectionProviderImpl
	db *pg.DB
}

func (h *authErrorHook) BeforeQuery(ctx context.Context, _ *pg.QueryEvent) (context.Context, error) {
	return ctx, nil
}

func (h *authErrorHook) AfterQuery(_ context.Context, event *pg.QueryEvent) error {
	if isAuthenticationError(event.Err) {
		h.cp.refreshCredentials(h.db)
	}
	return nil
}

func isAuthenticationError(err error) bool {
	var pgErr pg.Error
	if !errors.As(err, &pgErr) {
		return false
	}
	code := pgErr.Field(pgErrorFieldCode)
	return code == pgCodeInvalidPassword || code == pgCodeInvalidAuthorization
}
