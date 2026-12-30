package service

import (
	"context"
	"net/http"
	"strings"

	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/client"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/exception"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/view"
)

// SearchVisibilityService resolves which packages inside one workspace a search may return. The roots come
// from portal-backend's GetWorkspacePackageVisibilityRoots, the same call portal search makes.
type SearchVisibilityService interface {
	Resolve(ctx context.Context, workspaceId string) (view.SearchVisibility, error)
	ResolveCaller(ctx context.Context) (view.CallerPackageVisibility, error)
}

func NewSearchVisibilityService(apihubClient client.ApihubClient) SearchVisibilityService {
	return searchVisibilityServiceImpl{apihubClient: apihubClient}
}

type searchVisibilityServiceImpl struct {
	apihubClient client.ApihubClient
}

func (s searchVisibilityServiceImpl) Resolve(ctx context.Context, workspaceId string) (view.SearchVisibility, error) {
	if err := validateWorkspace(workspaceId); err != nil {
		return view.SearchVisibility{}, err
	}
	roots, err := s.apihubClient.GetWorkspacePackageVisibilityRoots(ctx, workspaceId)
	if err != nil {
		return view.SearchVisibility{}, err
	}
	if roots == nil {
		roots = []string{}
	}
	return view.SearchVisibility{Roots: roots}, nil
}

func (s searchVisibilityServiceImpl) ResolveCaller(ctx context.Context) (view.CallerPackageVisibility, error) {
	visibility, err := s.apihubClient.GetCallerPackageVisibilityRoots(ctx)
	if err != nil {
		return view.CallerPackageVisibility{}, err
	}
	if visibility.Roots == nil {
		visibility.Roots = []string{}
	}
	return visibility, nil
}

func validateWorkspace(workspaceId string) error {
	if workspaceId == "" {
		return &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.RequiredParamsMissing,
			Message: exception.RequiredParamsMissingMsg,
			Params:  map[string]interface{}{"params": "workspace"},
		}
	}
	if strings.Contains(workspaceId, ".") {
		return &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.InvalidParameterValue,
			Message: exception.InvalidParameterValueMsg,
			Params:  map[string]interface{}{"param": "workspace", "value": workspaceId},
		}
	}
	return nil
}
