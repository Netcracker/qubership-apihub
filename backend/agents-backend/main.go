package main

import (
	"context"
	"net/http"
	_ "net/http/pprof"
	"os"
	"sync"
	"time"

	"github.com/Netcracker/qubership-apihub/backend/agents-backend/client"
	"github.com/Netcracker/qubership-apihub/backend/agents-backend/controller"
	"github.com/Netcracker/qubership-apihub/backend/agents-backend/db"
	"github.com/Netcracker/qubership-apihub/backend/agents-backend/exception"
	midldleware "github.com/Netcracker/qubership-apihub/backend/agents-backend/middleware"
	"github.com/Netcracker/qubership-apihub/backend/agents-backend/repository"
	"github.com/Netcracker/qubership-apihub/backend/agents-backend/responder"
	"github.com/Netcracker/qubership-apihub/backend/agents-backend/security"
	exposer "github.com/Netcracker/qubership-apihub/backend/commons-go/api-spec-exposer"
	"github.com/Netcracker/qubership-apihub/backend/commons-go/api-spec-exposer/config"
	"github.com/Netcracker/qubership-apihub/backend/commons-go/logging"
	"github.com/gorilla/handlers"
	"github.com/gorilla/mux"

	"github.com/Netcracker/qubership-apihub/backend/agents-backend/service"
	"github.com/Netcracker/qubership-apihub/backend/agents-backend/utils"
	log "github.com/sirupsen/logrus"
)

func init() {
	log.SetFormatter(logging.NewFormatter())
	logging.RedirectStandardLog()
	setLogLevel(os.Getenv("LOG_LEVEL"))
}

func main() {
	systemInfoService, err := service.NewSystemInfoService()
	if err != nil {
		panic(err)
	}

	resp := responder.NewResponder(systemInfoService.ShowDebugInResponse())
	if err := utils.ValidateTLSAtStartup(); err != nil {
		log.Fatalf("TLS configuration failed: %v", err)
	}

	basePath := systemInfoService.GetBasePath()
	r := mux.NewRouter().SkipClean(true).UseEncodedPath()
	r.Use(logging.RequestIDMiddleware)
	r.Use(midldleware.WriteDeadlineMiddleware)

	dbCreds := systemInfoService.GetDBCreds()
	cp := db.NewConnectionProvider(dbCreds)
	initSrv := makeServer(systemInfoService, r)

	readyChan := make(chan bool)
	migrationPassedChan := make(chan bool)
	initSrvStoppedChan := make(chan bool)

	dbMigrationService, err := service.NewDBMigrationService(cp, systemInfoService)
	if err != nil {
		log.Error("Failed create dbMigrationService: " + err.Error())
		panic("Failed create dbMigrationService: " + err.Error())
	}

	go func(initSrvStoppedChan chan bool) { // Do not use safe async here to enable panic
		log.Debugf("Starting init srv")
		_ = initSrv.ListenAndServe()
		log.Debugf("Init srv closed")
		initSrvStoppedChan <- true
		close(initSrvStoppedChan)
	}(initSrvStoppedChan)

	go func(migrationReadyChan chan bool) { // Do not use safe async here to enable panic
		passed := <-migrationPassedChan
		err := initSrv.Shutdown(context.Background())
		if err != nil {
			log.Fatalf("Failed to shutdown initial server")
		}
		if !passed {
			log.Fatalf("Stopping server since migration failed")
		}
		migrationReadyChan <- true
		close(migrationReadyChan)
		close(migrationPassedChan)
	}(readyChan)

	wg := sync.WaitGroup{}
	wg.Add(1)

	go func() { // Do not use safe async here to enable panic
		defer wg.Done()

		_, _, _, err := dbMigrationService.Migrate(basePath)
		if err != nil {
			log.Error("Failed perform DB migration: " + err.Error())
			time.Sleep(time.Second * 10) // Give a chance to read the unrecoverable error
			panic("Failed perform DB migration: " + err.Error())
		}

		migrationPassedChan <- true
	}()

	wg.Wait()
	_ = <-initSrvStoppedChan // wait for the init srv to stop to avoid multiple servers started race condition
	log.Infof("Migration step passed, continue initialization")

	agentClient, err := client.NewAgentClient(systemInfoService.GetApihubAccessToken())
	if err != nil {
		log.Fatalf("Failed to create AgentClient: %v", err)
	}
	apihubClient, err := client.NewApihubClient(systemInfoService.GetApihubUrl(), systemInfoService.GetApihubAccessToken())
	if err != nil {
		log.Fatalf("Failed to create ApihubClient: %v", err)
	}

	authenticator, err := security.NewAuthenticator(apihubClient, resp)
	if err != nil {
		log.Fatalf("Failed to setup go guardian: %s", err.Error())
	}
	log.Info("go_guardian is set up")

	agentRepository := repository.NewAgentRepository(cp)
	namespaceSecurityRepository := repository.NewNamespaceSecurityRepository(cp)

	agentService := service.NewAgentService(agentRepository)
	permissionService := service.NewPermissionService(apihubClient)
	discoveryService := service.NewDiscoveryService(agentClient, apihubClient, agentService, permissionService, systemInfoService)
	snapshotService := service.NewSnapshotService(systemInfoService, apihubClient, agentClient)
	apiKeyService := service.NewApiKeyService(apihubClient, service.MinSize, service.DefaultAge)
	userService := service.NewUserService(apihubClient, service.MinSize, service.DefaultAge)
	namespaceSecurityService := service.NewNamespaceSecurityService(agentClient, apihubClient, namespaceSecurityRepository, agentService, snapshotService, apiKeyService, userService, systemInfoService)
	excelService := service.NewExcelService(namespaceSecurityRepository, apihubClient)
	cleanupService := service.NewCleanupService(apihubClient)
	err = cleanupService.CreateSnapshotsCleanupJob(systemInfoService.GetSnapshotsCleanupSchedule(), systemInfoService.GetSnapshotsTTLDays())
	if err != nil {
		log.Warnf("failed to create snapshots cleanup job: %v", err)
	}

	agentController := controller.NewAgentController(agentService, agentClient, resp)
	discoveryController := controller.NewDiscoveryController(discoveryService, resp)
	snapshotsController := controller.NewSnapshotController(snapshotService, agentService, resp)
	specificationsController := controller.NewSpecificationsController(agentClient, agentService, resp)
	namespaceSecurityController := controller.NewNamespaceSecurityController(namespaceSecurityService, excelService, resp)
	agentProxyController, err := controller.NewAgentProxyController(agentService, resp)
	if err != nil {
		log.Fatalf("Failed to create AgentProxyController: %v", err)
	}
	logsController := controller.NewLogsController(resp)

	healthController := controller.NewHealthController(readyChan)
	versionController := controller.NewVersionController(service.BackendVersionFromEnv(), resp)

	mcpService := service.NewMCPService(agentService, agentClient, discoveryService)
	mcpController := controller.NewMCPController(mcpService)
	mcpHandler := mcpController.MakeMCPServer()
	registerMCPRoutes(r, authenticator.SecureMCP(mcpHandler))

	//TODO: it is necessary to add a new permission for the entire agent’s functionality after adding the ability to extend permissions in qubership-apihub-backend
	r.HandleFunc("/api/v2/agents", authenticator.Secure(agentController.ListAgents)).Methods(http.MethodGet)
	r.HandleFunc("/api/v2/agents", authenticator.Secure(agentController.ProcessAgentSignal)).Methods(http.MethodPost)
	r.HandleFunc("/api/v2/agents/{id}", authenticator.Secure(agentController.GetAgent)).Methods(http.MethodGet)
	r.HandleFunc("/api/v2/agents/{agentId}/namespaces", authenticator.Secure(agentController.GetAgentNamespaces)).Methods(http.MethodGet)
	r.HandleFunc("/api/v1/agents/{agentId}/namespaces", authenticator.Secure(agentController.GetAgentNamespaces)).Methods(http.MethodGet) //deprecated
	r.HandleFunc("/api/v2/agents/{agentId}/namespaces/{namespace}/serviceNames", authenticator.Secure(agentController.ListServiceNames)).Methods(http.MethodGet)

	r.HandleFunc("/api/v2/agents/{agentId}/namespaces/{namespace}/workspaces/{workspaceId}/discover", authenticator.Secure(discoveryController.StartDiscovery)).Methods(http.MethodPost)
	r.HandleFunc("/api/v2/agents/{agentId}/namespaces/{namespace}/workspaces/{workspaceId}/services", authenticator.Secure(discoveryController.ListDiscoveredServices_deprecated)).Methods(http.MethodGet) //deprecated

	r.HandleFunc("/api/v3/agents/{agentId}/namespaces/{namespace}/workspaces/{workspaceId}/services", authenticator.Secure(discoveryController.ListDiscoveredServices)).Methods(http.MethodGet)

	r.HandleFunc("/api/v2/agents/{agentId}/namespaces/{namespace}/workspaces/{workspaceId}/services/{serviceId}/specs/{fileId}", authenticator.Secure(specificationsController.GetServiceSpecification)).Methods(http.MethodGet)

	r.HandleFunc("/api/v2/agents/{agentId}/namespaces/{namespace}/workspaces/{workspaceId}/snapshots", authenticator.Secure(snapshotsController.CreateSnapshot)).Methods(http.MethodPost)
	r.HandleFunc("/api/v2/agents/{agentId}/namespaces/{namespace}/workspaces/{workspaceId}/snapshots", authenticator.Secure(snapshotsController.ListSnapshots)).Methods(http.MethodGet)
	r.HandleFunc("/api/v2/agents/{agentId}/namespaces/{namespace}/workspaces/{workspaceId}/snapshots/{version}", authenticator.Secure(snapshotsController.GetSnapshot)).Methods(http.MethodGet)

	r.HandleFunc("/api/v2/security/authCheck", authenticator.Secure(namespaceSecurityController.StartAuthSecurityCheck)).Methods(http.MethodPost)
	r.HandleFunc("/api/v3/security/authCheck", authenticator.Secure(namespaceSecurityController.GetAuthSecurityCheckReports)).Methods(http.MethodGet)
	r.HandleFunc("/api/v2/security/authCheck/{processId}/status", authenticator.Secure(namespaceSecurityController.GetAuthSecurityCheckStatus)).Methods(http.MethodGet)
	r.HandleFunc("/api/v2/security/authCheck/{processId}/report", authenticator.Secure(namespaceSecurityController.GetAuthSecurityCheckResult)).Methods(http.MethodGet)

	r.HandleFunc("/api/v1/debug/logs/setLevel", authenticator.Secure(logsController.SetLogLevel)).Methods(http.MethodPost)
	r.HandleFunc("/api/v1/debug/logs/checkLevel", authenticator.Secure(logsController.CheckLogLevel)).Methods(http.MethodGet)

	const proxyPath = "/agents/{agentId}/namespaces/{namespace}/services/{serviceId}/proxy/" //deprecated
	if systemInfoService.InsecureProxyEnabled() {
		r.PathPrefix(proxyPath).HandlerFunc(agentProxyController.Proxy)
	} else {
		r.PathPrefix(proxyPath).HandlerFunc(authenticator.SecureProxy(agentProxyController.Proxy))
	}

	r.PathPrefix("/api/v2/agents/{agentId}/namespaces/{namespace}/services/{serviceId}/proxy/").HandlerFunc(authenticator.SecureProxy(agentProxyController.Proxy))

	discoveryConfig := config.DiscoveryConfig{
		ScanDirectory: systemInfoService.GetApiSpecDir(),
	}
	specExposer := exposer.New(discoveryConfig)
	discoveryResult := specExposer.Discover()
	if len(discoveryResult.Errors) > 0 {
		for _, err := range discoveryResult.Errors {
			log.Errorf("Error during API specifications discovery: %v", err)
		}
		panic("Failed to expose API specifications")
	}
	if len(discoveryResult.Warnings) > 0 {
		for _, warning := range discoveryResult.Warnings {
			log.Warnf("Warning during API specifications discovery: %s", warning)
		}
	}
	for _, endpointConfig := range discoveryResult.Endpoints {
		log.Debugf("Registering API specification endpoint with path: %s and spec metadata: %+v", endpointConfig.Path, endpointConfig.SpecMetadata)
		r.HandleFunc(endpointConfig.Path, endpointConfig.Handler).Methods(http.MethodGet)
	}

	r.HandleFunc("/api/v1/system/version", authenticator.Secure(versionController.GetVersion)).Methods(http.MethodGet)
	r.HandleFunc("/live", healthController.HandleLiveRequest).Methods(http.MethodGet)
	r.HandleFunc("/ready", healthController.HandleReadyRequest).Methods(http.MethodGet)
	r.PathPrefix("/debug/").Handler(http.DefaultServeMux)

	knownPathPrefixes := []string{
		"/api/",
		"/live/",
		"/ready/",
		"/debug/",
	}
	for _, prefix := range knownPathPrefixes {
		//add routing for unknown paths with known path prefixes
		r.PathPrefix(prefix).HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			xForwardedFor, remoteAddr := utils.RequestorIPFields(r)
			log.WithFields(log.Fields{
				"method":          r.Method,
				"uri":             r.RequestURI,
				"x_forwarded_for": xForwardedFor,
				"remote_addr":     remoteAddr,
			}).Warn("Requested unknown endpoint")

			resp.RespondWithCustomError(w, &exception.CustomError{
				Status:  http.StatusMisdirectedRequest,
				Message: "Requested unknown endpoint",
			})
		})
	}

	srv := makeServer(systemInfoService, r)

	log.Fatalf("%v", srv.ListenAndServe())
}

func makeServer(systemInfoService service.SystemInfoService, r *mux.Router) *http.Server {
	listenAddr := systemInfoService.GetListenAddress()

	log.Infof("Listen addr = %s", listenAddr)

	var corsOptions []handlers.CORSOption

	corsOptions = append(corsOptions, handlers.AllowedHeaders([]string{"Connection", "Accept-Encoding", "Content-Encoding", "X-Requested-With", "Content-Type", "Authorization"}))

	allowedOrigins := systemInfoService.GetAllowedOrigins()
	if len(allowedOrigins) > 0 {
		corsOptions = append(corsOptions, handlers.AllowedOrigins(allowedOrigins))
	}
	corsOptions = append(corsOptions, handlers.AllowedMethods([]string{"GET", "HEAD", "POST", "PUT", "OPTIONS"}))

	// ReadTimeout limits the time for the client to send the full request (headers + body).
	// The timer starts when the connection is accepted and applies to the entire read phase:
	//   - During header reading: if headers aren't fully received within the deadline, the
	//     server closes the connection immediately and the handler is never called.
	//   - During body reading (inside handler): the remaining time from the same deadline
	//     applies to r.Body reads. If the deadline expires, r.Body.Read() returns a timeout
	//     error — the connection is NOT dropped automatically, the handler must handle the error.
	//   - For requests with no body (e.g., GET), the body phase is irrelevant.
	// This protects against slow or abandoned connections consuming server resources.
	//
	// WriteTimeout is intentionally NOT set. Go's WriteTimeout starts its timer when request
	// headers are read and covers the entire handler execution plus response writing.
	// This makes it unsuitable for long-running requests: a handler that legitimately processes
	// for 4 minutes would have only 1 minute left for writing (with WriteTimeout=300s).
	// The connection won't be dropped at the timeout mark — it stays open while the handler
	// runs — but the write will immediately fail when the handler finally tries to respond.
	// Instead, we use:
	//   - http.ResponseController.SetWriteDeadline per-request (see middleware/write_deadline_middleware.go) to set
	//     a deadline only on the response writing phase, independent of processing time.
	//   - Context with deadline for processing time control (planned, not yet implemented).
	corsHandler := handlers.CORS(corsOptions...)(r)
	compressedHandler := handlers.CompressHandler(corsHandler)
	// CompressHandler buffers output in a gzip writer, which breaks MCP streaming responses.
	handler := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if midldleware.IsMCPPath(r.URL.Path) {
			corsHandler.ServeHTTP(w, r)
			return
		}
		compressedHandler.ServeHTTP(w, r)
	})

	return &http.Server{
		Handler:     handler,
		Addr:        listenAddr,
		ReadTimeout: 60 * time.Second,
	}
}

func setLogLevel(logLevelStr string) {
	logLevel, err := log.ParseLevel(logLevelStr)
	if err != nil {
		logLevel = log.InfoLevel
	}
	log.SetLevel(logLevel)
}

func registerMCPRoutes(r *mux.Router, handler http.Handler) {
	// Some MCP clients strip the trailing slash before sending requests, so both forms are registered.
	r.Handle("/api/v1/mcp", handler)
	r.Handle("/api/v1/mcp/", handler)
}
