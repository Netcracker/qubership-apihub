package service

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/Netcracker/qubership-apihub/backend/portal-backend/entity"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/repository"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/view"
)

type transitionRepoStub struct {
	repository.TransitionRepository
	moveErr error
	done    chan struct{}
}

func (s *transitionRepoStub) GetNewPackageId(context.Context, string) (string, error) {
	return "", nil
}

func (s *transitionRepoStub) TrackTransitionStarted(context.Context, string, string, string, string) error {
	return nil
}

func (s *transitionRepoStub) MovePackage(context.Context, string, string, bool) (int, error) {
	if s.moveErr != nil {
		return 0, s.moveErr
	}
	return 1, nil
}

func (s *transitionRepoStub) TrackTransitionCompleted(context.Context, string, int) error {
	close(s.done)
	return nil
}

func (s *transitionRepoStub) TrackTransitionFailed(context.Context, string, string) error {
	close(s.done)
	return nil
}

type transitionPublishedRepoStub struct {
	repository.PublishedRepository
	packages map[string]*entity.PackageEntity
}

func (s *transitionPublishedRepoStub) GetPackage(_ context.Context, id string) (*entity.PackageEntity, error) {
	return s.packages[id], nil
}

func (s *transitionPublishedRepoStub) GetPackageIncludingDeleted(context.Context, string) (*entity.PackageEntity, error) {
	return nil, nil
}

type transitionSystemInfoStub struct {
	SystemInfoService
}

func (transitionSystemInfoStub) GetTransitionMoveTimeout() time.Duration {
	return time.Second
}

func TestTransitionService_MoveOrRenamePackageSendsLifecycleNotification(t *testing.T) {
	const (
		fromId = "WS1.PKG"
		toId   = "WS2.PKG"
	)

	tests := []struct {
		name    string
		kind    string
		moveErr error
	}{
		{name: "package move succeeds", kind: entity.KIND_PACKAGE},
		{name: "dashboard move succeeds", kind: entity.KIND_DASHBOARD},
		{name: "package move fails", kind: entity.KIND_PACKAGE, moveErr: errors.New("move failed")},
		{name: "dashboard move fails", kind: entity.KIND_DASHBOARD, moveErr: errors.New("move failed")},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			transRepo := &transitionRepoStub{moveErr: tc.moveErr, done: make(chan struct{})}
			pubRepo := &transitionPublishedRepoStub{
				packages: map[string]*entity.PackageEntity{
					fromId: {Id: fromId, Kind: tc.kind},
					"WS2":  {Id: "WS2", Kind: entity.KIND_WORKSPACE},
				},
			}
			notifSvc := &packageNotificationStub{}
			svc := NewTransitionService(transRepo, pubRepo, transitionSystemInfoStub{}, notifSvc)

			if _, err := svc.MoveOrRenamePackage(context.Background(), fromId, toId, false); err != nil {
				t.Fatalf("MoveOrRenamePackage: %v", err)
			}

			select {
			case <-transRepo.done:
			case <-time.After(5 * time.Second):
				t.Fatal("timed out waiting for transition move to finish")
			}

			if tc.moveErr != nil {
				if len(notifSvc.lifecycleNotifications) != 0 {
					t.Fatalf("expected no lifecycle notifications, got %+v", notifSvc.lifecycleNotifications)
				}
				return
			}
			want := view.PackageLifecycleNotification{PackageId: fromId, EventType: view.PackageMoved}
			if len(notifSvc.lifecycleNotifications) != 1 || notifSvc.lifecycleNotifications[0] != want {
				t.Fatalf("lifecycle notifications = %+v, want [%+v]", notifSvc.lifecycleNotifications, want)
			}
		})
	}
}
