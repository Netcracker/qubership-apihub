package service

import (
	"context"
	"net/http"
	"sync"

	"github.com/Netcracker/qubership-apihub/backend/api-management-agent/exception"
	"github.com/Netcracker/qubership-apihub/backend/api-management-agent/nifi"
	"github.com/Netcracker/qubership-apihub/backend/api-management-agent/utils"
	"github.com/Netcracker/qubership-apihub/backend/api-management-agent/view"
	log "github.com/sirupsen/logrus"
)

// NiFiCollector reads the NiFi api-usage report. Tests substitute a fake.
type NiFiCollector func(ctx context.Context, settings nifi.Settings) (nifi.Artifact, error)

type NiFiCollectService interface {
	StartCollect() error
	GetCollect() view.NiFiCollectView
}

func NewNiFiCollectService(settings nifi.Settings) NiFiCollectService {
	return newNiFiCollectService(settings, nifi.Collect)
}

func newNiFiCollectService(settings nifi.Settings, collect NiFiCollector) *nifiCollectServiceImpl {
	return &nifiCollectServiceImpl{
		settings: settings,
		collect:  collect,
		status:   view.NiFiStatusIdle,
	}
}

type nifiCollectServiceImpl struct {
	settings nifi.Settings
	collect  NiFiCollector

	mu          sync.Mutex
	running     bool
	status      string
	errMsg      string
	artifact    nifi.Artifact
	hasArtifact bool
}

func (s *nifiCollectServiceImpl) StartCollect() error {
	if err := nifi.ValidateExcludedPathRegex(s.settings.ExcludedPathRegex); err != nil {
		return &exception.CustomError{
			Status:  http.StatusBadRequest,
			Message: err.Error(),
		}
	}
	if !s.settings.Configured() {
		return &exception.CustomError{
			Status:  http.StatusFailedDependency,
			Code:    exception.NiFiNotConfigured,
			Message: exception.NiFiNotConfiguredMsg,
		}
	}

	s.mu.Lock()
	if s.running {
		s.mu.Unlock()
		return &exception.CustomError{
			Status:  http.StatusConflict,
			Code:    exception.NiFiCollectInProgress,
			Message: exception.NiFiCollectInProgressMsg,
		}
	}
	s.running = true
	s.status = view.NiFiStatusRunning
	s.errMsg = ""
	s.mu.Unlock()

	utils.SafeAsync(func() {
		defer func() {
			s.mu.Lock()
			if s.status == view.NiFiStatusRunning {
				s.running = false
				s.status = view.NiFiStatusError
				s.errMsg = "nifi collect stopped unexpectedly"
			}
			s.mu.Unlock()
		}()

		artifact, err := s.collect(context.Background(), s.settings)
		s.mu.Lock()
		s.running = false
		if err != nil {
			s.status = view.NiFiStatusError
			s.errMsg = err.Error()
			log.Errorf("NiFi collect failed: %v", err)
		} else {
			s.status = view.NiFiStatusComplete
			s.errMsg = ""
			s.artifact = artifact
			s.hasArtifact = true
			log.Infof("NiFi collect finished: groups=%d warnings=%d", len(artifact.Groups), len(artifact.Warnings))
		}
		s.mu.Unlock()
	})
	return nil
}

func (s *nifiCollectServiceImpl) GetCollect() view.NiFiCollectView {
	s.mu.Lock()
	defer s.mu.Unlock()

	result := view.NiFiCollectView{
		Status:   s.status,
		Error:    s.errMsg,
		Groups:   []view.NiFiProcessGroup{},
		Warnings: []string{},
	}
	if !s.hasArtifact {
		return result
	}
	result.CollectedAt = s.artifact.CollectedAt
	result.Source = &view.NiFiSourceInfo{
		BaseURL: s.artifact.Source.BaseURL,
		Version: s.artifact.Source.Version,
	}
	result.About = &view.NiFiAbout{
		Title:   s.artifact.About.Title,
		Version: s.artifact.About.Version,
	}
	result.Warnings = append([]string(nil), s.artifact.Warnings...)
	result.Groups = make([]view.NiFiProcessGroup, 0, len(s.artifact.Groups))
	for _, group := range s.artifact.Groups {
		result.Groups = append(result.Groups, toNiFiGroupView(group))
	}
	return result
}

func toNiFiGroupView(group nifi.ProcessGroup) view.NiFiProcessGroup {
	return view.NiFiProcessGroup{
		PgID:     group.PgID,
		PgName:   group.PgName,
		Inbound:  toNiFiEntries(group.Inbound),
		Outbound: toNiFiEntries(group.Outbound),
	}
}

func toNiFiEntries(entries []nifi.Entry) []view.NiFiEntry {
	out := make([]view.NiFiEntry, 0, len(entries))
	for _, entry := range entries {
		path := make([]view.NiFiPathStep, 0, len(entry.ProcessorPath))
		for _, step := range entry.ProcessorPath {
			path = append(path, view.NiFiPathStep{Name: step.Name, ID: step.ID})
		}
		info := map[string]interface{}{}
		for key, value := range entry.AdditionalInfo {
			info[key] = value
		}
		out = append(out, view.NiFiEntry{
			Type:           entry.Type,
			ProcessorID:    entry.ProcessorID,
			ProcessorName:  entry.ProcessorName,
			ProcessorPath:  path,
			AdditionalInfo: info,
		})
	}
	return out
}
