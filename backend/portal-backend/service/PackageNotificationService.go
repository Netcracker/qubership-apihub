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
		trh.initVersionPublishedDTopic()
	})
	return &trh
}

type PackageNotificationService interface {
	SendVersionPublishedNotification(ctx context.Context, packageId string, version string, revision int, status string, createdBy string) error
	SendPackageLifecycleNotification(packageId string, eventType view.PackageLifecycleEventType)
}

type packageNotificationServiceImpl struct {
	op                    cache.OlricProvider
	olricC                *olric.Olric
	versionPublishedTopic *olric.DTopic
	ready                 chan struct{}
}

const (
	VersionPublishedTopicName = "version-published"
	PackageLifecycleTopicName = "package-lifecycle"
	topicConcurrency          = 10000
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
		jsonMsg, err := json.Marshal(view.PackageLifecycleNotification{PackageId: packageId, EventType: eventType})
		if err != nil {
			log.Errorf("Failed to marshal '%s' event for package %s: %v", eventType, packageId, err)
			return
		}
		topic, err := t.op.Get().NewDTopic(PackageLifecycleTopicName, topicConcurrency, olric.UnorderedDelivery)
		if err != nil {
			log.Errorf("Failed to create DTopic %s: %v", PackageLifecycleTopicName, err)
			return
		}
		if err = topic.Publish(string(jsonMsg)); err != nil {
			log.Errorf("Failed to send '%s' event for package %s: %v", eventType, packageId, err)
		}
	})
}

func (t *packageNotificationServiceImpl) initVersionPublishedDTopic() {
	var err error
	for attempt := 1; attempt < 4; attempt++ {
		t.olricC = t.op.Get()
		topicName := VersionPublishedTopicName
		t.versionPublishedTopic, err = t.olricC.NewDTopic(topicName, topicConcurrency, olric.UnorderedDelivery)
		if err != nil {
			log.Errorf("Failed to create DTopic %s (attempt %d): %s", VersionPublishedTopicName, attempt, err.Error())
			time.Sleep(10 * time.Second)
			continue
		}
		break
	}
	close(t.ready)
}
