package service

import (
	"errors"
	"sync"
	"testing"
	"testing/synctest"
	"time"
)

type fakePublishTopic struct {
	mu          sync.Mutex
	failCount   int
	messages    []string
	attemptTime []time.Time
	done        chan struct{}
	doneClosed  bool
}

func (f *fakePublishTopic) Publish(msg interface{}) error {
	f.mu.Lock()
	defer f.mu.Unlock()

	f.messages = append(f.messages, msg.(string))
	f.attemptTime = append(f.attemptTime, time.Now())
	if len(f.messages) <= f.failCount {
		return errors.New("member unreachable")
	}
	if f.done != nil && !f.doneClosed {
		close(f.done)
		f.doneClosed = true
	}
	return nil
}

func TestPublishNotificationService_RetriesWithSameMessageUntilSuccess(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		topic := &fakePublishTopic{
			failCount: 2,
			done:      make(chan struct{}),
		}
		ready := make(chan struct{})
		close(ready)

		svc := &publishNotificationServiceImpl{
			versionPublishedTopic: topic,
			ready:                 ready,
		}

		svc.SendNotification("pkg-1", "1.0", 5)
		<-topic.done
		time.Sleep(2 * publishRetryDelay)

		topic.mu.Lock()
		defer topic.mu.Unlock()

		if len(topic.messages) != 3 {
			t.Fatalf("expected 3 publish attempts, got %d", len(topic.messages))
		}
		for i := 1; i < len(topic.messages); i++ {
			if topic.messages[i] != topic.messages[0] {
				t.Fatalf("attempt %d sent different message: %s vs %s", i+1, topic.messages[i], topic.messages[0])
			}
		}
	})
}

func TestPublishNotificationService_StopsRetryingAtLimit(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		topic := &fakePublishTopic{
			failCount: 1000,
		}
		ready := make(chan struct{})
		close(ready)

		svc := &publishNotificationServiceImpl{
			versionPublishedTopic: topic,
			ready:                 ready,
		}

		start := time.Now()
		svc.SendNotification("pkg-1", "1.0", 5)

		time.Sleep(publishRetryLimit + time.Minute)
		topic.mu.Lock()
		attemptsAfterLimit := len(topic.messages)
		lastAttempt := topic.attemptTime[len(topic.attemptTime)-1]
		topic.mu.Unlock()

		if attemptsAfterLimit < 2 {
			t.Fatalf("expected multiple attempts before giving up, got %d", attemptsAfterLimit)
		}
		if lastAttempt.After(start.Add(publishRetryLimit)) {
			t.Fatalf("last attempt at %v exceeded limit %v", lastAttempt.Sub(start), publishRetryLimit)
		}

		time.Sleep(time.Minute)
		topic.mu.Lock()
		finalAttempts := len(topic.messages)
		topic.mu.Unlock()

		if finalAttempts != attemptsAfterLimit {
			t.Fatalf("expected retries to stop after limit, got %d -> %d attempts", attemptsAfterLimit, finalAttempts)
		}
	})
}
