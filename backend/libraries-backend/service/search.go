package service

import (
	"context"

	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/entity"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/repository"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/view"
)

// SearchService searches the content of tracked libraries. Results are limited to libraries the caller
// may read, using the same package visibility portal-backend applies to its own search.
type SearchService interface {
	SearchClasses(ctx context.Context, req view.SearchClassesReq) (*view.SearchClassesResult, error)
}

func NewSearchService(contentRepository repository.LibraryContentRepository, searchVisibility SearchVisibilityService, authorization AuthorizationService) SearchService {
	return searchServiceImpl{contentRepository: contentRepository, searchVisibility: searchVisibility, authorization: authorization}
}

type searchServiceImpl struct {
	contentRepository repository.LibraryContentRepository
	searchVisibility  SearchVisibilityService
	authorization     AuthorizationService
}

func (s searchServiceImpl) SearchClasses(ctx context.Context, req view.SearchClassesReq) (*view.SearchClassesResult, error) {
	for _, kind := range req.Kind {
		if !kind.Valid() {
			return nil, invalidParameter("kind", kind)
		}
	}
	if err := validateWorkspace(req.Workspace); err != nil {
		return nil, err
	}
	scope, empty, err := resolveReadScope(ctx, s.authorization, s.searchVisibility, req.Workspace)
	if err != nil {
		return nil, err
	}
	if empty {
		return &view.SearchClassesResult{Classes: []view.SearchResultClass{}}, nil
	}
	req.ReadScope = scope

	ents, err := s.contentRepository.SearchClasses(ctx, req)
	if err != nil {
		return nil, err
	}
	result := view.SearchClassesResult{Classes: make([]view.SearchResultClass, 0, len(ents))}
	for _, ent := range ents {
		result.Classes = append(result.Classes, entity.MakeClassSearchResultView(ent))
	}
	return &result, nil
}
