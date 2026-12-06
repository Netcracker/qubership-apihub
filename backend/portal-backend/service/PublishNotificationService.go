package service

import (
	"encoding/json"
	"time"

	"github.com/Netcracker/qubership-apihub/backend/portal-backend/cache"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/metrics"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/utils"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/view"
	"github.com/buraksezer/olric"
	"github.com/google/uuid"
	log "github.com/sirupsen/logrus"
)

const (
	VersionPublishedTopicName        = "version-published"
	versionPublishedTopicConcurrency = 10000
	topicInitRetryDelay              = 10 * time.Second
	publishRetryDelay                = 5 * time.Second
	publishRetryLimit                = 3 * time.Minute
)

func NewPublishNotificationService(op cache.OlricProvider) PublishNotificationService {
	svc := &publishNotificationServiceImpl{
		op:    op,
		ready: make(chan struct{}),
	}
	utils.SafeAsync(func() {
		svc.initVersionPublishedDTopic()
	})
	return svc
}

type PublishNotificationService interface {
	SendNotification(packageId string, version string, revision int)
}

type publishTopic interface {
	Publish(msg interface{}) error
}

type publishNotificationServiceImpl struct {
	op                    cache.OlricProvider
	versionPublishedTopic publishTopic
	ready                 chan struct{}
}

func (t *publishNotificationServiceImpl) SendNotification(packageId string, version string, revision int) {
	msg := view.PublishNotification{
		EventId:   uuid.NewString(),
		PackageId: packageId,
		Version:   version,
		Revision:  revision,
	}

	jsonMsg, err := json.Marshal(msg)
	if err != nil {
		log.Errorf("Failed to marshal %s event for %s@%s (revision %d): %v",
			VersionPublishedTopicName, packageId, version, revision, err)
		return
	}

	payload := string(jsonMsg)
	deadline := time.Now().Add(publishRetryLimit)
	utils.SafeAsync(func() {
		t.publishWithRetry(payload, deadline)
	})
}

func (t *publishNotificationServiceImpl) publishWithRetry(payload string, deadline time.Time) {
	select {
	case <-t.ready:
	case <-time.After(time.Until(deadline)):
		log.Errorf("Gave up publishing %s event %s: the topic is not ready", VersionPublishedTopicName, payload)
		return
	}

	for {
		err := t.versionPublishedTopic.Publish(payload)
		if err == nil {
			return
		}
		metrics.VersionEventsPublishFailuresTotal.Inc()
		if time.Until(deadline) <= publishRetryDelay {
			log.Errorf("Gave up publishing %s event %s: %v", VersionPublishedTopicName, payload, err)
			return
		}
		log.Warnf("Failed to publish %s event %s, retrying in %s: %v",
			VersionPublishedTopicName, payload, publishRetryDelay, err)
		time.Sleep(publishRetryDelay)
	}
}

func (t *publishNotificationServiceImpl) initVersionPublishedDTopic() {
	for attempt := 1; ; attempt++ {
		olricC := t.op.Get()
		topic, err := olricC.NewDTopic(VersionPublishedTopicName, versionPublishedTopicConcurrency, olric.UnorderedDelivery)
		if err != nil {
			log.Errorf("Failed to create DTopic %s (attempt %d): %s", VersionPublishedTopicName, attempt, err.Error())
			time.Sleep(topicInitRetryDelay)
			continue
		}
		t.versionPublishedTopic = topic
		close(t.ready)
		return
	}
}
