package service

import (
	"context"
	"encoding/json"
	"fmt"
	"time"

	"github.com/Netcracker/qubership-apihub/backend/portal-backend/view"
	"github.com/google/uuid"

	"github.com/Netcracker/qubership-apihub/backend/portal-backend/cache"

	"github.com/Netcracker/qubership-apihub/backend/portal-backend/utils"

	"github.com/buraksezer/olric"
	log "github.com/sirupsen/logrus"
)

func NewPackageNotificationService(op cache.OlricProvider) PackageNotificationService {
	trh := packageNotificationServiceImpl{
		op:    op,
		ready: make(chan struct{}),
	}
	utils.SafeAsync(func() {
		trh.initDTopics()
	})
	return &trh
}

type PackageNotificationService interface {
	SendVersionPublishedNotification(ctx context.Context, packageId string, version string, revision int, status string, createdBy string) error
	SendPackageLifecycleNotification(packageId string, eventType view.PackageLifecycleEventType)
}

type packageNotificationServiceImpl struct {
	op                    cache.OlricProvider
	versionPublishedTopic *olric.DTopic
	packageLifecycleTopic *olric.DTopic
	ready                 chan struct{}
}

const (
	VersionPublishedTopicName = "version-published"
	PackageLifecycleTopicName = "package-lifecycle"
	topicConcurrency          = 10000
	topicInitAttempts         = 3
	topicInitAttemptDelay     = 10 * time.Second
)

func (t *packageNotificationServiceImpl) SendVersionPublishedNotification(ctx context.Context, packageId string, version string, revision int, status string, createdBy string) error {
	select {
	case <-t.ready:
	case <-ctx.Done():
		return ctx.Err()
	}

	if t.versionPublishedTopic == nil {
		return fmt.Errorf("failed to publish message to %s DTopic since it's not initialized", VersionPublishedTopicName)
	}

	msg := view.PublishNotification{
		EventId:   uuid.NewString(),
		PackageId: packageId,
		Version:   version,
		Revision:  revision,
		Status:    status,
		CreatedBy: createdBy,
	}

	jsonMsg, err := json.Marshal(msg)
	if err != nil {
		return err
	}

	err = t.versionPublishedTopic.Publish(string(jsonMsg))
	if err != nil {
		log.Errorf("Failed to send 'version published' event: %s", err)
		return err
	}
	return nil
}

func (t *packageNotificationServiceImpl) SendPackageLifecycleNotification(packageId string, eventType view.PackageLifecycleEventType) {
	utils.SafeAsync(func() {
		<-t.ready
		if t.packageLifecycleTopic == nil {
			log.Errorf("Failed to send '%s' event for package %s: %s DTopic is not initialized", eventType, packageId, PackageLifecycleTopicName)
			return
		}
		jsonMsg, err := json.Marshal(view.PackageLifecycleNotification{PackageId: packageId, EventType: eventType})
		if err != nil {
			log.Errorf("Failed to marshal '%s' event for package %s: %v", eventType, packageId, err)
			return
		}
		if err = t.packageLifecycleTopic.Publish(string(jsonMsg)); err != nil {
			log.Errorf("Failed to send '%s' event for package %s: %v", eventType, packageId, err)
		}
	})
}

// initDTopics gets the handles of both DTopics once at startup and then closes t.ready.
// A topic that fails every attempt stays nil, and sending to it returns or logs an error.
func (t *packageNotificationServiceImpl) initDTopics() {
	defer close(t.ready)
	olricC := t.op.Get()
	t.versionPublishedTopic = newDTopicWithRetry(olricC, VersionPublishedTopicName)
	t.packageLifecycleTopic = newDTopicWithRetry(olricC, PackageLifecycleTopicName)
}

func newDTopicWithRetry(olricC *olric.Olric, topicName string) *olric.DTopic {
	for attempt := 1; attempt <= topicInitAttempts; attempt++ {
		topic, err := olricC.NewDTopic(topicName, topicConcurrency, olric.UnorderedDelivery)
		if err == nil {
			return topic
		}
		log.Errorf("Failed to create DTopic %s (attempt %d): %v", topicName, attempt, err)
		if attempt < topicInitAttempts {
			time.Sleep(topicInitAttemptDelay)
		}
	}
	return nil
}
