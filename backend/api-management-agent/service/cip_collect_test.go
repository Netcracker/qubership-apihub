package service

import (
	"context"
	"net/http"
	"sync"
	"testing"
	"time"

	"github.com/Netcracker/qubership-apihub/backend/api-management-agent/cip"
	"github.com/Netcracker/qubership-apihub/backend/api-management-agent/controlplane"
	"github.com/Netcracker/qubership-apihub/backend/api-management-agent/exception"
	"github.com/Netcracker/qubership-apihub/backend/api-management-agent/view"
)

func TestStartCollectRejectsMissingConfigAndSecondRun(t *testing.T) {
	idle := newCipCollectService(cip.Settings{}, controlplane.Settings{}, func(context.Context, cip.Settings) (cip.Artifact, error) {
		return cip.Artifact{}, nil
	})
	err := idle.StartCollect()
	custom, ok := err.(*exception.CustomError)
	if !ok || custom.Status != http.StatusFailedDependency {
		t.Fatalf("missing config: %#v", err)
	}

	started := make(chan struct{})
	release := make(chan struct{})
	var once sync.Once
	running := newCipCollectService(cip.Settings{
		BaseURL: "https://cip.example",
		Idp:     cip.IdpSettings{URL: "https://idp.example", Username: "user", Password: "pass", Realm: "realm", ClientID: "client"},
	}, controlplane.Settings{}, func(context.Context, cip.Settings) (cip.Artifact, error) {
		once.Do(func() { close(started) })
		<-release
		return cip.Artifact{CollectedAt: "2026-01-01T00:00:00Z", Triggers: []cip.Trigger{{ChainID: "a"}}}, nil
	})

	if err := running.StartCollect(); err != nil {
		t.Fatalf("start: %v", err)
	}
	select {
	case <-started:
	case <-time.After(2 * time.Second):
		t.Fatal("collect did not start")
	}
	err = running.StartCollect()
	custom, ok = err.(*exception.CustomError)
	if !ok || custom.Status != http.StatusConflict {
		t.Fatalf("second start: %#v", err)
	}
	close(release)

	deadline := time.Now().Add(2 * time.Second)
	for time.Now().Before(deadline) {
		got := running.GetCollect()
		if got.Status == view.CipStatusComplete && len(got.Triggers) == 1 {
			return
		}
		time.Sleep(10 * time.Millisecond)
	}
	t.Fatalf("collect did not complete: %#v", running.GetCollect())
}
