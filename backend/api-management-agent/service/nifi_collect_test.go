package service

import (
	"context"
	"net/http"
	"os"
	"path/filepath"
	"sync"
	"testing"
	"time"

	"github.com/Netcracker/qubership-apihub/backend/api-management-agent/exception"
	"github.com/Netcracker/qubership-apihub/backend/api-management-agent/nifi"
	"github.com/Netcracker/qubership-apihub/backend/api-management-agent/view"
)

func TestNiFiStartCollectRejectsMissingConfigAndSecondRun(t *testing.T) {
	dir := t.TempDir()
	ca := filepath.Join(dir, "ca.crt")
	cert := filepath.Join(dir, "tls.crt")
	key := filepath.Join(dir, "tls.key")
	for _, path := range []string{ca, cert, key} {
		if err := os.WriteFile(path, []byte("stub"), 0o600); err != nil {
			t.Fatal(err)
		}
	}

	idle := newNiFiCollectService(nifi.Settings{}, func(context.Context, nifi.Settings) (nifi.Artifact, error) {
		return nifi.Artifact{}, nil
	})
	err := idle.StartCollect()
	custom, ok := err.(*exception.CustomError)
	if !ok || custom.Status != http.StatusFailedDependency {
		t.Fatalf("missing config: %#v", err)
	}

	started := make(chan struct{})
	release := make(chan struct{})
	var once sync.Once
	running := newNiFiCollectService(nifi.Settings{
		Host:        "https://nifi.example/nifi",
		CaCertFile:  ca,
		TlsCertFile: cert,
		TlsKeyFile:  key,
	}, func(context.Context, nifi.Settings) (nifi.Artifact, error) {
		once.Do(func() { close(started) })
		<-release
		return nifi.Artifact{Groups: []nifi.ProcessGroup{{PgID: "g1"}}}, nil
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
		if got.Status == view.NiFiStatusComplete && len(got.Groups) == 1 {
			return
		}
		time.Sleep(10 * time.Millisecond)
	}
	t.Fatalf("collect did not complete: %#v", running.GetCollect())
}
