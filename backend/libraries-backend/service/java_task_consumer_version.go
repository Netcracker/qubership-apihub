package service

import "sync"

// JavaTaskConsumerVersionService remembers which java-task-consumer versions have polled recently.
// Nothing is persisted; a restart clears the data.
type JavaTaskConsumerVersionService interface {
	// Record stores the version a worker reported on poll and updates the last seen version.
	Record(builderId, version string)
	// LastVersion is the most recently reported worker version, or empty if none has polled yet.
	LastVersion() string
}

func NewJavaTaskConsumerVersionService() JavaTaskConsumerVersionService {
	return &javaTaskConsumerVersionServiceImpl{
		byBuilder: make(map[string]string),
	}
}

type javaTaskConsumerVersionServiceImpl struct {
	mu          sync.RWMutex
	lastVersion string
	byBuilder   map[string]string
}

func (s *javaTaskConsumerVersionServiceImpl) Record(builderId, version string) {
	if builderId == "" || version == "" {
		return
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	s.byBuilder[builderId] = version
	s.lastVersion = version
}

func (s *javaTaskConsumerVersionServiceImpl) LastVersion() string {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return s.lastVersion
}