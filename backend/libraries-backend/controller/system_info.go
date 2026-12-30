package controller

import (
	"net/http"

	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/responder"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/service"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/view"
)

type SystemInfoController interface {
	GetSystemInfo(w http.ResponseWriter, r *http.Request)
}

type systemInfoControllerImpl struct {
	backendVersion       string
	javaBuilderVersions  service.JavaTaskConsumerVersionService
	responder            responder.Responder
}

func NewSystemInfoController(
	backendVersion string,
	javaBuilderVersions service.JavaTaskConsumerVersionService,
	resp responder.Responder,
) SystemInfoController {
	return systemInfoControllerImpl{
		backendVersion:      backendVersion,
		javaBuilderVersions: javaBuilderVersions,
		responder:           resp,
	}
}

func (c systemInfoControllerImpl) GetSystemInfo(w http.ResponseWriter, r *http.Request) {
	info := view.LibrariesSystemInfo{BackendVersion: c.backendVersion}
	if version := c.javaBuilderVersions.LastVersion(); version != "" {
		info.JavaTaskConsumerVersion = version
	}
	c.responder.RespondWithJson(w, http.StatusOK, info)
}