package service

import (
	"context"
	"net/http"
	"sync"

	"github.com/Netcracker/qubership-apihub/backend/api-management-agent/cip"
	"github.com/Netcracker/qubership-apihub/backend/api-management-agent/exception"
	"github.com/Netcracker/qubership-apihub/backend/api-management-agent/utils"
	"github.com/Netcracker/qubership-apihub/backend/api-management-agent/view"
	log "github.com/sirupsen/logrus"
)

// CipCollector reads the inbound CIP catalog. Tests substitute a fake.
type CipCollector func(ctx context.Context, settings cip.Settings) (cip.Artifact, error)

type CipCollectService interface {
	StartCollect() error
	GetCollect() view.CipCollectView
}

func NewCipCollectService(settings cip.Settings) CipCollectService {
	return newCipCollectService(settings, cip.Collect)
}

func newCipCollectService(settings cip.Settings, collect CipCollector) *cipCollectServiceImpl {
	return &cipCollectServiceImpl{
		settings: settings,
		collect:  collect,
		status:   view.CipStatusIdle,
	}
}

type cipCollectServiceImpl struct {
	settings cip.Settings
	collect  CipCollector

	mu          sync.Mutex
	running     bool
	status      string
	errMsg      string
	artifact    cip.Artifact
	hasArtifact bool
}

func (s *cipCollectServiceImpl) StartCollect() error {
	if !s.settings.Configured() {
		return &exception.CustomError{
			Status:  http.StatusFailedDependency,
			Code:    exception.CipNotConfigured,
			Message: exception.CipNotConfiguredMsg,
		}
	}

	s.mu.Lock()
	if s.running {
		s.mu.Unlock()
		return &exception.CustomError{
			Status:  http.StatusConflict,
			Code:    exception.CipCollectInProgress,
			Message: exception.CipCollectInProgressMsg,
		}
	}
	s.running = true
	s.status = view.CipStatusRunning
	s.errMsg = ""
	s.mu.Unlock()

	utils.SafeAsync(func() {
		defer func() {
			s.mu.Lock()
			if s.status == view.CipStatusRunning {
				s.running = false
				s.status = view.CipStatusError
				s.errMsg = "cip collect stopped unexpectedly"
			}
			s.mu.Unlock()
		}()

		artifact, err := s.collect(context.Background(), s.settings)
		s.mu.Lock()
		s.running = false
		if err != nil {
			s.status = view.CipStatusError
			s.errMsg = err.Error()
			log.Errorf("CIP collect failed: %v", err)
		} else {
			s.status = view.CipStatusComplete
			s.errMsg = ""
			s.artifact = artifact
			s.hasArtifact = true
			log.Infof("CIP collect finished: chains=%d triggers=%d warnings=%d",
				artifact.Totals["chains"], len(artifact.Triggers), len(artifact.Warnings))
		}
		s.mu.Unlock()
	})
	return nil
}

func (s *cipCollectServiceImpl) GetCollect() view.CipCollectView {
	s.mu.Lock()
	defer s.mu.Unlock()

	result := view.CipCollectView{
		Status:   s.status,
		Error:    s.errMsg,
		Triggers: []view.CipTrigger{},
		Warnings: []string{},
	}
	if !s.hasArtifact {
		return result
	}
	result.CollectedAt = s.artifact.CollectedAt
	result.Source = &view.CipSourceInfo{
		BaseURL: s.artifact.Source.BaseURL,
		Realm:   s.artifact.Source.Realm,
	}
	result.Totals = s.artifact.Totals
	result.Warnings = append([]string(nil), s.artifact.Warnings...)
	result.Triggers = make([]view.CipTrigger, 0, len(s.artifact.Triggers))
	for _, trigger := range s.artifact.Triggers {
		result.Triggers = append(result.Triggers, toTriggerView(trigger))
	}
	return result
}

func toTriggerView(trigger cip.Trigger) view.CipTrigger {
	converted := view.CipTrigger{
		ChainID:                    trigger.ChainID,
		ChainName:                  trigger.ChainName,
		Path:                       trigger.Path,
		Methods:                    cip.EnsureHTTPMethods(append([]string(nil), trigger.Methods...)),
		AccessControl:              trigger.AccessControl,
		AbacResource:               trigger.AbacResource,
		Roles:                      append([]string(nil), trigger.Roles...),
		Folder:                     trigger.Folder,
		IntegrationOperationPath:   trigger.IntegrationOperationPath,
		IntegrationSpecificationID: trigger.IntegrationSpecificationID,
		ExternalRoute:              trigger.ExternalRoute,
		PrivateRoute:               trigger.PrivateRoute,
	}
	if trigger.Abac != nil {
		copied := view.CipAbac{
			ResourceType:     trigger.Abac.ResourceType,
			ResourceString:   trigger.Abac.ResourceString,
			Operation:        trigger.Abac.Operation,
			ResourceDataType: trigger.Abac.ResourceDataType,
		}
		converted.Abac = &copied
	}
	if converted.Roles == nil {
		converted.Roles = []string{}
	}
	return converted
}
