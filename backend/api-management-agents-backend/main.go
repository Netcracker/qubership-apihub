package main

import (
	"context"
	"net/http"
	_ "net/http/pprof"
	"os"
	"sync"
	"time"

	"github.com/Netcracker/qubership-apihub/backend/api-management-agents-backend/client"
	"github.com/Netcracker/qubership-apihub/backend/api-management-agents-backend/controller"
	"github.com/Netcracker/qubership-apihub/backend/api-management-agents-backend/db"
	"github.com/Netcracker/qubership-apihub/backend/api-management-agents-backend/exception"
	midldleware "github.com/Netcracker/qubership-apihub/backend/api-management-agents-backend/middleware"
	"github.com/Netcracker/qubership-apihub/backend/api-management-agents-backend/repository"
	"github.com/Netcracker/qubership-apihub/backend/api-management-agents-backend/responder"
	"github.com/Netcracker/qubership-apihub/backend/api-management-agents-backend/security"
	"github.com/Netcracker/qubership-apihub/backend/api-management-agents-backend/service"
	"github.com/Netcracker/qubership-apihub/backend/api-management-agents-backend/utils"
	exposer "github.com/Netcracker/qubership-apihub/backend/commons-go/api-spec-exposer"
	"github.com/Netcracker/qubership-apihub/backend/commons-go/api-spec-exposer/config"
	"github.com/Netcracker/qubership-apihub/backend/commons-go/logging"
	"github.com/gorilla/handlers"
	"github.com/gorilla/mux"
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

	go func(initSrvStoppedChan chan bool) {
		log.Debugf("Starting init srv")
		_ = initSrv.ListenAndServe()
		log.Debugf("Init srv closed")
		initSrvStoppedChan <- true
		close(initSrvStoppedChan)
	}(initSrvStoppedChan)

	go func(migrationReadyChan chan bool) {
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

	go func() {
		defer wg.Done()

		_, _, _, err := dbMigrationService.Migrate(basePath)
		if err != nil {
			log.Error("Failed perform DB migration: " + err.Error())
			time.Sleep(time.Second * 10)
			panic("Failed perform DB migration: " + err.Error())
		}

		migrationPassedChan <- true
	}()

	wg.Wait()
	_ = <-initSrvStoppedChan
	log.Infof("Migration step passed, continue initialization")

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
	agentService := service.NewAgentService(agentRepository)
	agentController := controller.NewAgentController(agentService, resp)
	managementAgentClient, err := client.NewManagementAgentClient(systemInfoService.GetApihubAccessToken())
	if err != nil {
		log.Fatalf("Failed to create management agent client: %v", err)
	}
	cipCollectService := service.NewCipCollectService(agentService, managementAgentClient)
	cipCollectController := controller.NewCipCollectController(cipCollectService, resp)
	nifiCollectService := service.NewNiFiCollectService(agentService, managementAgentClient)
	nifiCollectController := controller.NewNiFiCollectController(nifiCollectService, resp)
	healthController := controller.NewHealthController(readyChan)
	versionController := controller.NewVersionController(service.BackendVersionFromEnv(), resp)

	r.HandleFunc("/api/v2/agents", authenticator.Secure(agentController.ListAgents)).Methods(http.MethodGet)
	r.HandleFunc("/api/v2/agents", authenticator.Secure(agentController.ProcessAgentSignal)).Methods(http.MethodPost)
	r.HandleFunc("/api/v2/agents/{id}", authenticator.Secure(agentController.GetAgent)).Methods(http.MethodGet)
	r.HandleFunc("/api/v2/agents/{agentId}/cip/collect", authenticator.Secure(cipCollectController.StartCollect)).Methods(http.MethodPost)
	r.HandleFunc("/api/v2/agents/{agentId}/cip/collect", authenticator.Secure(cipCollectController.GetCollect)).Methods(http.MethodGet)
	r.HandleFunc("/api/v2/agents/{agentId}/nifi/collect", authenticator.Secure(nifiCollectController.StartCollect)).Methods(http.MethodPost)
	r.HandleFunc("/api/v2/agents/{agentId}/nifi/collect", authenticator.Secure(nifiCollectController.GetCollect)).Methods(http.MethodGet)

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

	return &http.Server{
		Handler:     handlers.CompressHandler(handlers.CORS(corsOptions...)(r)),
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
