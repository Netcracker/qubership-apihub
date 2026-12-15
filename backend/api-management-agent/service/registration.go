package service

import (
	"strings"
	"time"

	"github.com/Netcracker/qubership-apihub/backend/api-management-agent/client"
	"github.com/Netcracker/qubership-apihub/backend/api-management-agent/utils"
	"github.com/Netcracker/qubership-apihub/backend/api-management-agent/view"
	log "github.com/sirupsen/logrus"
)

const agentsBackendExtensionName = "api-management-agents-backend"

type RegistrationService interface {
	RunAgentRegistrationProcess()
}

func NewRegistrationService(cloudName string, namespace string, agentUrl string, backendVersion string, agentName string, apihubClient client.ApihubClient, agentsBackendClient client.AgentsBackendClient) RegistrationService {
	return &registrationServiceImpl{
		cloudName:           cloudName,
		namespace:           namespace,
		agentUrl:            agentUrl,
		backendVersion:      backendVersion,
		agentName:           agentName,
		apihubClient:        apihubClient,
		agentsBackendClient: agentsBackendClient,
	}
}

type registrationServiceImpl struct {
	cloudName      string
	namespace      string
	agentUrl       string
	backendVersion string
	agentName      string

	apihubClient            client.ApihubClient
	agentsBackendClient     client.AgentsBackendClient
	agentsBackendPathPrefix string
}

const AGENT_VERSION = "1.0.0"

func (r registrationServiceImpl) RunAgentRegistrationProcess() {
	utils.SafeAsync(func() {
		req := view.AgentKeepaliveMessage{
			AgentDeploymentCloud:     r.cloudName,
			AgentDeploymentNamespace: r.namespace,
			AgentUrl:                 r.agentUrl,
			BackendVersion:           r.backendVersion,
			AgentName:                r.agentName,
			AgentVersion:             AGENT_VERSION,
		}
		for range time.Tick(time.Second * 10) {
			utils.SafeAsync(func() {
				if r.agentsBackendPathPrefix == "" {
					configuration, err := r.apihubClient.GetSystemConfiguration()
					if err != nil {
						log.Errorf("Registration failed: %s", err)
						return
					}
					for _, ext := range configuration.Extensions {
						if ext.Name == agentsBackendExtensionName {
							r.agentsBackendPathPrefix = ext.PathPrefix
							break
						}
					}
					if r.agentsBackendPathPrefix == "" {
						log.Errorf("Registration failed: api-management-agents-backend is not registered as an extension in APIHUB")
						return
					}
				}
				version, err := r.agentsBackendClient.SendKeepaliveMessage(r.agentsBackendPathPrefix, req)
				if err != nil {
					log.Errorf("Failed to send registration message: %s", err)
					return
				}
				if !isAgentCompatibleWithAPIHUB(version) {
					log.Errorf("Agent version %s is incompatible with backend expected version %s", AGENT_VERSION, version)
				}
			})
		}
	})
}

func isAgentCompatibleWithAPIHUB(apihubAgentVersion string) bool {
	if AGENT_VERSION == apihubAgentVersion {
		return true
	}
	if apihubAgentVersion == "" {
		log.Errorf("Current version %s of Agent is incompatible with APIHUB (APIHUB is probably outdated). Please, contact your System Administrator to update this Agent instance to version %s.", AGENT_VERSION, apihubAgentVersion)
		return false
	}
	agentVersion := strings.Split(AGENT_VERSION, ".")
	apihubVersion := strings.Split(apihubAgentVersion, ".")
	if agentVersion[0] != apihubVersion[0] {
		log.Errorf("Current version %s of Agent is incompatible with APIHUB. Please, contact your System Administrator to update this Agent instance to version %s.", AGENT_VERSION, apihubAgentVersion)
		return false
	}
	if agentVersion[1] != apihubVersion[1] || agentVersion[2] != apihubVersion[2] {
		log.Warnf("Difference in minor/patch version of Agent detected. We recommend to contact your System Administrator to update this Agent instance to version %s.", apihubAgentVersion)
		return true
	}
	return true
}
