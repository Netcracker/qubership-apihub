package main

import (
	"io"
	"net/http"
	"os"
	"time"

	"github.com/Netcracker/qubership-apihub/backend/api-management-agent/client"
	"github.com/Netcracker/qubership-apihub/backend/api-management-agent/controller"
	"github.com/Netcracker/qubership-apihub/backend/api-management-agent/exception"
	"github.com/Netcracker/qubership-apihub/backend/api-management-agent/responder"
	"github.com/Netcracker/qubership-apihub/backend/api-management-agent/security"
	"github.com/Netcracker/qubership-apihub/backend/api-management-agent/service"
	"github.com/Netcracker/qubership-apihub/backend/api-management-agent/utils"
	"github.com/Netcracker/qubership-apihub/backend/commons-go/logging"
	"github.com/gorilla/handlers"
	"github.com/gorilla/mux"
	log "github.com/sirupsen/logrus"
	"gopkg.in/natefinch/lumberjack.v2"
)

func init() {
	logFilePath := os.Getenv("LOG_FILE_PATH")
	var mw io.Writer
	if logFilePath != "" {
		mw = io.MultiWriter(
			os.Stdout,
			&lumberjack.Logger{
				Filename: logFilePath,
				MaxSize:  10, // megabytes
			},
		)
	} else {
		mw = os.Stdout
	}
	log.SetFormatter(logging.NewFormatter())
	logLevel, err := log.ParseLevel(os.Getenv("LOG_LEVEL"))
	if err != nil {
		logLevel = log.InfoLevel
	}
	log.SetLevel(logLevel)
	log.SetOutput(mw)
	logging.RedirectStandardLog()
}

func main() {
	systemInfoService, err := service.NewSystemInfoService()
	if err != nil {
		log.Error("Failed to read system info: " + err.Error())
		panic("Failed to read system info: " + err.Error())
	}

	resp := responder.NewResponder(systemInfoService.ShowDebugInResponse())
	if err := utils.ValidateTLSAtStartup(); err != nil {
		log.Fatalf("TLS configuration failed: %v", err)
	}

	apihubClient, err := client.NewApihubClient(systemInfoService.GetApihubUrl(), systemInfoService.GetAccessToken())
	if err != nil {
		panic("Can't create APIHUB client: " + err.Error())
	}
	agentsBackendClient, err := client.NewAgentsBackendClient(systemInfoService.GetApihubUrl(), systemInfoService.GetAccessToken())
	if err != nil {
		panic("Can't create api-management-agents-backend client: " + err.Error())
	}

	regService := service.NewRegistrationService(
		systemInfoService.GetCloudName(),
		systemInfoService.GetAgentNamespace(),
		systemInfoService.GetAgentUrl(),
		systemInfoService.GetBackendVersion(),
		systemInfoService.GetAgentName(),
		apihubClient,
		agentsBackendClient,
	)

	r := mux.NewRouter().SkipClean(true).UseEncodedPath()
	r.Use(logging.RequestIDMiddleware)

	healthController := controller.NewHealthController()
	healthController.RunStartupChecks()
	r.HandleFunc("/live", healthController.HandleLiveRequest).Methods(http.MethodGet)
	r.HandleFunc("/ready", healthController.HandleReadyRequest).Methods(http.MethodGet)
	r.HandleFunc("/startup", healthController.HandleStartupRequest).Methods(http.MethodGet)

	cipCollectService := service.NewCipCollectService(
		systemInfoService.GetCipSettings(),
		systemInfoService.GetControlPlaneSettings(),
	)
	cipController := controller.NewCipController(cipCollectService, resp)
	nifiCollectService := service.NewNiFiCollectService(systemInfoService.GetNiFiSettings())
	nifiController := controller.NewNiFiController(nifiCollectService, resp)
	authenticator := security.NewApiKeyAuthenticator(apihubClient, resp)
	r.HandleFunc("/api/v2/cip/collect", authenticator.Secure(cipController.StartCollect)).Methods(http.MethodPost)
	r.HandleFunc("/api/v2/cip/collect", authenticator.Secure(cipController.GetCollect)).Methods(http.MethodGet)
	r.HandleFunc("/api/v2/nifi/collect", authenticator.Secure(nifiController.StartCollect)).Methods(http.MethodPost)
	r.HandleFunc("/api/v2/nifi/collect", authenticator.Secure(nifiController.GetCollect)).Methods(http.MethodGet)

	knownPathPrefixes := []string{
		"/api/",
		"/startup/",
		"/ready/",
		"/live/",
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

	regService.RunAgentRegistrationProcess()

	listenAddr := os.Getenv("LISTEN_ADDRESS")
	if listenAddr == "" {
		listenAddr = systemInfoService.GetListenAddress()
	}
	if listenAddr == "" {
		listenAddr = ":8080"
	}
	log.Infof("Listen addr = %s", listenAddr)

	var corsOptions []handlers.CORSOption
	corsOptions = append(corsOptions, handlers.AllowedHeaders([]string{"Connection", "Accept-Encoding", "Content-Encoding", "X-Requested-With", "Content-Type", "Authorization", "api-key", "X-Apihub-ApiKey"}))
	allowedOrigin := os.Getenv("ORIGIN_ALLOWED")
	if allowedOrigin != "" {
		corsOptions = append(corsOptions, handlers.AllowedOrigins([]string{allowedOrigin}))
	}
	corsOptions = append(corsOptions, handlers.AllowedMethods([]string{"GET", "HEAD", "POST", "PUT", "OPTIONS"}))

	srv := &http.Server{
		Handler:     handlers.CompressHandler(handlers.CORS(corsOptions...)(r)),
		Addr:        listenAddr,
		ReadTimeout: 60 * time.Second,
	}
	log.Fatalf("%v", srv.ListenAndServe())
}
