package service

import (
	"context"
	"net/http"

	"github.com/Netcracker/qubership-apihub/backend/portal-backend/entity"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/exception"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/repository"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/view"
)

type TransformationService interface {
	GetDataForDocumentsTransformation(ctx context.Context, packageId, version string, filterReq view.DocumentsForTransformationFilterReq) (interface{}, error)
}

func NewTransformationService(publishedRepo repository.PublishedRepository, operationRepo repository.OperationRepository,
	packageVersionEnrichmentService PackageVersionEnrichmentService, operationGroupService OperationGroupService) TransformationService {
	return &transformationServiceImpl{
		publishedRepo:                   publishedRepo,
		operationRepo:                   operationRepo,
		packageVersionEnrichmentService: packageVersionEnrichmentService,
		operationGroupService:           operationGroupService,
	}
}

type transformationServiceImpl struct {
	publishedRepo                   repository.PublishedRepository
	operationRepo                   repository.OperationRepository
	packageVersionEnrichmentService PackageVersionEnrichmentService
	operationGroupService           OperationGroupService
}

func (t transformationServiceImpl) GetDataForDocumentsTransformation(ctx context.Context, packageId, version string, filterReq view.DocumentsForTransformationFilterReq) (interface{}, error) {
	versionEnt, err := t.publishedRepo.GetVersion(ctx, packageId, version)
	if err != nil {
		return nil, err
	}
	if versionEnt == nil {
		return nil, &exception.CustomError{
			Status:  http.StatusNotFound,
			Code:    exception.PublishedVersionNotFound,
			Message: exception.PublishedVersionNotFoundMsg,
			Params:  map[string]interface{}{"version": version},
		}
	}

	existingGroup, err := t.operationGroupService.GetOperationGroupForVersion(ctx, versionEnt, filterReq.ApiType, filterReq.OperationGroupType, filterReq.FilterByOperationGroup)
	if err != nil {
		return nil, err
	}
	if filterReq.OperationGroupType != "" {
		err = checkOperationGroupCalculated(existingGroup)
		if err != nil {
			return nil, err
		}
	}
	searchQuery := entity.ContentForDocumentsTransformationSearchQueryEntity{
		Limit:               filterReq.Limit,
		Offset:              filterReq.Offset,
		DocumentTypesFilter: view.GetDocumentTypesForApiType(filterReq.ApiType),
		OperationGroup:      existingGroup.GroupId,
	}

	operationByGroupEnts, err := t.operationRepo.GetGroupedOperations(ctx, versionEnt.PackageId, versionEnt.Version, versionEnt.Revision, filterReq.ApiType, existingGroup.GroupId, view.OperationListReq{})
	if err != nil {
		return nil, err
	}
	groupOperationIdsByVersion := make(map[string][]string)
	for _, operation := range operationByGroupEnts {
		versionKey := view.MakePackageRefKey(operation.PackageId, operation.Version, operation.Revision)
		groupOperationIdsByVersion[versionKey] = append(groupOperationIdsByVersion[versionKey], operation.OperationId)
	}
	versionDocuments := make([]view.DocumentForTransformationView, 0)
	content, err := t.publishedRepo.GetVersionRevisionContentForDocumentsTransformation(ctx, packageId, versionEnt.Version, versionEnt.Revision, searchQuery)
	if err != nil {
		return nil, err
	}

	packageVersions := make(map[string][]string, 0)

	for _, versionDocumentEnt := range content {
		versionKey := view.MakePackageRefKey(versionDocumentEnt.ContentPackageId, versionDocumentEnt.Version, versionDocumentEnt.Revision)
		transformationView := *entity.MakeDocumentForTransformationView(&versionDocumentEnt)
		transformationView.IncludedOperationIds = getCommonOperationFromGroupAndDocumentOperations(groupOperationIdsByVersion[versionKey], transformationView)
		versionDocuments = append(versionDocuments, transformationView)

		packageVersions[versionDocumentEnt.ContentPackageId] =
			append(packageVersions[versionDocumentEnt.ContentPackageId], view.MakeVersionRefKey(versionDocumentEnt.Version, versionDocumentEnt.Revision))
	}

	packagesRefs, err := t.packageVersionEnrichmentService.GetPackageVersionRefsMap(ctx, packageVersions)
	if err != nil {
		return nil, err
	}

	return &view.DocumentsForTransformationView{Documents: versionDocuments, Packages: packagesRefs}, nil
}

func getCommonOperationFromGroupAndDocumentOperations(groupOperationIds []string, document view.DocumentForTransformationView) []string {
	commonOperations := make([]string, 0)
	hash := make(map[string]struct{})

	for _, v := range groupOperationIds {
		hash[v] = struct{}{}
	}

	for _, v := range document.IncludedOperationIds {
		if _, ok := hash[v]; ok {
			commonOperations = append(commonOperations, v)
		}
	}

	return commonOperations
}
