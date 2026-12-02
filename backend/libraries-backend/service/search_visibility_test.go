package service

import (
	"context"
	"testing"

	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/client"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/exception"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/view"
)

type visibilityFixtures struct {
	client.ApihubClient

	roots    []string
	rootsErr error
	gotWs    string
	caller   view.CallerPackageVisibility
}

func (f *visibilityFixtures) GetCallerPackageVisibilityRoots(context.Context) (view.CallerPackageVisibility, error) {
	return f.caller, f.rootsErr
}

func (f *visibilityFixtures) GetWorkspacePackageVisibilityRoots(_ context.Context, workspaceId string) ([]string, error) {
	f.gotWs = workspaceId
	return f.roots, f.rootsErr
}

func TestResolveSearchVisibility(t *testing.T) {
	t.Run("workspace is required", func(t *testing.T) {
		_, err := NewSearchVisibilityService(&visibilityFixtures{}).Resolve(callerContext("alice"), "")
		custom, ok := err.(*exception.CustomError)
		if !ok || custom.Code != exception.RequiredParamsMissing {
			t.Fatalf("missing workspace: %v", err)
		}
	})

	t.Run("workspace must be top level", func(t *testing.T) {
		_, err := NewSearchVisibilityService(&visibilityFixtures{}).Resolve(callerContext("alice"), "ws.child")
		custom, ok := err.(*exception.CustomError)
		if !ok || custom.Code != exception.InvalidParameterValue {
			t.Fatalf("dotted workspace: %v", err)
		}
	})

	t.Run("portal roots are kept", func(t *testing.T) {
		fixtures := &visibilityFixtures{roots: []string{"ws"}}
		visibility, err := NewSearchVisibilityService(fixtures).Resolve(callerContext("alice"), "ws")
		if err != nil || len(visibility.Roots) != 1 || visibility.Roots[0] != "ws" || fixtures.gotWs != "ws" {
			t.Fatalf("roots: %+v workspace %q err=%v", visibility, fixtures.gotWs, err)
		}
	})

	t.Run("empty roots match nothing", func(t *testing.T) {
		fixtures := &visibilityFixtures{}
		visibility, err := NewSearchVisibilityService(fixtures).Resolve(callerContext("alice"), "ws")
		if err != nil || visibility.Roots == nil || len(visibility.Roots) != 0 {
			t.Fatalf("empty roots: %+v err=%v", visibility, err)
		}
	})

	t.Run("portal failure is returned", func(t *testing.T) {
		fixtures := &visibilityFixtures{rootsErr: context.Canceled}
		_, err := NewSearchVisibilityService(fixtures).Resolve(callerContext("alice"), "ws")
		if err == nil {
			t.Fatal("portal failure was ignored")
		}
	})
}

func TestResolveCallerVisibility(t *testing.T) {
	t.Run("portal roots are kept", func(t *testing.T) {
		fixtures := &visibilityFixtures{caller: view.CallerPackageVisibility{Roots: []string{"ws", "other"}}}
		visibility, err := NewSearchVisibilityService(fixtures).ResolveCaller(callerContext("alice"))
		if err != nil || visibility.Unrestricted || len(visibility.Roots) != 2 {
			t.Fatalf("roots: %+v err=%v", visibility, err)
		}
	})

	t.Run("unrestricted stays unrestricted", func(t *testing.T) {
		fixtures := &visibilityFixtures{caller: view.CallerPackageVisibility{Unrestricted: true}}
		visibility, err := NewSearchVisibilityService(fixtures).ResolveCaller(callerContext("alice"))
		if err != nil || !visibility.Unrestricted || visibility.Roots == nil {
			t.Fatalf("unrestricted: %+v err=%v", visibility, err)
		}
	})

	t.Run("nil roots become empty", func(t *testing.T) {
		visibility, err := NewSearchVisibilityService(&visibilityFixtures{}).ResolveCaller(callerContext("alice"))
		if err != nil || visibility.Roots == nil || len(visibility.Roots) != 0 {
			t.Fatalf("empty roots: %+v err=%v", visibility, err)
		}
	})
}
