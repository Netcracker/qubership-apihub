package service

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"sync"

	"github.com/Netcracker/qubership-apihub/backend/api-linter-service/client"
	"github.com/Netcracker/qubership-apihub/backend/api-linter-service/exception"
	"github.com/Netcracker/qubership-apihub/backend/api-linter-service/secctx"
	"github.com/Netcracker/qubership-apihub/backend/api-linter-service/utils"
	"github.com/Netcracker/qubership-apihub/backend/api-linter-service/view"
	"github.com/buraksezer/olric"
	log "github.com/sirupsen/logrus"
)

type PublishEventListener interface {
	Start()
	listen(message olric.DTopicMessage)
}

func NewPublishEventListener(op client.OlricProvider, validationService ValidationService) PublishEventListener {
	pel := publishEventListenerImpl{
		op:                op,
		validationService: validationService,
		isReadyWg:         sync.WaitGroup{},
	}
	return &pel
}

type publishEventListenerImpl struct {
	op                    client.OlricProvider
	validationService     ValidationService
	versionPublishedTopic *olric.DTopic
	isReadyWg             sync.WaitGroup
}

func (p *publishEventListenerImpl) Start() {
	p.isReadyWg.Add(1)
	utils.SafeAsync(func() {
		p.initVersionPublishedDTopic()
		p.initPackageLifecycleDTopic()
	})
}

const (
	VersionPublishedTopicName = "version-published"
	PackageLifecycleTopicName = "package-lifecycle"
	topicConcurrency          = 10000
)

func (p *publishEventListenerImpl) listen(message olric.DTopicMessage) {
	str, ok := message.Message.(string)
	if !ok {
		log.Warnf("PublishEventListener.listen: unexpected event %+v, will not be processed", message.Message)
		return
	}

	var notification view.PublishNotification

	err := json.Unmarshal([]byte(str), &notification)
	if err != nil {
		log.Errorf("PublishEventListener.listen: error unmarshalling publish notification: %v", err)
		return
	}

	ctx := secctx.MakeSysadminContext(context.Background())

	version := fmt.Sprintf("%s@%d", notification.Version, notification.Revision)

	taskId, err := p.validationService.ValidateVersion(ctx, notification.PackageId, version, notification.EventId, false)
	if err != nil {
		processed := false
		var customError *exception.CustomError
		if errors.As(err, &customError) {
			if customError.Code == exception.DuplicateEvent {
				log.Infof("PublishEventListener.listen: event with id=%s is already processed", notification.EventId)
				processed = true
			}
			if customError.Code == exception.LintNotSupported {
				log.Infof("PublishEventListener.listen: event with id=%s is for not supported package kind, skipping it", notification.EventId)
				processed = true
			}
		}
		if !processed {
			log.Errorf("PublishEventListener.listen: error in version %+v validation: %v", "", err)
		}
		return
	}
	log.Infof("Lint task with id=%s is created for event %+v", taskId, notification)
}

func (p *publishEventListenerImpl) initVersionPublishedDTopic() {
	var err error
	topicName := VersionPublishedTopicName
	p.versionPublishedTopic, err = p.op.Get().NewDTopic(topicName, topicConcurrency, olric.UnorderedDelivery)
	if err != nil {
		log.Errorf("Failed to create DTopic %s: %s", VersionPublishedTopicName, err.Error())
	} else {
		_, err = p.versionPublishedTopic.AddListener(p.listen)
		if err != nil {
			log.Errorf("Failed to add listener to DTopic %s: %s", VersionPublishedTopicName, err.Error())
		}
	}
	p.isReadyWg.Done()
}

// The listener does nothing: Publish on the backend fails if a cluster member does not listen to the topic.
// TODO: lint results stay under the old package ID after a package is moved. Should the linter handle these events?
func (p *publishEventListenerImpl) initPackageLifecycleDTopic() {
	topic, err := p.op.Get().NewDTopic(PackageLifecycleTopicName, topicConcurrency, olric.UnorderedDelivery)
	if err != nil {
		log.Errorf("Failed to create DTopic %s: %s", PackageLifecycleTopicName, err.Error())
		return
	}
	if _, err = topic.AddListener(func(olric.DTopicMessage) {}); err != nil {
		log.Errorf("Failed to add listener to DTopic %s: %s", PackageLifecycleTopicName, err.Error())
	}
}
