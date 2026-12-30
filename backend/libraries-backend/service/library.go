package service

import (
	"context"
	"errors"
	"fmt"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/client"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/entity"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/exception"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/repository"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/view"
	"net/http"
)

type LibraryService interface {
	Create(ctx context.Context, req view.LibraryCreateReq) (*view.Library, error)
	Get(ctx context.Context, id string) (*view.Library, error)
	Update(ctx context.Context, id string, req view.LibraryUpdateReq) (*view.Library, error)
	Delete(ctx context.Context, id string) error
}

func NewLibraryService(repo repository.CatalogRepository, registryService RegistryService, registryClient client.RegistryClient,
	authorization AuthorizationService, members MemberService, activity ActivityService) LibraryService {
	return libraryServiceImpl{
		catalogLifecycle: catalogLifecycle{kind: view.KindLibrary, catalogRepository: repo, authorizationService: authorization, memberService: members, activity: activity},
		registryService:  registryService,
		registryClient:   registryClient,
	}
}

type libraryServiceImpl struct {
	catalogLifecycle
	registryService RegistryService
	registryClient  client.RegistryClient
}

const maxAliasLength = 10

// checkMavenArtifactExists rejects a library whose artifact the registry does not know. The registry client
// answers 404 for a missing artifact, which on a create request is a bad body, so it becomes a 400.
func (l libraryServiceImpl) checkMavenArtifactExists(ctx context.Context, req view.LibraryCreateReq) error {
	registry, err := l.registryService.RegistryForRepository(ctx, req.Repository)
	if err != nil {
		return err
	}
	if registry == nil {
		return &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.RepositoryNotFound,
			Message: exception.RepositoryNotFoundMsg,
			Params:  map[string]interface{}{"repository": req.Repository},
		}
	}
	_, err = l.registryClient.ListMavenVersions(ctx, *registry, req.Repository, req.Coordinates.GroupId, req.Coordinates.ArtifactId)
	var customErr *exception.CustomError
	if errors.As(err, &customErr) && customErr.Code == exception.LibraryArtifactNotFound {
		customErr.Status = http.StatusBadRequest
	}
	return err
}

func (l libraryServiceImpl) Create(ctx context.Context, req view.LibraryCreateReq) (*view.Library, error) {
	if !req.Language.Valid() {
		return nil, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.InvalidParameterValue,
			Message: exception.InvalidParameterValueMsg,
			Params:  map[string]interface{}{"value": req.Language, "param": "language"},
		}
	}

	if len(req.Alias) == 0 || len(req.Alias) > maxAliasLength || !aliasPattern.MatchString(req.Alias) {
		return nil, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.InvalidParameterValue,
			Message: exception.InvalidAliasMsg,
			Params:  map[string]interface{}{"value": req.Alias, "param": "alias", "maxLength": maxAliasLength},
		}
	}

	coordinatesKey, err := req.Coordinates.CoordinatesKey(req.Language)
	if err != nil {
		return nil, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.InvalidCoordinates,
			Message: exception.InvalidCoordinatesMsg,
			Params:  map[string]interface{}{"language": req.Language, "details": err.Error()},
		}
	}

	repositoryExists, err := l.registryService.RepositoryExists(ctx, req.Repository)
	if err != nil {
		return nil, err
	}
	if !repositoryExists {
		return nil, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.RepositoryNotFound,
			Message: exception.RepositoryNotFoundMsg,
			Params:  map[string]interface{}{"repository": req.Repository},
		}
	}

	if req.Language == view.LanguageJava {
		if err := l.checkMavenArtifactExists(ctx, req); err != nil {
			return nil, err
		}
	}

	existing, err := l.catalogRepository.GetByCoordinates(ctx, req.Repository, coordinatesKey)
	if err != nil {
		return nil, err
	}

	if existing != nil {
		return nil, duplicateCoordinates(existing.Id)
	}
	coordinates, err := entity.CoordinatesMap(req.Coordinates)
	if err != nil {
		return nil, fmt.Errorf("failed to encode the coordinates: %w", err)
	}
	item := entity.CatalogItemEntity{
		Alias: req.Alias, Name: req.Name, Description: req.Description, ParentPackageId: req.ParentPackageId, DefaultRole: req.DefaultRole,
		Language: string(req.Language), Repository: req.Repository, Coordinates: coordinates, CoordinatesKey: coordinatesKey,
	}
	if err := l.create(ctx, &item); err != nil {
		return nil, err
	}
	result := entity.MakeLibraryView(item, false)
	return &result, nil
}

func duplicateCoordinates(id string) error {
	return &exception.CustomError{Status: http.StatusConflict, Code: exception.LibraryAlreadyExists, Message: exception.LibraryAlreadyExistsMsg, Params: map[string]interface{}{"libraryId": id}}
}

func (l libraryServiceImpl) Get(ctx context.Context, id string) (*view.Library, error) {
	item, err := l.get(ctx, id)
	if err != nil {
		return nil, err
	}
	result := entity.MakeLibraryView(item.CatalogItemEntity, item.IsFavorite)
	return &result, nil
}

func (l libraryServiceImpl) Update(ctx context.Context, id string, req view.LibraryUpdateReq) (*view.Library, error) {
	item, err := l.update(ctx, id, req)
	if err != nil {
		return nil, err
	}
	result := entity.MakeLibraryView(item.CatalogItemEntity, item.IsFavorite)
	return &result, nil
}
