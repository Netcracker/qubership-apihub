package service

import (
	"context"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"

	"github.com/Netcracker/qubership-apihub/backend/portal-backend/utils"
	"github.com/google/uuid"

	"github.com/Netcracker/qubership-apihub/backend/portal-backend/service"

	mEntity "github.com/Netcracker/qubership-apihub/backend/portal-backend/migration/entity"

	"github.com/Netcracker/qubership-apihub/backend/portal-backend/db"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/entity"
	mRepository "github.com/Netcracker/qubership-apihub/backend/portal-backend/migration/repository"
	mView "github.com/Netcracker/qubership-apihub/backend/portal-backend/migration/view"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/repository"
	"github.com/go-pg/pg/v10"
	log "github.com/sirupsen/logrus"
)

type DBMigrationService interface {
	Migrate(basePath string) (int, int, bool, error)
	SoftMigrateDb(currentVersion int, newVersion int, migrationRequired bool) error
	StartMigrateOperations(ctx context.Context, req mView.MigrationRequest) (string, error)
	GetMigrationReport(ctx context.Context, migrationId string, includeBuildSamples bool) (*mView.MigrationReport, error)
	CancelRunningMigrations(ctx context.Context) error
	GetSuspiciousBuilds(ctx context.Context, migrationId string, changedField string, limit int, page int) ([]mView.SuspiciousMigrationBuild, error)
	IsMigrationInProgress(ctx context.Context) (bool, error)
	StartOpsMigrationRestoreProc(ctx context.Context)
	GetMigrationPerfReport(ctx context.Context, migrationId string, includeHourPackageData bool, stageFilter *mView.OpsMigrationStage) (*mView.MigrPerfData, error)
}

func NewDBMigrationService(cp db.ConnectionProvider, mRRepo mRepository.MigrationRunRepository,
	bCRepo repository.BuildCleanupRepository, transitionRepository repository.TransitionRepository,
	systemInfoService service.SystemInfoService, minioStorageService service.MinioStorageService) (DBMigrationService, error) {
	service := &dbMigrationServiceImpl{
		cp:                     cp,
		systemInfoService:      systemInfoService,
		repo:                   mRRepo,
		buildCleanupRepository: bCRepo,
		transitionRepository:   transitionRepository,
		migrationsFolder:       filepath.Join(systemInfoService.GetBasePath(), "resources", "migrations"),
		minioStorageService:    minioStorageService,
		instanceId:             uuid.New().String(),
	}
	upMigrations, downMigrations, err := service.getMigrationFilenamesMap()
	if err != nil {
		return nil, fmt.Errorf("failed to read migration files: %v", err.Error())
	}
	service.upMigrations = upMigrations
	service.downMigrations = downMigrations
	return service, nil
}

type dbMigrationServiceImpl struct {
	cp                     db.ConnectionProvider
	systemInfoService      service.SystemInfoService
	repo                   mRepository.MigrationRunRepository
	buildCleanupRepository repository.BuildCleanupRepository
	transitionRepository   repository.TransitionRepository
	migrationsFolder       string
	upMigrations           map[int]string
	downMigrations         map[int]string
	minioStorageService    service.MinioStorageService
	instanceId             string
}

const storedMigrationsTableMigrationVersion = 1 // migration table will be created at first migration

func (d *dbMigrationServiceImpl) createSchemaMigrationsTable() error {
	_, err := d.cp.GetConnection().Exec(`
		CREATE TABLE IF NOT EXISTS public.schema_migrations (
			"version" int4 NOT NULL,
			dirty bool NOT NULL,
			CONSTRAINT schema_migrations_pkey PRIMARY KEY (version)
		)`)
	return err
}

func (d *dbMigrationServiceImpl) createStoredMigrationsTable() error {
	_, err := d.cp.GetConnection().Exec(`
		CREATE TABLE IF NOT EXISTS public.stored_schema_migration (
			num int4 NOT NULL,
			up_hash varchar NOT NULL,
			sql_up varchar NOT NULL,
			down_hash varchar NULL,
			sql_down varchar NULL,
			CONSTRAINT stored_schema_migration_pkey PRIMARY KEY (num)
		)`)
	return err
}

func (d *dbMigrationServiceImpl) Migrate(basePath string) (currentMigrationNum int, newMigrationNum int, migrationRequired bool, err error) {
	log.Infof("Schema Migration: start")
	{
		opts := d.cp.GetConnection().Options()
		log.Infof("Schema Migration: connecting to DB host=%s db=%s user=%s", opts.Addr, opts.Database, opts.User)
		if _, pingErr := d.cp.GetConnection().Exec("SELECT 1"); pingErr != nil {
			log.Errorf("Schema Migration: cannot connect to DB host=%s db=%s user=%s: %v", opts.Addr, opts.Database, opts.User, pingErr)
			return 0, 0, false, fmt.Errorf("failed to connect to database %s at %s: %w", opts.Database, opts.Addr, pingErr)
		}
		log.Infof("Schema Migration: DB connection OK (db=%s)", opts.Database)
	}

	currentMigrationNumber := 0
	_, err = d.cp.GetConnection().QueryOne(pg.Scan(&currentMigrationNumber), `SELECT version FROM schema_migrations`)
	if err != nil {
		if strings.Contains(err.Error(), "does not exist") {
			err = d.createSchemaMigrationsTable()
			if err != nil {
				return 0, 0, false, fmt.Errorf("failed to create schema migrations table: %w", err)
			}
			_, err = d.cp.GetConnection().QueryOne(pg.Scan(&currentMigrationNumber), `SELECT version FROM schema_migrations`)
		}
		if err != pg.ErrNoRows {
			return 0, 0, false, err
		}
	}
	if currentMigrationNumber < storedMigrationsTableMigrationVersion {
		err = d.createStoredMigrationsTable()
		if err != nil {
			return 0, 0, false, fmt.Errorf("failed to create stored migrations table: %w", err)
		}
	}
	newMigrationNumber := len(d.upMigrations)
	log.Infof("Schema Migration: current DB version=%d, local migration files=%d", currentMigrationNumber, newMigrationNumber)
	log.Infof("Schema Migration: calculating migrations to execute")
	upMigrations, downMigrations, err := d.getRequiredMigrations(currentMigrationNumber, newMigrationNumber)
	if err != nil {
		return 0, 0, false, fmt.Errorf("failed to calculate required migrations to execute: %w", err)
	}
	if len(upMigrations)+len(downMigrations) == 0 {
		log.Infof("Schema Migration: no migrations required")
		return currentMigrationNumber, newMigrationNumber, false, nil
	}

	err = d.applyRequiredMigrations(upMigrations, downMigrations)
	if err != nil {
		return 0, 0, false, err
	}
	log.Infof("Schema Migration: finished successfully (DB version %d -> %d)", currentMigrationNumber, newMigrationNumber)
	return currentMigrationNumber, newMigrationNumber, true, nil
}

func (d *dbMigrationServiceImpl) applyRequiredMigrations(upMigrations []mEntity.SchemaMigrationEntity, downMigrations []mEntity.SchemaMigrationEntity) error {
	if len(upMigrations)+len(downMigrations) == 0 {
		return nil
	}
	sort.Slice(upMigrations, func(i, j int) bool {
		return upMigrations[i].Num < upMigrations[j].Num
	})
	sort.Slice(downMigrations, func(i, j int) bool {
		return downMigrations[i].Num > downMigrations[j].Num
	})
	var latestMigrationNum int
	if len(upMigrations) > 0 {
		latestMigrationNum = upMigrations[len(upMigrations)-1].Num
	} else {
		latestMigrationNum = downMigrations[len(downMigrations)-1].Num - 1
	}
	log.Infof("Schema migration: start applying %v down and %v up migrations", len(downMigrations), len(upMigrations))
	ctx := context.Background()
	err := d.cp.GetConnection().RunInTransaction(ctx, func(tx *pg.Tx) error {
		for _, downMigration := range downMigrations {
			if downMigration.SqlDown != "" {
				rs, err := tx.Exec(downMigration.SqlDown)
				if err != nil {
					return fmt.Errorf("failed to apply stored down migration %v: %w", downMigration.Num, err)
				}
				log.Infof("successfully applied stored down migration %v: %v rows affected", downMigration.Num, rs.RowsAffected())
			} else {
				log.Infof("down migration %v is empty, nothing to apply", downMigration.Num)
			}
			_, err := tx.Model(&downMigration).WherePK().Delete()
			if err != nil {
				return fmt.Errorf("failed to remove applied down migration %v from stored_schema_migration: %w", downMigration.Num, err)
			}
		}
		for upIdx, upMigration := range upMigrations {
			log.Infof("Schema Migration: applying up migration %v (%d of %d)", upMigration.Num, upIdx+1, len(upMigrations))
			migrationStarted := time.Now()
			rs, err := tx.Exec(upMigration.SqlUp)
			if err != nil {
				log.Errorf("Schema Migration: up migration %v FAILED after %s: %v", upMigration.Num, time.Since(migrationStarted), err)
				return fmt.Errorf("failed to apply local up migration %v: %w", upMigration.Num, err)
			}
			if upMigration.SqlDown != "" {
				_, err = tx.Exec(`SAVEPOINT up_migration`)
				if err != nil {
					return fmt.Errorf("failed to validate local down migration %v: failed to create transaction savepoint: %w", upMigration.Num, err)
				}
				_, err = tx.Exec(upMigration.SqlDown)
				if err != nil {
					return fmt.Errorf("failed to execute local down migration %v: %w", upMigration.Num, err)
				}
				_, err = tx.Exec(`ROLLBACK TO SAVEPOINT up_migration`)
				if err != nil {
					return fmt.Errorf("failed to validate local down migration %v: failed to rollback to transaction savepoint: %w", upMigration.Num, err)
				}
				_, err = tx.Exec(`RELEASE SAVEPOINT up_migration`)
				if err != nil {
					return fmt.Errorf("failed to validate local down migration %v: failed to release transaction savepoint: %w", upMigration.Num, err)
				}
			}
			_, err = tx.Model(&upMigration).Insert()
			if err != nil {
				return fmt.Errorf("failed to store local up migration %v: %w", upMigration.Num, err)
			}
			log.Infof("successfully applied local up migration %v: %v rows affected, took %s", upMigration.Num, rs.RowsAffected(), time.Since(migrationStarted))
		}
		migrationEntity := entity.MigrationEntity{
			Version: latestMigrationNum,
			Dirty:   false,
		}
		_, err := tx.Model(&entity.MigrationEntity{}).
			Where("version is not null").
			Delete()
		if err != nil {
			return fmt.Errorf("failed to delete schema_migrations table with latest migration version %v", latestMigrationNum)
		}
		_, err = tx.Model(&migrationEntity).
			Insert()
		if err != nil {
			return fmt.Errorf("failed to insert schema_migrations table with latest migration version %v", latestMigrationNum)
		}
		return nil
	})
	if err != nil {
		return err
	}
	return nil
}

func (d *dbMigrationServiceImpl) getRequiredMigrations(currentMigrationNumber int, newMigrationNumber int) ([]mEntity.SchemaMigrationEntity, []mEntity.SchemaMigrationEntity, error) {
	requiredUpMigrations := make([]mEntity.SchemaMigrationEntity, 0)
	requiredDownMigrations := make([]mEntity.SchemaMigrationEntity, 0)
	var latestStoredMigration mEntity.SchemaMigrationEntity
	err := d.cp.GetConnection().Model(&latestStoredMigration).Order("num desc").Limit(1).Select()
	if err != nil {
		if err != pg.ErrNoRows {
			return nil, nil, err
		}
	}
	if newMigrationNumber == 0 && currentMigrationNumber == 0 {
		return requiredUpMigrations, requiredDownMigrations, nil
	}

	if latestStoredMigration.Num == 0 {
		log.Infof("Schema Migration: there are no stored migrations, trying to store already applied migrations")
		if newMigrationNumber < currentMigrationNumber {
			return nil, nil, fmt.Errorf("total number of 'up' migrations (%v) is lower than currently applied version from schema_migrations (%v). Please execute required down migrations and retry", newMigrationNumber, currentMigrationNumber)
		}
		err = d.storeAlreadyAppliedSchemaMigrations(currentMigrationNumber)
		if err != nil {
			return nil, nil, fmt.Errorf("failed to store already applied schema migrations: %w", err)
		}
		if currentMigrationNumber == newMigrationNumber {
			return requiredUpMigrations, requiredDownMigrations, nil
		}
		for i := currentMigrationNumber + 1; i <= newMigrationNumber; i++ {
			migrationEnt, err := d.makeLocalMigrationEntity(i)
			if err != nil {
				return nil, nil, err
			}
			requiredUpMigrations = append(requiredUpMigrations, *migrationEnt)
		}
		return requiredUpMigrations, requiredDownMigrations, nil
	}

	i := currentMigrationNumber
	j := newMigrationNumber
	for i > 0 && j > 0 {
		if i > j {
			//applied migration missing
			storedMigration, err := d.getSchemaMigrationEntity(i)
			if err != nil {
				return nil, nil, fmt.Errorf("failed to read stored migration %v: %w", i, err)
			}
			if storedMigration == nil {
				return nil, nil, fmt.Errorf("stored migration %v not found", i)
			}
			requiredDownMigrations = append(requiredDownMigrations, *storedMigration)
			i--
			continue
		}
		localMigration, err := d.makeLocalMigrationEntity(j)
		if err != nil {
			return nil, nil, fmt.Errorf("failed to read local migration %v: %w", j, err)
		}
		if j > i {
			//new migration
			requiredUpMigrations = append(requiredUpMigrations, *localMigration)
			j--
			continue
		}
		//same migration number (i==j)
		storedMigration, err := d.getSchemaMigrationEntity(i)
		if err != nil {
			return nil, nil, fmt.Errorf("failed to read stored migration %v: %w", i, err)
		}
		if storedMigration == nil {
			return nil, nil, fmt.Errorf("stored migration %v not found", i)
		}
		if localMigration.UpHash == storedMigration.UpHash {
			break
		}
		//same migration number but different content
		requiredUpMigrations = append(requiredUpMigrations, *localMigration)
		requiredDownMigrations = append(requiredDownMigrations, *storedMigration)
		i--
		j--
	}
	return requiredUpMigrations, requiredDownMigrations, nil
}

func (d *dbMigrationServiceImpl) storeAlreadyAppliedSchemaMigrations(currentMigrationNumber int) error {
	if currentMigrationNumber == 0 {
		return nil
	}
	schemaMigrationEntities := make([]*mEntity.SchemaMigrationEntity, 0)
	for i := 1; i <= currentMigrationNumber; i++ {
		migrationEnt, err := d.makeLocalMigrationEntity(i)
		if err != nil {
			return err
		}
		schemaMigrationEntities = append(schemaMigrationEntities, migrationEnt)
	}

	ctx := context.Background()
	return d.cp.GetConnection().RunInTransaction(ctx, func(tx *pg.Tx) error {
		_, err := tx.Model(&schemaMigrationEntities).OnConflict("(num) DO NOTHING").Insert()
		if err != nil {
			return err
		}
		return nil
	})
}

func (d *dbMigrationServiceImpl) makeLocalMigrationEntity(migrationNumber int) (*mEntity.SchemaMigrationEntity, error) {
	upMigrationFile, exists := d.upMigrations[migrationNumber]
	if !exists {
		return nil, fmt.Errorf("failed to read up migration file %v", migrationNumber)
	}
	upMigrationFileData, err := os.ReadFile(upMigrationFile)
	if err != nil {
		return nil, fmt.Errorf("failed to read up migration file %v: %w", upMigrationFile, err)
	}
	var downMigrationFileData []byte
	downMigrationFile, exists := d.downMigrations[migrationNumber]
	if exists {
		downMigrationFileData, err = os.ReadFile(downMigrationFile)
		if err != nil {
			return nil, fmt.Errorf("failed to read down migration file %v: %w", downMigrationFile, err)
		}
	} else {
		downMigrationFileData = []byte{}
	}
	upMigrationHash := calculateMigrationHash(migrationNumber, upMigrationFileData)
	downMigrationHash := calculateMigrationHash(migrationNumber, downMigrationFileData)

	return &mEntity.SchemaMigrationEntity{
		UpHash:   upMigrationHash,
		DownHash: downMigrationHash,
		Num:      migrationNumber,
		SqlUp:    string(upMigrationFileData),
		SqlDown:  string(downMigrationFileData),
	}, nil
}

func (d *dbMigrationServiceImpl) getSchemaMigrationEntity(migrationNumber int) (*mEntity.SchemaMigrationEntity, error) {
	var storedMigration mEntity.SchemaMigrationEntity
	err := d.cp.GetConnection().Model(&storedMigration).Where("num = ?", migrationNumber).Limit(1).Select()
	if err != nil {
		if err == pg.ErrNoRows {
			return nil, nil
		}
		return nil, err
	}
	return &storedMigration, nil
}

func (d *dbMigrationServiceImpl) CancelRunningMigrations(ctx context.Context) error {
	_, err := d.cp.GetConnection().WithContext(ctx).Exec(`
			update migration_run set status = ?
			where status in (?) `,
		mView.MigrationStatusCancelling, mView.MigrationStatusRunning,
	)
	if err != nil {
		return err
	}
	return nil
}

func (d *dbMigrationServiceImpl) IsMigrationInProgress(ctx context.Context) (bool, error) {
	migrations, err := d.repo.GetRunningFullMigrations(ctx)
	if err != nil {
		return false, err
	}
	return len(migrations) > 0, nil
}

func (d *dbMigrationServiceImpl) StartOpsMigrationRestoreProc(ctx context.Context) {
	utils.SafeAsync(func() {
		ticker := time.NewTicker(time.Second * 60)
		for {
			select {
			case <-ticker.C:
				d.restartMigrations() // find stale migration and restore it
			case <-ctx.Done():
				ticker.Stop()
				return
			}
		}
	})
}
