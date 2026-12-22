package service

import (
	"bufio"
	"bytes"
	"context"
	"encoding/csv"
	"fmt"
	"net/http"
	"path"
	"regexp"
	"sort"
	"strings"
	"time"

	"github.com/Netcracker/qubership-apihub/backend/portal-backend/secctx"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/utils"
	"github.com/google/uuid"
	log "github.com/sirupsen/logrus"

	"github.com/Netcracker/qubership-apihub/backend/portal-backend/crypto"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/entity"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/exception"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/metrics"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/repository"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/view"
)

const (
	csvPublishTimeout         = 60 * time.Minute
	statusFinalizationTimeout = 30 * time.Second
	draftCleanupTimeout       = 240 * time.Minute
)

type VersionService interface {
	SetBuildService(buildService BuildService)

	GetPackageVersionContent(ctx context.Context, packageId string, versionName string, includeSummary bool, includeOperations bool, includeGroups bool, showOnlyDeleted bool) (*view.VersionContent, error)
	GetPackageVersionsView(ctx context.Context, req view.VersionListReq, showOnlyDeleted bool) (*view.PublishedVersionsView, error)
	DeleteVersion(ctx context.Context, packageId string, versionName string) error
	PatchVersion(ctx context.Context, packageId string, versionName string, status *string, versionLabels *[]string) (*view.VersionContent, error)
	GetLatestContentDataBySlug(ctx context.Context, packageId string, versionName string, slug string) (*view.PublishedContent, *view.ContentData, error)
	GetLatestDocumentBySlug(ctx context.Context, packageId string, versionName string, slug string) (*view.PublishedDocument, error)
	GetLatestDocuments(ctx context.Context, packageId string, versionName string, skipRefs bool, filterReq view.DocumentsFilterReq) (*view.VersionDocuments, error)
	GetSharedFile(ctx context.Context, sharedFileId string) ([]byte, string, error)
	SharePublishedFile(ctx context.Context, packageId string, versionName string, slug string) (*view.SharedUrlResult, error)
	GetVersionValidationChanges_deprecated(ctx context.Context, packageId string, versionName string) (*view.VersionValidationChanges_deprecated, error)
	GetVersionValidationProblems_deprecated(ctx context.Context, packageId string, versionName string) (*view.VersionValidationProblems_deprecated, error)
	GetDefaultVersion(ctx context.Context, packageId string) (string, error)
	GetVersionDetails(ctx context.Context, packageId string, versionName string) (*view.VersionDetails, error)
	GetVersionReferencesV3(ctx context.Context, packageId string, versionName string) (*view.VersionReferencesV3, error)
	SearchForPackages(ctx context.Context, searchReq view.SearchQueryReq_deprecated) (*view.SearchResult, error)
	SearchForDocuments(ctx context.Context, searchReq view.SearchQueryReq_deprecated) (*view.SearchResult, error)
	GetVersionStatus(ctx context.Context, packageId string, version string) (string, error)
	GetLatestRevision(ctx context.Context, packageId string, versionName string) (int, error)
	GetVersionChanges(ctx context.Context, packageId, version, apiType string, severities []string, changelogCalculationParams view.VersionChangesReq) (*view.VersionChangesView, error)
	GetVersionRevisionsList(ctx context.Context, packageId, versionName string, filterReq view.PagingFilterReq) (*view.PackageVersionRevisions, error)
	GetTransformedDocuments(ctx context.Context, packageId string, version string, apiType string, groupType view.OperationGroupType, groupName string, buildType string, format string) ([]byte, error)
	DeleteVersionsRecursively(ctx context.Context, packageId string, retention time.Time) (string, error)
	CopyVersion(ctx context.Context, packageId string, version string, req view.CopyVersionReq) (string, error)
	GetPublishedVersionsHistory(ctx context.Context, filter view.PublishedVersionHistoryFilter) ([]view.PublishedVersionHistoryView, error)
	StartPublishFromCSV(ctx context.Context, req view.PublishFromCSVReq) (string, error)
	GetCSVDashboardPublishStatus(ctx context.Context, publishId string) (*view.CSVDashboardPublishStatusResponse, error)
	GetCSVDashboardPublishReport(ctx context.Context, publishId string) ([]byte, error)
	UpdateDocumentShareability(ctx context.Context, packageId string, versionName string, slug string, shareability string) error
	BulkUpdateDocumentShareability(ctx context.Context, rows []view.ShareabilityReportRow) error
	GetVersionDocumentsMetadata(ctx context.Context, packageId string, versionName string) (docs []entity.PublishedContentEntity, found bool, err error)
	GetVersionNotifications(ctx context.Context, packageId string, versionName string, filter view.NotificationsFilter) (*view.Notifications, error)
	GetComparisonNotifications(ctx context.Context, packageId string, versionName string, previousVersionPackageId string, previousVersion string, filter view.NotificationsFilter) (*view.Notifications, error)
}

func NewVersionService(favoritesRepo repository.FavoritesRepository,
	publishedRepo repository.PublishedRepository,
	publishedService PublishedService,
	operationRepo repository.OperationRepository,
	exportRepository repository.ExportResultRepository,
	operationService OperationService,
	atService ActivityTrackingService,
	systemInfoService SystemInfoService,
	packageVersionEnrichmentService PackageVersionEnrichmentService,
	portalService PortalService,
	versionCleanupRepository repository.VersionCleanupRepository,
	operationGroupService OperationGroupService,
	monitoringService MonitoringService,
	roleService RoleService,
	ddlContractService DDLContractService,
	mcpContractService MCPContractService) VersionService {
	return &versionServiceImpl{
		favoritesRepo:                          favoritesRepo,
		publishedRepo:                          publishedRepo,
		exportRepository:                       exportRepository,
		publishedService:                       publishedService,
		operationRepo:                          operationRepo,
		operationService:                       operationService,
		atService:                              atService,
		systemInfoService:                      systemInfoService,
		packageVersionEnrichmentService:        packageVersionEnrichmentService,
		portalService:                          portalService,
		versionCleanupRepository:               versionCleanupRepository,
		operationGroupService:                  operationGroupService,
		monitoringService:                      monitoringService,
		roleService:                            roleService,
		ddlContractService:                     ddlContractService,
		mcpContractService:                     mcpContractService,
		previousVersionStatusValidationEnabled: systemInfoService.GetFeatureFlags().PreviousVersionStatusValidation,
	}
}

type versionServiceImpl struct {
	favoritesRepo                          repository.FavoritesRepository
	publishedRepo                          repository.PublishedRepository
	publishedService                       PublishedService
	operationRepo                          repository.OperationRepository
	exportRepository                       repository.ExportResultRepository
	operationService                       OperationService
	atService                              ActivityTrackingService
	systemInfoService                      SystemInfoService
	packageVersionEnrichmentService        PackageVersionEnrichmentService
	portalService                          PortalService
	versionCleanupRepository               repository.VersionCleanupRepository
	buildService                           BuildService
	operationGroupService                  OperationGroupService
	monitoringService                      MonitoringService
	roleService                            RoleService
	ddlContractService                     DDLContractService
	mcpContractService                     MCPContractService
	previousVersionStatusValidationEnabled bool
}

func (v *versionServiceImpl) SetBuildService(buildService BuildService) {
	v.buildService = buildService
}

func (v versionServiceImpl) SharePublishedFile(ctx context.Context, packageId string, versionName string, slug string) (*view.SharedUrlResult, error) {
	version, err := v.publishedRepo.GetVersion(ctx, packageId, versionName)
	if err != nil {
		return nil, err
	}
	if version == nil {
		return nil, &exception.CustomError{
			Status:  http.StatusNotFound,
			Code:    exception.PublishedVersionNotFound,
			Message: exception.PublishedVersionNotFoundMsg,
			Params:  map[string]interface{}{"version": versionName},
		}
	}

	content, err := v.publishedRepo.GetLatestContentBySlug(ctx, packageId, version.Version, slug)
	if err != nil {
		return nil, err
	}

	if content == nil {
		return nil, &exception.ContentNotFoundError{ContentId: slug}
	}

	for attempts := 0; attempts < 100; attempts++ {
		sharedIdInfoEntity, err := v.publishedRepo.GetFileSharedInfo(ctx, packageId, slug, version.Version)
		if err != nil {
			return nil, err
		}
		if sharedIdInfoEntity != nil {
			return entity.MakeSharedUrlInfoV2(sharedIdInfoEntity), nil
		}

		newSharedUrlInfoEntity := &entity.SharedUrlInfoEntity{
			SharedId:  generateSharedId(8),
			PackageId: packageId,
			Version:   version.Version,
			FileId:    slug, // TODO: Slug!
		}
		if err := v.publishedRepo.CreateFileSharedInfo(ctx, newSharedUrlInfoEntity); err != nil {
			if customError, ok := err.(*exception.CustomError); ok {
				if customError.Code == exception.GeneratedSharedIdIsNotUnique {
					continue
				} else {
					return nil, err
				}
			}
		} else {
			return entity.MakeSharedUrlInfoV2(newSharedUrlInfoEntity), nil
		}
	}
	return nil, fmt.Errorf("failed to generate unique shared id")
}

func generateSharedId(size int) string {
	rndHash := crypto.CreateRandomHash()
	return strings.ToLower(rndHash[:size])
}

func (v versionServiceImpl) GetSharedFile(ctx context.Context, sharedFileId string) ([]byte, string, error) {
	sharedFileIdInfo, err := v.publishedRepo.GetFileSharedInfoById(ctx, sharedFileId)
	if err != nil {
		return nil, "", err
	}
	if sharedFileIdInfo == nil {
		return nil, "", &exception.CustomError{
			Status:  http.StatusNotFound,
			Code:    exception.SharedFileIdNotFound,
			Message: exception.SharedFileIdNotFoundMsg,
			Params:  map[string]interface{}{"sharedFileId": sharedFileId},
		}
	}
	version, err := v.publishedRepo.GetVersionIncludingDeleted(ctx, sharedFileIdInfo.PackageId, sharedFileIdInfo.Version)
	if err != nil {
		return nil, "", err
	}
	if version == nil {
		return nil, "", &exception.CustomError{
			Status:  http.StatusNotFound,
			Code:    exception.PublishedVersionNotFound,
			Message: exception.PublishedVersionNotFoundMsg,
			Params:  map[string]interface{}{"version": sharedFileIdInfo.Version},
		}
	}
	if version.DeletedAt != nil && !version.DeletedAt.IsZero() {
		return nil, "", &exception.CustomError{
			Status:  http.StatusGone,
			Code:    exception.SharedContentUnavailable,
			Message: exception.SharedContentUnavailableMsg,
			Params:  map[string]interface{}{"sharedFileId": sharedFileId},
		}
	}

	content, err := v.publishedRepo.GetLatestContentBySlug(ctx, sharedFileIdInfo.PackageId, sharedFileIdInfo.Version, sharedFileIdInfo.FileId)
	if err != nil {
		return nil, "", err
	}
	if content == nil {
		return nil, "", &exception.CustomError{
			Status:  http.StatusNotFound,
			Code:    exception.NoContentFoundForSharedId,
			Message: exception.NoContentFoundForSharedIdMsg,
			Params:  map[string]interface{}{"sharedFileId": sharedFileId},
		}
	}

	pce, err := v.publishedRepo.GetContentData(ctx, content.PackageId, content.Checksum)
	if err != nil {
		return nil, "", err
	}
	if pce == nil {
		return nil, "", &exception.CustomError{
			Status:  http.StatusNotFound,
			Code:    exception.NoContentFoundForSharedId,
			Message: exception.NoContentFoundForSharedIdMsg,
			Params:  map[string]interface{}{"sharedFileId": sharedFileId},
		}
	}

	attachmentFileName := content.FileId
	if content.Format == view.JsonFormat {
		attachmentFileName = fmt.Sprintf("%s.%s", strings.TrimSuffix(content.FileId, path.Ext(content.FileId)), string(view.JsonExtension))
	}
	return pce.Data, attachmentFileName, nil
}

func (v versionServiceImpl) GetLatestDocumentBySlug(ctx context.Context, packageId string, versionName string, slug string) (*view.PublishedDocument, error) {
	versionEnt, err := v.publishedRepo.GetVersion(ctx, packageId, versionName)
	if err != nil {
		return nil, err
	}
	if versionEnt == nil {
		return nil, &exception.CustomError{
			Status:  http.StatusNotFound,
			Code:    exception.PublishedVersionNotFound,
			Message: exception.PublishedVersionNotFoundMsg,
			Params:  map[string]interface{}{"version": versionName},
		}
	}

	document, err := v.publishedRepo.GetLatestContentBySlug(ctx, packageId, versionName, slug)
	if err != nil {
		return nil, err
	}
	if document == nil {
		return nil, &exception.CustomError{
			Status:  http.StatusNotFound,
			Code:    exception.ContentSlugNotFound,
			Message: exception.ContentSlugNotFoundMsg,
			Params:  map[string]interface{}{"contentSlug": slug},
		}
	}
	operationEnts, err := v.operationRepo.GetOperationsByIds(ctx, versionEnt.PackageId, versionEnt.Version, versionEnt.Revision, document.OperationIds)
	if err != nil {
		return nil, err
	}
	operations := make([]interface{}, 0)
	for _, operationEnt := range operationEnts {
		operations = append(operations, entity.MakeDocumentsOperationView(operationEnt))
	}
	documentView := entity.MakePublishedDocumentView(document)
	documentView.Operations = operations
	return documentView, nil
}

func (v versionServiceImpl) GetLatestDocuments(ctx context.Context, packageId string, versionName string, skipRefs bool, filterReq view.DocumentsFilterReq) (*view.VersionDocuments, error) {
	version, err := v.publishedRepo.GetVersion(ctx, packageId, versionName)
	if err != nil {
		return nil, err
	}
	if version == nil {
		return nil, &exception.CustomError{
			Status:  http.StatusNotFound,
			Code:    exception.PublishedVersionNotFound,
			Message: exception.PublishedVersionNotFoundMsg,
			Params:  map[string]interface{}{"version": versionName},
		}
	}

	documentTypesFilter := view.GetDocumentTypesForApiType(filterReq.ApiType)
	if filterReq.ContractType != "" {
		documentTypesFilter = view.GetDocumentTypesForContractType(filterReq.ContractType)
	}
	searchQuery := entity.PublishedContentSearchQueryEntity{
		TextFilter:          filterReq.TextFilter,
		Limit:               filterReq.Limit,
		Offset:              filterReq.Offset,
		DocumentTypesFilter: documentTypesFilter,
	}

	versionDocuments := make([]view.PublishedDocumentRefView, 0)
	packageVersions := make(map[string][]string, 0)
	versionDocumentEnts, err := v.publishedRepo.GetRevisionContentWithLimit(ctx, packageId, version.Version, version.Revision, skipRefs, searchQuery)
	if err != nil {
		return nil, err
	}
	for _, versionDocumentEnt := range versionDocumentEnts {
		tmpEnt := versionDocumentEnt
		versionDocuments = append(versionDocuments, *entity.MakePublishedDocumentRefView2(&tmpEnt))
		packageVersions[tmpEnt.PackageId] = append(packageVersions[tmpEnt.PackageId], view.MakeVersionRefKey(tmpEnt.Version, tmpEnt.Revision))
	}

	packagesRefs, err := v.packageVersionEnrichmentService.GetPackageVersionRefsMap(ctx, packageVersions)
	if err != nil {
		return nil, err
	}
	return &view.VersionDocuments{Documents: versionDocuments, Packages: packagesRefs}, nil
}

func (v versionServiceImpl) GetVersionReferencesV3(ctx context.Context, packageId string, versionName string) (*view.VersionReferencesV3, error) {
	versionEnt, err := v.publishedRepo.GetVersion(ctx, packageId, versionName)
	if err != nil {
		return nil, err
	}
	if versionEnt == nil {
		return nil, &exception.CustomError{
			Status:  http.StatusNotFound,
			Code:    exception.PublishedVersionNotFound,
			Message: exception.PublishedVersionNotFoundMsg,
			Params:  map[string]interface{}{"version": versionName},
		}
	}
	versionReferences := make([]view.VersionReferenceV3, 0)

	publishedReferencesEnts, err := v.publishedRepo.GetVersionRefsV3(ctx, versionEnt.PackageId, versionEnt.Version, versionEnt.Revision)
	if err != nil {
		return nil, err
	}
	packageVersions := make(map[string][]string, 0)
	for _, refEntity := range publishedReferencesEnts {
		versionReferences = append(versionReferences, entity.MakePublishedReferenceView(refEntity))
		packageVersions[refEntity.RefPackageId] = append(packageVersions[refEntity.RefPackageId], view.MakeVersionRefKey(refEntity.RefVersion, refEntity.RefRevision))
	}
	packagesRefs, err := v.packageVersionEnrichmentService.GetPackageVersionRefsMap(ctx, packageVersions)
	if err != nil {
		return nil, err
	}
	return &view.VersionReferencesV3{References: versionReferences, Packages: packagesRefs}, nil
}

func (v versionServiceImpl) GetLatestContentDataBySlug(ctx context.Context, packageId string, versionName string, slug string) (*view.PublishedContent, *view.ContentData, error) {
	ent, err := v.publishedRepo.GetVersion(ctx, packageId, versionName)
	if err != nil {
		return nil, nil, err
	}
	if ent == nil {
		return nil, nil, &exception.CustomError{
			Status:  http.StatusNotFound,
			Code:    exception.PublishedVersionNotFound,
			Message: exception.PublishedVersionNotFoundMsg,
			Params:  map[string]interface{}{"version": versionName},
		}
	}

	content, err := v.publishedRepo.GetRevisionContentBySlug(ctx, packageId, ent.Version, slug, ent.Revision)
	if err != nil {
		return nil, nil, err
	}
	if content == nil {
		return nil, nil, &exception.CustomError{
			Status:  http.StatusNotFound,
			Code:    exception.ContentSlugNotFound,
			Message: exception.ContentSlugNotFoundMsg,
			Params:  map[string]interface{}{"contentSlug": slug},
		}
	}

	pce, err := v.publishedRepo.GetContentData(ctx, packageId, content.Checksum)
	if err != nil {
		return nil, nil, err
	}
	if pce == nil {
		return nil, nil, &exception.CustomError{
			Status:  http.StatusNotFound,
			Code:    exception.ContentSlugNotFound,
			Message: exception.ContentSlugNotFoundMsg,
			Params:  map[string]interface{}{"contentSlug": slug},
		}
	}
	return entity.MakePublishedContentView(content), entity.MakeContentDataViewPub(content, pce), nil
}

func (v versionServiceImpl) DeleteVersion(ctx context.Context, packageId string, versionName string) error {
	version, revision, err := repository.SplitVersionRevision(versionName)
	if err != nil {
		return err
	}
	versionEnt, err := v.publishedRepo.GetVersion(ctx, packageId, version)
	if err != nil {
		return err
	}
	if versionEnt == nil {
		return &exception.CustomError{
			Status:  http.StatusNotFound,
			Code:    exception.PublishedPackageVersionNotFound,
			Message: exception.PublishedPackageVersionNotFoundMsg,
			Params:  map[string]interface{}{"version": version, "packageId": packageId},
		}
	}
	if revision != 0 && revision != versionEnt.Revision {
		return &exception.CustomError{
			Status:  http.StatusNotFound,
			Code:    exception.UnableToDeleteOldRevision,
			Message: exception.UnableToDeleteOldRevisionMsg,
		}
	}
	referencingDashboards, err := v.publishedRepo.GetVersionReferencingDashboards(ctx, packageId, versionEnt.Version)
	if err != nil {
		return err
	}
	if len(referencingDashboards) > 0 {
		log.Warnf("Blocked deletion of version %s of package %s by user %s: referenced by dashboards %v",
			versionEnt.Version, packageId, secctx.GetUserId(ctx), referencingDashboards)
		accessible, hiddenCount, err := v.roleService.FilterVersionsByPackageReadAccess(ctx, referencingDashboards)
		if err != nil {
			return err
		}
		return &exception.CustomError{
			Status:  http.StatusConflict,
			Code:    exception.ReferencedByDashboard,
			Message: exception.VersionReferencedByDashboardMsg,
			Params: map[string]interface{}{
				"packageId":  packageId,
				"version":    versionEnt.Version,
				"dashboards": entity.FormatVersionKeysWithHidden(accessible, hiddenCount, "dashboard version"),
			},
		}
	}
	err = v.publishedService.DeleteVersion(ctx, packageId, versionEnt.Version)
	if err != nil {
		return err
	}
	dataMap := map[string]interface{}{}
	dataMap["version"] = versionEnt.Version
	dataMap["revision"] = versionEnt.Revision
	dataMap["status"] = versionEnt.Status

	v.atService.TrackEvent(ctx, view.ActivityTrackingEvent{
		Type:      view.ATETDeleteVersion,
		Data:      dataMap,
		PackageId: packageId,
		Date:      time.Now(),
		UserId:    secctx.GetUserId(ctx),
	})
	return nil
}

func (v versionServiceImpl) PatchVersion(ctx context.Context, packageId string, versionName string, status *string, versionLabels *[]string) (*view.VersionContent, error) {
	version, revision, err := repository.SplitVersionRevision(versionName)
	if err != nil {
		return nil, err
	}
	versionEnt, err := v.publishedRepo.GetVersion(ctx, packageId, version)
	if err != nil {
		return nil, err
	}
	if versionEnt == nil {
		return nil, &exception.CustomError{
			Status:  http.StatusNotFound,
			Code:    exception.PublishedPackageVersionNotFound,
			Message: exception.PublishedPackageVersionNotFoundMsg,
			Params:  map[string]interface{}{"version": versionName, "packageId": packageId},
		}
	}
	if revision != 0 && revision != versionEnt.Revision {
		return nil, &exception.CustomError{
			Status:  http.StatusNotFound,
			Code:    exception.UnableToChangeOldRevision,
			Message: exception.UnableToChangeOldRevisionMsg,
		}
	}
	dataMap := map[string]interface{}{}
	versionMeta := make([]string, 0)

	if status != nil {
		newStatus := *status
		if newStatus == string(view.Release) {
			hasErrors, err := VersionHasAnyErrors(ctx, v.publishedRepo, versionEnt.PackageId, versionEnt.Version, versionEnt.Revision)
			if err != nil {
				return nil, err
			}
			if hasErrors {
				return nil, &exception.CustomError{
					Status:  http.StatusBadRequest,
					Code:    exception.VersionHasErrors,
					Message: exception.VersionStatusChangeWithErrorsMsg,
					Params:  map[string]interface{}{"packageId": packageId, "version": versionEnt.Version},
				}
			}
			packEnt, err := v.publishedRepo.GetPackage(ctx, packageId)
			if err != nil {
				return nil, err
			}
			var pattern string
			if packEnt.ReleaseVersionPattern != "" {
				pattern = packEnt.ReleaseVersionPattern
			} else {
				pattern = ".*"
			}
			err = ReleaseVersionMatchesPattern(versionEnt.Version, pattern)
			if err != nil {
				return nil, err
			}

			// A release version's previous version must be a release.
			if v.previousVersionStatusValidationEnabled && versionEnt.PreviousVersion != "" {
				previousVersionPackageId := versionEnt.PreviousVersionPackageId
				if previousVersionPackageId == "" {
					previousVersionPackageId = packageId
				}
				previousVersionStatus, _, found, err := v.publishedService.GetVersionStatus(ctx, previousVersionPackageId, versionEnt.PreviousVersion)
				if err != nil {
					return nil, err
				}
				if found && previousVersionStatus == string(view.Draft) {
					log.Debugf("Blocked changing version %s of package %s to 'release' status by user %s: previous version %s of package %s has 'draft' status",
						versionEnt.Version, packageId, secctx.GetUserId(ctx), versionEnt.PreviousVersion, previousVersionPackageId)
					return nil, &exception.CustomError{
						Status:  http.StatusBadRequest,
						Code:    exception.InvalidReleaseVersionChain,
						Message: exception.VersionStatusChangePreviousVersionNotReleaseMsg,
						Params: map[string]interface{}{
							"packageId":                packageId,
							"version":                  versionEnt.Version,
							"previousVersionPackageId": previousVersionPackageId,
							"previousVersion":          versionEnt.PreviousVersion,
						},
					}
				}
			}
		}

		// Changing a release version to draft must not leave a release version that references it as its previous version.
		if v.previousVersionStatusValidationEnabled && newStatus == string(view.Draft) && versionEnt.Status == string(view.Release) {
			if err := v.publishedService.CheckNoReleaseDependentVersions(ctx, packageId, versionEnt.Version); err != nil {
				return nil, err
			}
		}

		dataMap["oldStatus"] = versionEnt.Status
		dataMap["newStatus"] = newStatus
		versionMeta = append(versionMeta, "status")
	}

	if versionLabels != nil {
		dataMap["oldVersionLabels"] = versionEnt.Labels
		dataMap["newVersionLabels"] = versionLabels
		versionMeta = append(versionMeta, "versionLabels")
	}

	_, err = v.publishedRepo.PatchVersion(ctx, packageId, versionEnt.Version, status, versionLabels)
	if err != nil {
		return nil, err
	}

	result, err := v.GetPackageVersionContent(ctx, packageId, versionEnt.Version, true, false, false, false)
	if err != nil {
		return nil, err
	}
	dataMap["version"] = versionEnt.Version
	dataMap["revision"] = versionEnt.Revision
	dataMap["versionMeta"] = versionMeta
	v.atService.TrackEvent(ctx, view.ActivityTrackingEvent{
		Type:      view.ATETPatchVersionMeta,
		Data:      dataMap,
		PackageId: packageId,
		Date:      time.Now(),
		UserId:    secctx.GetUserId(ctx),
	})

	if status != nil {
		oldStatus := versionEnt.Status
		newStatus := *status

		if oldStatus != string(view.Release) && newStatus == string(view.Release) {
			err = v.monitoringService.IncreaseBusinessMetricCounterForDate(
				ctx,
				versionEnt.CreatedBy,
				metrics.ReleaseVersionsPublished,
				packageId,
				versionEnt.PublishedAt,
			)
			if err != nil {
				log.Errorf("Failed to increase ReleaseVersionsPublished metric: %v", err)
			}
		}

		if oldStatus == string(view.Release) && newStatus != string(view.Release) {
			err = v.monitoringService.DecreaseBusinessMetricCounterForDate(
				ctx,
				versionEnt.CreatedBy,
				metrics.ReleaseVersionsPublished,
				packageId,
				versionEnt.PublishedAt,
			)
			if err != nil {
				log.Errorf("Failed to decrease ReleaseVersionsPublished metric: %v", err)
			}
		}
	}

	return result, nil
}

func (v versionServiceImpl) GetPackageVersionsView(ctx context.Context, req view.VersionListReq, showOnlyDeleted bool) (*view.PublishedVersionsView, error) {
	var packageEnt *entity.PackageEntity
	var err error
	if showOnlyDeleted {
		packageEnt, err = v.publishedRepo.GetPackageIncludingDeleted(ctx, req.PackageId)
	} else {
		packageEnt, err = v.publishedRepo.GetPackage(ctx, req.PackageId)
	}
	if err != nil {
		return nil, err
	}

	// When invoked from ListDeletedPackageVersions API -
	// If package deletedAt field is nil, then "package not found" error is returned
	if packageEnt == nil || (showOnlyDeleted && packageEnt.DeletedAt == nil) {
		return nil, &exception.CustomError{
			Status:  http.StatusNotFound,
			Code:    exception.PackageNotFound,
			Message: exception.PackageNotFoundMsg,
			Params:  map[string]interface{}{"packageId": req.PackageId},
		}
	}

	versions := make([]view.PublishedVersionListView, 0)
	versionSortByPG := entity.GetVersionSortByPG(req.SortBy)

	// sortBy and sortOrder are not request params for GetDeletedPackageVersions API -
	// Hence, they needs not be validated when the GetDeletedPackageVersions API is invoked.
	if versionSortByPG == "" && !showOnlyDeleted {
		return nil, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.InvalidParameterValue,
			Message: exception.InvalidParameterValueMsg,
			Params:  map[string]interface{}{"param": "sortBy", "value": req.SortBy},
		}
	}
	versionSortOrderPG := entity.GetVersionSortOrderPG(req.SortOrder)
	if versionSortOrderPG == "" && !showOnlyDeleted {
		return nil, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.InvalidParameterValue,
			Message: exception.InvalidParameterValueMsg,
			Params:  map[string]interface{}{"param": "sortOrder", "value": req.SortOrder},
		}
	}

	searchQueryReq := entity.PublishedVersionSearchQueryEntity{
		PackageId:  req.PackageId,
		Statuses:   req.Statuses,
		Label:      req.Label,
		TextFilter: req.TextFilter,
		SortBy:     versionSortByPG,
		SortOrder:  versionSortOrderPG,
		Limit:      req.Limit,
		Offset:     req.Page * req.Limit,
	}
	ents, err := v.publishedRepo.GetReadonlyPackageVersionsWithLimit(ctx, searchQueryReq, req.CheckRevisions, showOnlyDeleted)
	if err != nil {
		return nil, err
	}
	versionKeys := make([]entity.PublishedVersionKeyEntity, 0, len(ents))
	for _, ent := range ents {
		version := entity.MakeReadonlyPublishedVersionListView2(&ent)
		versions = append(versions, *version)
		versionKeys = append(versionKeys, entity.PublishedVersionKeyEntity{
			PackageId: ent.PackageId,
			Version:   ent.Version,
			Revision:  ent.Revision,
		})
	}

	errorSummaries, err := v.publishedRepo.GetVersionsErrorSummary(ctx, versionKeys, showOnlyDeleted)
	if err != nil {
		return nil, err
	}
	for i, key := range versionKeys {
		errorSummary, exists := errorSummaries[key]
		if !exists {
			continue
		}
		versions[i].HasErrors = errorSummary.VersionHasErrors()
		if ents[i].PreviousVersion != "" {
			changelogHasErrors := errorSummary.ChangelogHasAnyErrors()
			versions[i].ChangelogHasErrors = &changelogHasErrors
		}
	}
	return &view.PublishedVersionsView{Versions: versions}, nil
}

func (v versionServiceImpl) GetPackageVersionContent(ctx context.Context, packageId string, version string, includeSummary bool, includeOperations bool, includeGroups bool, showOnlyDeleted bool) (*view.VersionContent, error) {
	versionEnt, err := v.publishedRepo.GetReadonlyVersion(ctx, packageId, version, showOnlyDeleted)
	if err != nil {
		return nil, err
	}
	if versionEnt == nil {
		return nil, &exception.CustomError{
			Status:  http.StatusNotFound,
			Code:    exception.PublishedPackageVersionNotFound,
			Message: exception.PublishedPackageVersionNotFoundMsg,
			Params:  map[string]interface{}{"version": version, "packageId": packageId},
		}
	}

	var latestRevision int
	if showOnlyDeleted {
		latestRevision, err = v.publishedRepo.GetDeletedPackageLatestRevision(ctx, versionEnt.PackageId, versionEnt.Version)
	} else {
		latestRevision, err = v.publishedRepo.GetLatestRevision(ctx, versionEnt.PackageId, versionEnt.Version)
	}

	if err != nil {
		return nil, err
	}
	if latestRevision == 0 {
		return nil, &exception.CustomError{
			Status:  http.StatusNotFound,
			Code:    exception.PublishedPackageVersionNotFound,
			Message: exception.PublishedPackageVersionNotFoundMsg,
			Params:  map[string]interface{}{"version": version, "packageId": packageId},
		}
	}

	documentErrorEnts, err := v.publishedRepo.GetVersionDocumentErrorSummary(ctx, versionEnt.PackageId, versionEnt.Version, versionEnt.Revision, showOnlyDeleted)
	if err != nil {
		return nil, err
	}
	apiTypeHasErrors := make(map[string]bool)
	ddlHasErrors := false
	mcpEndpointHasErrors := make(map[string]bool)
	for _, ent := range documentErrorEnts {
		if !ent.HasErrors {
			continue
		}
		if apiType := view.GetApiTypeForDocumentType(ent.DataType); apiType != "" {
			apiTypeHasErrors[apiType] = true
		}
		switch view.GetContractTypeForDocumentType(ent.DataType) {
		case view.ContractTypeDdl:
			ddlHasErrors = true
		case view.ContractTypeMcp:
			if ent.McpEndpoint != "" {
				mcpEndpointHasErrors[ent.McpEndpoint] = true
			}
		}
	}

	errorSummary, err := v.publishedRepo.GetVersionErrorSummary(ctx, versionEnt.PackageId, versionEnt.Version, versionEnt.Revision, showOnlyDeleted)
	if err != nil {
		return nil, err
	}
	if errorSummary == nil {
		errorSummary = &entity.VersionErrorSummaryEntity{}
	}

	versionContent := &view.VersionContent{
		PublishedAt:              versionEnt.PublishedAt,
		PublishedBy:              *entity.MakePrincipalView(&versionEnt.PrincipalEntity),
		PreviousVersion:          view.MakeVersionRefKey(versionEnt.PreviousVersion, versionEnt.PreviousVersionRevision),
		PreviousVersionPackageId: versionEnt.PreviousVersionPackageId,
		VersionLabels:            versionEnt.Labels,
		Status:                   versionEnt.Status,
		NotLatestRevision:        versionEnt.Revision != latestRevision,
		PackageId:                versionEnt.PackageId,
		Version:                  view.MakeVersionRefKey(versionEnt.Version, versionEnt.Revision),
		RevisionsCount:           latestRevision,
		ApiProcessorVersion:      versionEnt.Metadata.GetBuilderVersion(),
		HasErrors:                errorSummary.VersionHasErrors(),
	}

	versionOperationTypes, err := v.getVersionOperationTypes(ctx, versionEnt, includeSummary, includeOperations, showOnlyDeleted, apiTypeHasErrors)
	if err != nil {
		return nil, err
	}
	if includeGroups {
		versionContent.OperationGroups, err = v.getVersionOperationGroups(ctx, versionEnt)
		if err != nil {
			return nil, err
		}
	}

	versionContent.OperationTypes = versionOperationTypes

	if includeSummary {
		if versionEnt.PreviousVersion != "" {
			changelogHasErrors := errorSummary.ChangelogHasAnyErrors()
			versionContent.ChangelogHasErrors = &changelogHasErrors
		}

		versionRefKey := view.MakeVersionRefKey(versionEnt.Version, versionEnt.Revision)
		ddlSummary, err := v.ddlContractService.GetVersionSummary(ctx, packageId, versionRefKey)
		if err != nil {
			return nil, err
		}
		mcpSummary, err := v.mcpContractService.GetVersionSummary(ctx, packageId, versionRefKey)
		if err != nil {
			return nil, err
		}
		if ddlHasErrors {
			if ddlSummary == nil {
				ddlSummary = &view.DdlVersionContractSummary{}
			}
			ddlSummary.HasErrors = true
		}
		for mcpEndpoint := range mcpEndpointHasErrors {
			if mcpSummary == nil {
				mcpSummary = make(map[string]view.McpEndpointSummary)
			}
			endpointSummary := mcpSummary[mcpEndpoint]
			endpointSummary.HasErrors = true
			mcpSummary[mcpEndpoint] = endpointSummary
		}
		if ddlSummary != nil || mcpSummary != nil {
			versionContent.ContractsSummary = &view.ContractsSummaryView{
				DDL: ddlSummary,
				MCP: mcpSummary,
			}
		}
	}

	return versionContent, nil
}

func (v versionServiceImpl) getVersionOperationTypes(ctx context.Context, versionEnt *entity.PackageVersionRevisionEntity, includeSummary bool, includeOperations bool, showOnlyDeleted bool, apiTypeHasErrors map[string]bool) ([]view.VersionOperationType, error) {
	if !includeSummary && !includeOperations {
		return nil, nil
	}
	zeroInt := 0
	versionSummaryMap := make(map[string]*view.VersionOperationType, 0)
	if includeSummary {
		operationsCountEnts, err := v.operationRepo.GetOperationsTypeCount(ctx, versionEnt.PackageId, versionEnt.Version, versionEnt.Revision, showOnlyDeleted)
		if err != nil {
			return nil, err
		}
		for _, opCount := range operationsCountEnts {
			apiType, _ := view.ParseApiType(opCount.ApiType)
			if apiType == "" {
				continue
			}
			operationCount := opCount.OperationsCount
			deprecatedCount := opCount.DeprecatedCount
			noBwcOperationsCount := opCount.NoBwcOperationsCount
			internalAudienceOperationsCount := opCount.InternalAudienceOperationsCount
			unknownAudienceOperationsCount := opCount.UnknownAudienceOperationsCount
			if versionApiTypeSummary, exists := versionSummaryMap[opCount.ApiType]; exists {
				versionApiTypeSummary.OperationsCount = &operationCount
				versionApiTypeSummary.DeprecatedCount = &deprecatedCount
				versionApiTypeSummary.NoBwcOperationsCount = &noBwcOperationsCount
				versionApiTypeSummary.InternalAudienceOperationsCount = &internalAudienceOperationsCount
				versionApiTypeSummary.UnknownAudienceOperationsCount = &unknownAudienceOperationsCount

			} else {
				versionSummaryMap[opCount.ApiType] = &view.VersionOperationType{
					ApiType:                         opCount.ApiType,
					OperationsCount:                 &operationCount,
					DeprecatedCount:                 &deprecatedCount,
					NoBwcOperationsCount:            &noBwcOperationsCount,
					InternalAudienceOperationsCount: &internalAudienceOperationsCount,
					UnknownAudienceOperationsCount:  &unknownAudienceOperationsCount,
				}
			}
		}
		if versionEnt.PreviousVersion != "" {
			previousPackageId := versionEnt.PreviousVersionPackageId
			if previousPackageId == "" {
				previousPackageId = versionEnt.PackageId
			}

			var previousVersionEnt *entity.PublishedVersionEntity
			if showOnlyDeleted {
				previousVersionEnt, err = v.publishedRepo.GetVersionIncludingDeleted(ctx, previousPackageId, versionEnt.PreviousVersion)
			} else {
				previousVersionEnt, err = v.publishedRepo.GetVersion(ctx, previousPackageId, versionEnt.PreviousVersion)
			}

			if err != nil {
				return nil, err
			}
			if previousVersionEnt != nil {
				comparisonId := view.MakeVersionComparisonId(
					versionEnt.PackageId, versionEnt.Version, versionEnt.Revision,
					previousVersionEnt.PackageId, previousVersionEnt.Version, previousVersionEnt.Revision)
				versionComparison, err := v.publishedRepo.GetVersionComparison(ctx, comparisonId)
				if err != nil {
					return nil, err
				}
				if versionComparison != nil {
					for _, ot := range versionComparison.OperationTypes {
						apiType, _ := view.ParseApiType(ot.ApiType)
						if apiType == "" {
							continue
						}
						changeSummary := ot.ChangesSummary
						numberOfImpactedOperations := ot.NumberOfImpactedOperations
						if versionApiTypeSummary, exists := versionSummaryMap[ot.ApiType]; exists {
							versionApiTypeSummary.ChangesSummary = &changeSummary
							versionApiTypeSummary.NumberOfImpactedOperations = &numberOfImpactedOperations
							versionApiTypeSummary.ApiAudienceTransitions = ot.ApiAudienceTransitions

						} else {
							versionSummaryMap[ot.ApiType] = &view.VersionOperationType{
								ApiType:                    ot.ApiType,
								ChangesSummary:             &changeSummary,
								NumberOfImpactedOperations: &numberOfImpactedOperations,
								ApiAudienceTransitions:     ot.ApiAudienceTransitions,
								//in this case version doesn't have any operations of ot.ApiType type, but there are some changes
								//but we still need to fill count fields with zero value because its a pointer
								OperationsCount:                 &zeroInt,
								DeprecatedCount:                 &zeroInt,
								NoBwcOperationsCount:            &zeroInt,
								InternalAudienceOperationsCount: &zeroInt,
								UnknownAudienceOperationsCount:  &zeroInt,
							}
						}
					}
					if len(versionComparison.Refs) > 0 {
						refsComparisons, err := v.publishedRepo.GetVersionRefsComparisons(ctx, comparisonId)
						if err != nil {
							return nil, err
						}
						for _, comparison := range refsComparisons {
							for _, ot := range comparison.OperationTypes {
								apiType, _ := view.ParseApiType(ot.ApiType)
								if apiType == "" {
									continue
								}
								changeSummary := ot.ChangesSummary
								numberOfImpactedOperations := ot.NumberOfImpactedOperations
								if versionApiTypeSummary, exists := versionSummaryMap[ot.ApiType]; exists {
									if versionApiTypeSummary.ChangesSummary != nil {
										versionApiTypeSummary.ChangesSummary.Breaking += changeSummary.Breaking
										versionApiTypeSummary.ChangesSummary.SemiBreaking += changeSummary.SemiBreaking
										versionApiTypeSummary.ChangesSummary.Deprecated += changeSummary.Deprecated
										versionApiTypeSummary.ChangesSummary.NonBreaking += changeSummary.NonBreaking
										versionApiTypeSummary.ChangesSummary.Annotation += changeSummary.Annotation
										versionApiTypeSummary.ChangesSummary.Unclassified += changeSummary.Unclassified
									} else {
										versionApiTypeSummary.ChangesSummary = &changeSummary
									}
									if versionApiTypeSummary.NumberOfImpactedOperations != nil {
										versionApiTypeSummary.NumberOfImpactedOperations.Breaking += numberOfImpactedOperations.Breaking
										versionApiTypeSummary.NumberOfImpactedOperations.SemiBreaking += numberOfImpactedOperations.SemiBreaking
										versionApiTypeSummary.NumberOfImpactedOperations.Deprecated += numberOfImpactedOperations.Deprecated
										versionApiTypeSummary.NumberOfImpactedOperations.NonBreaking += numberOfImpactedOperations.NonBreaking
										versionApiTypeSummary.NumberOfImpactedOperations.Annotation += numberOfImpactedOperations.Annotation
										versionApiTypeSummary.NumberOfImpactedOperations.Unclassified += numberOfImpactedOperations.Unclassified
									} else {
										versionApiTypeSummary.NumberOfImpactedOperations = &numberOfImpactedOperations
									}
									if len(ot.ApiAudienceTransitions) > 0 {
										if len(versionApiTypeSummary.ApiAudienceTransitions) > 0 {
											//merge ApiAudienceTransitions for all referenced packages by unique Current and Previous audience fields
											transitions := make([]view.ApiAudienceTransition, 0)
											for _, audienceTransition := range versionApiTypeSummary.ApiAudienceTransitions {
												audienceTransition := audienceTransition
												for _, otAudienceTransition := range ot.ApiAudienceTransitions {
													if audienceTransition.CurrentAudience == otAudienceTransition.CurrentAudience &&
														audienceTransition.PreviousAudience == otAudienceTransition.PreviousAudience {
														audienceTransition.OperationsCount += otAudienceTransition.OperationsCount
														break
													}
												}
												transitions = append(transitions, audienceTransition)
											}
											for _, otAudienceTransition := range ot.ApiAudienceTransitions {
												otAudienceTransition := otAudienceTransition
												exists := false
												for _, audienceTransition := range transitions {
													if audienceTransition.CurrentAudience == otAudienceTransition.CurrentAudience &&
														audienceTransition.PreviousAudience == otAudienceTransition.PreviousAudience {
														exists = true
														break
													}
												}
												if !exists {
													transitions = append(transitions, otAudienceTransition)
												}
											}
											versionApiTypeSummary.ApiAudienceTransitions = transitions
										} else {
											versionApiTypeSummary.ApiAudienceTransitions = ot.ApiAudienceTransitions
										}

									}
								} else {
									versionSummaryMap[ot.ApiType] = &view.VersionOperationType{
										ApiType:                    ot.ApiType,
										ChangesSummary:             &changeSummary,
										NumberOfImpactedOperations: &numberOfImpactedOperations,
										ApiAudienceTransitions:     ot.ApiAudienceTransitions,
										//in this case version doesn't have any operations of ot.ApiType type, but there are some changes
										//but we still need to fill count fields with zero value because its a pointer
										OperationsCount:                 &zeroInt,
										DeprecatedCount:                 &zeroInt,
										NoBwcOperationsCount:            &zeroInt,
										InternalAudienceOperationsCount: &zeroInt,
										UnknownAudienceOperationsCount:  &zeroInt,
									}
								}
							}
						}
					}

				}
			}
		}
	}
	if includeOperations {
		operationTypes, err := v.operationRepo.GetOperationsTypes(ctx, versionEnt.PackageId, versionEnt.Version, versionEnt.Revision)
		if err != nil {
			return nil, err
		}
		for _, ot := range operationTypes {
			apiType, _ := view.ParseApiType(ot.ApiType)
			if apiType == "" {
				continue
			}
			if _, exists := versionSummaryMap[ot.ApiType]; exists {
				continue
			} else {
				versionSummaryMap[ot.ApiType] = &view.VersionOperationType{
					ApiType: ot.ApiType,
				}
			}
		}
	}
	versionOperationTypes := make([]view.VersionOperationType, 0)
	for _, v := range versionSummaryMap {
		newOpType := view.VersionOperationType{
			ApiType:                         v.ApiType,
			ChangesSummary:                  v.ChangesSummary,
			OperationsCount:                 v.OperationsCount,
			DeprecatedCount:                 v.DeprecatedCount,
			NoBwcOperationsCount:            v.NoBwcOperationsCount,
			InternalAudienceOperationsCount: v.InternalAudienceOperationsCount,
			UnknownAudienceOperationsCount:  v.UnknownAudienceOperationsCount,
			HasErrors:                       apiTypeHasErrors[v.ApiType],
		}
		if !showOnlyDeleted {
			newOpType.ApiAudienceTransitions = v.ApiAudienceTransitions
			newOpType.NumberOfImpactedOperations = v.NumberOfImpactedOperations
		}
		versionOperationTypes = append(versionOperationTypes, newOpType)
	}
	erroredApiTypesWithoutOperations := make([]string, 0, len(apiTypeHasErrors))
	for apiType := range apiTypeHasErrors {
		if _, exists := versionSummaryMap[apiType]; exists {
			continue
		}
		erroredApiTypesWithoutOperations = append(erroredApiTypesWithoutOperations, apiType)
	}
	//map iteration order is not stable, so the entries are sorted to keep the response reproducible
	sort.Strings(erroredApiTypesWithoutOperations)
	for _, apiType := range erroredApiTypesWithoutOperations {
		//in this case every document of the API type failed to process, so the version exposes no operations
		//of that type, but the API type is still listed so that the failure is visible
		newOpType := view.VersionOperationType{
			ApiType:   apiType,
			HasErrors: true,
		}
		if includeSummary {
			//the count fields are pointers, so they need an explicit zero to be reported like the counts of
			//the API types that do have operations
			newOpType.OperationsCount = &zeroInt
			newOpType.DeprecatedCount = &zeroInt
			newOpType.NoBwcOperationsCount = &zeroInt
			newOpType.InternalAudienceOperationsCount = &zeroInt
			newOpType.UnknownAudienceOperationsCount = &zeroInt
		}
		versionOperationTypes = append(versionOperationTypes, newOpType)
	}
	return versionOperationTypes, nil
}

func (v versionServiceImpl) getVersionOperationGroups(ctx context.Context, versionEnt *entity.PackageVersionRevisionEntity) ([]view.VersionOperationGroup, error) {
	operationGroupEntities, err := v.operationRepo.GetVersionOperationGroups(ctx, versionEnt.PackageId, versionEnt.Version, versionEnt.Revision)
	if err != nil {
		return nil, err
	}
	versionOperationGroups := make([]view.VersionOperationGroup, 0)
	for _, operationGroupEnt := range operationGroupEntities {
		versionOperationGroups = append(versionOperationGroups, entity.MakeVersionOperationGroupView(operationGroupEnt))
	}
	return versionOperationGroups, nil
}

func (v versionServiceImpl) getVersionChangeSummary(ctx context.Context, packageId string, versionName string, revision int) (*view.ChangeSummary, error) {
	versionEnt, err := v.publishedRepo.GetVersionByRevision(ctx, packageId, versionName, revision)
	if err != nil {
		return nil, err
	}
	if versionEnt == nil {
		return nil, nil
	}
	previousPackageId := versionEnt.PreviousVersionPackageId
	if previousPackageId == "" {
		previousPackageId = versionEnt.PackageId
	}
	if versionEnt.PreviousVersion == "" {
		return nil, nil
	}
	previousVersionEnt, err := v.publishedRepo.GetVersion(ctx, previousPackageId, versionEnt.PreviousVersion)
	if err != nil {
		return nil, err
	}
	if previousVersionEnt == nil {
		return nil, nil
	}
	comparisonId := view.MakeVersionComparisonId(
		versionEnt.PackageId, versionEnt.Version, versionEnt.Revision,
		previousVersionEnt.PackageId, previousVersionEnt.Version, previousVersionEnt.Revision,
	)
	versionComparison, err := v.publishedRepo.GetVersionComparison(ctx, comparisonId)
	if err != nil {
		return nil, err
	}
	if versionComparison == nil {
		return nil, nil
	}
	changeSummary := &view.ChangeSummary{}
	versionOperationTypes := make([]view.OperationType, 0)
	versionContractTypes := make([]view.ContractType, 0)

	if len(versionComparison.Refs) > 0 {
		versionComparisons, err := v.publishedRepo.GetVersionRefsComparisons(ctx, comparisonId)
		if err != nil {
			return nil, err
		}
		for _, comparison := range versionComparisons {
			versionOperationTypes = append(versionOperationTypes, comparison.OperationTypes...)
			versionContractTypes = append(versionContractTypes, comparison.ContractTypes...)
		}
	} else {
		versionOperationTypes = append(versionOperationTypes, versionComparison.OperationTypes...)
		versionContractTypes = append(versionContractTypes, versionComparison.ContractTypes...)
	}

	for _, opType := range versionOperationTypes {
		changeSummary.Add(opType.ChangesSummary)
	}
	for _, contractType := range versionContractTypes {
		changeSummary.Add(contractType.ChangesSummary)
	}
	return changeSummary, nil
}

func (p versionServiceImpl) GetVersionValidationChanges_deprecated(ctx context.Context, packageId string, versionName string) (*view.VersionValidationChanges_deprecated, error) {
	version, err := p.publishedRepo.GetVersion(ctx, packageId, versionName)
	if err != nil {
		return nil, err
	}
	if version == nil {
		return nil, &exception.CustomError{
			Status:  http.StatusNotFound,
			Code:    exception.PublishedPackageVersionNotFound,
			Message: exception.PublishedPackageVersionNotFoundMsg,
			Params:  map[string]interface{}{"version": versionName, "packageId": packageId},
		}
	}
	versionChanges, err := p.publishedRepo.GetVersionValidationChanges_deprecated(ctx, packageId, version.Version, version.Revision)
	if err != nil {
		return nil, err
	}
	changelog := make([]view.VersionChangelogData_deprecated, 0)
	bwc := make([]view.VersionBwcData_deprecated, 0)
	if versionChanges != nil {
		if versionChanges.Changelog != nil && len(versionChanges.Changelog.Data) != 0 {
			changelog = versionChanges.Changelog.Data
		}
		if versionChanges.Bwc != nil && len(versionChanges.Bwc.Data) != 0 {
			bwc = versionChanges.Bwc.Data
		}
	}
	return &view.VersionValidationChanges_deprecated{
		PreviousVersion:          version.PreviousVersion,
		PreviousVersionPackageId: version.PreviousVersionPackageId,
		Changes:                  changelog,
		Bwc:                      bwc,
	}, nil
}

func (p versionServiceImpl) GetVersionValidationProblems_deprecated(ctx context.Context, packageId string, versionName string) (*view.VersionValidationProblems_deprecated, error) {
	version, err := p.publishedRepo.GetVersion(ctx, packageId, versionName)
	if err != nil {
		return nil, err
	}
	if version == nil {
		return nil, &exception.CustomError{
			Status:  http.StatusNotFound,
			Code:    exception.PublishedPackageVersionNotFound,
			Message: exception.PublishedPackageVersionNotFoundMsg,
			Params:  map[string]interface{}{"version": versionName, "packageId": packageId},
		}
	}
	versionProblems, err := p.publishedRepo.GetVersionValidationProblems_deprecated(ctx, packageId, version.Version, version.Revision)
	if err != nil {
		return nil, err
	}
	spectral := make([]view.VersionSpectralData_deprecated, 0)
	if versionProblems != nil {
		if len(versionProblems.Spectral.Data) != 0 {
			spectral = versionProblems.Spectral.Data
		}
	}
	return &view.VersionValidationProblems_deprecated{
		Spectral: spectral,
	}, nil
}

func (v versionServiceImpl) GetDefaultVersion(ctx context.Context, packageId string) (string, error) {
	defaultVersion, err := v.publishedRepo.GetDefaultVersion(ctx, packageId, string(view.Release))
	if err != nil {
		return "", err
	}
	if defaultVersion == nil {
		defaultVersion, err = v.publishedRepo.GetDefaultVersion(ctx, packageId, string(view.Draft))
		if err != nil {
			return "", err
		}
	}
	if defaultVersion == nil {
		return "", nil
	}
	return defaultVersion.Version, nil
}

func (v versionServiceImpl) GetLatestRevision(ctx context.Context, packageId string, versionName string) (int, error) {
	version, err := v.publishedRepo.GetVersion(ctx, packageId, versionName)
	if err != nil {
		return 0, err
	}
	if version == nil {
		return 0, &exception.CustomError{
			Status:  http.StatusNotFound,
			Code:    exception.PublishedPackageVersionNotFound,
			Message: exception.PublishedPackageVersionNotFoundMsg,
			Params:  map[string]interface{}{"version": versionName, "packageId": packageId},
		}
	}
	return version.Revision, nil
}

func (v versionServiceImpl) GetVersionDetails(ctx context.Context, packageId string, versionName string) (*view.VersionDetails, error) {
	versionEnt, err := v.publishedRepo.GetVersion(ctx, packageId, versionName)
	if err != nil {
		return nil, err
	}
	if versionEnt == nil {
		return nil, &exception.CustomError{
			Status:  http.StatusNotFound,
			Code:    exception.PublishedVersionNotFound,
			Message: exception.PublishedVersionNotFoundMsg,
			Params:  map[string]interface{}{"version": versionName},
		}
	}
	changeSummary, err := v.getVersionChangeSummary(ctx, packageId, versionEnt.Version, versionEnt.Revision)
	if err != nil {
		return nil, err
	}

	latestRevision, err := v.GetLatestRevision(ctx, packageId, versionName)
	if err != nil {
		return nil, err
	}

	versionDetails := view.VersionDetails{
		Version: view.MakeVersionRefKey(versionEnt.Version, latestRevision),
		Summary: changeSummary,
	}
	return &versionDetails, nil
}

func ReleaseVersionMatchesPattern(versionName string, pattern string) error {
	versionNameRegexp := regexp.MustCompile(pattern)
	if !versionNameRegexp.MatchString(versionName) {
		return &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.ReleaseVersionDoesntMatchPattern,
			Message: exception.ReleaseVersionDoesntMatchPatternMsg,
			Params:  map[string]interface{}{"version": versionName, "pattern": pattern},
		}
	}
	return nil
}

func (v versionServiceImpl) SearchForPackages(ctx context.Context, searchReq view.SearchQueryReq_deprecated) (*view.SearchResult, error) {
	searchQuery, err := entity.MakePackageSearchQueryEntity(&searchReq)
	if err != nil {
		return nil, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.InvalidSearchParameters,
			Message: exception.InvalidSearchParametersMsg,
			Params:  map[string]interface{}{"error": err.Error()},
		}
	}
	//todo maybe move to envs
	searchQuery.PackageSearchWeight = entity.PackageSearchWeight{
		PackageNameWeight:        5,
		PackageDescriptionWeight: 1,
		PackageIdWeight:          1,
		PackageServiceNameWeight: 3,
		VersionWeight:            5,
		VersionLabelWeight:       3,
		DefaultVersionWeight:     5,
		OpenCountWeight:          0.2,
	}
	searchQuery.VersionStatusSearchWeight = entity.VersionStatusSearchWeight{
		VersionReleaseStatus:       string(view.Release),
		VersionReleaseStatusWeight: 4,
		VersionDraftStatus:         string(view.Draft),
		VersionDraftStatusWeight:   0.6,
	}
	versionEntities, err := v.publishedRepo.SearchForVersions(ctx, searchQuery)
	if err != nil {
		return nil, err
	}
	packages := make([]view.PackageSearchResult, 0)
	for _, ent := range versionEntities {
		packages = append(packages, *entity.MakePackageSearchResultView(ent))
	}

	return &view.SearchResult{Packages: &packages}, nil
}

func (v versionServiceImpl) SearchForDocuments(ctx context.Context, searchReq view.SearchQueryReq_deprecated) (*view.SearchResult, error) {
	unknownTypes := make(map[string]bool, 0)
	unknownTypes[string(view.Unknown)] = true

	unknownTypesList := make([]string, 0)
	for unknownType := range unknownTypes {
		unknownTypesList = append(unknownTypesList, unknownType)
	}

	searchQuery, err := entity.MakeDocumentSearchQueryEntity(&searchReq, unknownTypesList)
	if err != nil {
		return nil, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.InvalidSearchParameters,
			Message: exception.InvalidSearchParametersMsg,
			Params:  map[string]interface{}{"error": err.Error()},
		}
	}
	//todo maybe move to envs
	searchQuery.DocumentSearchWeight = entity.DocumentSearchWeight{
		TitleWeight:     5,
		LabelsWeight:    3,
		ContentWeight:   1,
		OpenCountWeight: 0.2,
	}
	searchQuery.VersionStatusSearchWeight = entity.VersionStatusSearchWeight{
		VersionReleaseStatus:       string(view.Release),
		VersionReleaseStatusWeight: 4,
		VersionDraftStatus:         string(view.Draft),
		VersionDraftStatusWeight:   0.6,
	}
	documentEntities, err := v.publishedRepo.SearchForDocuments(ctx, searchQuery)
	if err != nil {
		return nil, err
	}
	documents := make([]view.DocumentSearchResult, 0)
	maxContentLength := 70 //maybe move to envs or input params?
	for _, ent := range documentEntities {
		var contentSlice string
		if unknownTypes[ent.Type] {
			contentSlice = "Unsupported content"
		} else {
			contentSlice = stripContentByFilter(searchReq.SearchString, ent.Metadata.GetDescription(), maxContentLength)
		}
		documents = append(documents, *entity.MakeDocumentSearchResultView(ent, contentSlice))
	}

	return &view.SearchResult{Documents: &documents}, nil
}

func stripContentByFilter(filter string, content string, maxLen int) string {
	contentLength := len(content)
	filterLength := len(filter)
	if maxLen < filterLength {
		maxLen = filterLength
	}
	if maxLen >= contentLength {
		return content
	}
	index := strings.Index(strings.ToLower(content), strings.ToLower(filter))
	if index == -1 {
		return content[:maxLen]
	}
	contentOffset := (maxLen - filterLength) / 2
	startPos := index - contentOffset
	endPos := index + filterLength + contentOffset
	if startPos > 0 &&
		endPos < contentLength {
		return content[startPos:endPos]
	}
	if startPos == 0 || endPos == contentLength {
		return content[startPos:endPos]
	}
	if startPos < 0 {
		endPos = endPos + (0 - startPos)
		startPos = 0
		return content[startPos:endPos]
	}
	if endPos > contentLength {
		startPos = startPos - (endPos - contentLength)
		endPos = contentLength
		return content[startPos:endPos]
	}
	return content[startPos:endPos]
}

func ValidateVersionName(versionName string) error {
	if strings.Contains(versionName, "@") {
		return &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.VersionNameNotAllowed,
			Message: exception.VersionNameNotAllowedMsg,
			Params:  map[string]interface{}{"version": versionName, "character": "@"},
		}
	}
	return nil
}

func (v versionServiceImpl) GetVersionStatus(ctx context.Context, packageId string, version string) (string, error) {
	versionEnt, err := v.publishedRepo.GetVersion(ctx, packageId, version)
	if err != nil {
		return "", err
	}
	if versionEnt == nil {
		return "", &exception.CustomError{
			Status:  http.StatusNotFound,
			Code:    exception.PublishedPackageVersionNotFound,
			Message: exception.PublishedPackageVersionNotFoundMsg,
			Params:  map[string]interface{}{"version": version, "packageId": packageId},
		}
	}

	return versionEnt.Status, nil
}

func (v versionServiceImpl) GetVersionChanges(ctx context.Context, packageId, version, apiType string, severities []string, versionChangesReq view.VersionChangesReq) (*view.VersionChangesView, error) {
	versionEnt, err := v.publishedRepo.GetVersion(ctx, packageId, version)
	if err != nil {
		return nil, err
	}
	if versionEnt == nil {
		return nil, &exception.CustomError{
			Status:  http.StatusNotFound,
			Code:    exception.PublishedPackageVersionNotFound,
			Message: exception.PublishedPackageVersionNotFoundMsg,
			Params:  map[string]interface{}{"version": version, "packageId": packageId},
		}
	}

	if versionChangesReq.PreviousVersion == "" || versionChangesReq.PreviousVersionPackageId == "" {
		if versionEnt.PreviousVersion == "" {
			return nil, &exception.CustomError{
				Status:  http.StatusNotFound,
				Code:    exception.NoPreviousVersion,
				Message: exception.NoPreviousVersionMsg,
				Params:  map[string]interface{}{"version": version},
			}
		}
		versionChangesReq.PreviousVersion = versionEnt.PreviousVersion
		if versionEnt.PreviousVersionPackageId != "" {
			versionChangesReq.PreviousVersionPackageId = versionEnt.PreviousVersionPackageId
		} else {
			versionChangesReq.PreviousVersionPackageId = packageId
		}
	}
	previousVersionEnt, err := v.publishedRepo.GetVersion(ctx, versionChangesReq.PreviousVersionPackageId, versionChangesReq.PreviousVersion)
	if err != nil {
		return nil, err
	}
	if previousVersionEnt == nil {
		return nil, &exception.CustomError{
			Status:  http.StatusNotFound,
			Code:    exception.PublishedPackageVersionNotFound,
			Message: exception.PublishedPackageVersionNotFoundMsg,
			Params:  map[string]interface{}{"version": versionChangesReq.PreviousVersion, "packageId": versionChangesReq.PreviousVersionPackageId},
		}
	}

	comparisonId := view.MakeVersionComparisonId(
		versionEnt.PackageId, versionEnt.Version, versionEnt.Revision,
		previousVersionEnt.PackageId, previousVersionEnt.Version, previousVersionEnt.Revision,
	)

	versionComparison, err := v.publishedRepo.GetVersionComparison(ctx, comparisonId)
	if err != nil {
		return nil, err
	}
	if versionComparison == nil || versionComparison.NoContent {
		return nil, &exception.CustomError{
			Status:  http.StatusNotFound,
			Code:    exception.ComparisonNotFound,
			Message: exception.ComparisonNotFoundMsg,
			Params: map[string]interface{}{
				"comparisonId":      comparisonId,
				"packageId":         versionEnt.PackageId,
				"version":           versionEnt.Version,
				"revision":          versionEnt.Revision,
				"previousPackageId": previousVersionEnt.PackageId,
				"previousVersion":   previousVersionEnt.Version,
				"previousRevision":  previousVersionEnt.Revision,
			},
		}
	}
	searchQuery := entity.ChangelogSearchQueryEntity{
		ComparisonId:     comparisonId,
		ApiType:          apiType,
		ApiKind:          versionChangesReq.ApiKind,
		ApiAudience:      versionChangesReq.ApiAudience,
		TextFilter:       versionChangesReq.TextFilter,
		Tags:             versionChangesReq.Tags,
		EmptyTag:         versionChangesReq.EmptyTag,
		RefPackageId:     versionChangesReq.RefPackageId,
		EmptyGroup:       versionChangesReq.EmptyGroup,
		GroupPackageId:   versionEnt.PackageId,
		GroupVersion:     versionEnt.Version,
		GroupRevision:    versionEnt.Revision,
		Severities:       severities,
		AsyncapiChannel:  versionChangesReq.AsyncapiChannel,
		AsyncapiProtocol: versionChangesReq.AsyncapiProtocol,
	}
	if versionChangesReq.Group != "" {
		group, err := v.operationGroupService.FindOperationGroup(ctx, versionEnt, apiType, versionChangesReq.GroupType, versionChangesReq.Group)
		if err != nil {
			return nil, err
		}
		if group == nil {
			return &view.VersionChangesView{
				PreviousVersion:          previousVersionEnt.Version,
				PreviousVersionPackageId: previousVersionEnt.PackageId,
				Operations:               []interface{}{},
			}, nil
		}
		err = checkOperationGroupCalculated(group)
		if err != nil {
			return nil, err
		}
		searchQuery.GroupId = group.GroupId
	}
	operationComparisons := make([]interface{}, 0)
	changelogOperationEnts, err := v.operationRepo.GetChangelog(ctx, searchQuery)
	if err != nil {
		return nil, err
	}

	packageVersions := make(map[string][]string)
	for _, changelogOperationEnt := range changelogOperationEnts {
		operationComparisons = append(operationComparisons, entity.MakeOperationComparisonChangesView(changelogOperationEnt))
		if packageRefKey := view.MakePackageRefKey(changelogOperationEnt.PackageId, changelogOperationEnt.Version, changelogOperationEnt.Revision); packageRefKey != "" {
			packageVersions[changelogOperationEnt.PackageId] = append(packageVersions[changelogOperationEnt.PackageId], view.MakeVersionRefKey(changelogOperationEnt.Version, changelogOperationEnt.Revision))
		}
		if previousPackageRefKey := view.MakePackageRefKey(changelogOperationEnt.PreviousPackageId, changelogOperationEnt.PreviousVersion, changelogOperationEnt.PreviousRevision); previousPackageRefKey != "" {
			packageVersions[changelogOperationEnt.PreviousPackageId] = append(packageVersions[changelogOperationEnt.PreviousPackageId], view.MakeVersionRefKey(changelogOperationEnt.PreviousVersion, changelogOperationEnt.PreviousRevision))
		}
	}
	packagesRefs, err := v.packageVersionEnrichmentService.GetPackageVersionRefsMap(ctx, packageVersions)
	if err != nil {
		return nil, err
	}
	versionChanges := &view.VersionChangesView{
		PreviousVersion:          previousVersionEnt.Version,
		PreviousVersionPackageId: previousVersionEnt.PackageId,
		Operations:               operationComparisons,
		Packages:                 packagesRefs,
	}
	return versionChanges, nil
}

func (v versionServiceImpl) GetVersionRevisionsList(ctx context.Context, packageId, versionName string, filterReq view.PagingFilterReq) (*view.PackageVersionRevisions, error) {
	ent, err := v.publishedRepo.GetVersion(ctx, packageId, versionName)
	if err != nil {
		return nil, err
	}
	if ent == nil {
		return nil, &exception.CustomError{
			Status:  http.StatusNotFound,
			Code:    exception.PublishedVersionNotFound,
			Message: exception.PublishedVersionNotFoundMsg,
			Params:  map[string]interface{}{"version": versionName},
		}
	}
	searchQueryReq := entity.PackageVersionSearchQueryEntity{
		PackageId:  packageId,
		Version:    ent.Version,
		TextFilter: filterReq.TextFilter,
		Limit:      filterReq.Limit,
		Offset:     filterReq.Offset,
	}
	versionRevisionsEnts, err := v.publishedRepo.GetVersionRevisionsList(ctx, searchQueryReq)
	if err != nil {
		return nil, err
	}
	revisions := make([]view.PackageVersionRevision, 0, len(versionRevisionsEnts))
	revisionKeys := make([]entity.PublishedVersionKeyEntity, 0, len(versionRevisionsEnts))
	for _, ent := range versionRevisionsEnts {
		revisions = append(revisions, *entity.MakePackageVersionRevisionView(&ent))
		revisionKeys = append(revisionKeys, entity.PublishedVersionKeyEntity{
			PackageId: ent.PackageId,
			Version:   ent.Version,
			Revision:  ent.Revision,
		})
	}

	errorSummaries, err := v.publishedRepo.GetVersionsErrorSummary(ctx, revisionKeys, false)
	if err != nil {
		return nil, err
	}
	for i, key := range revisionKeys {
		errorSummary, exists := errorSummaries[key]
		if !exists {
			continue
		}
		revisions[i].HasErrors = errorSummary.VersionHasErrors()
		if versionRevisionsEnts[i].PreviousVersion != "" {
			changelogHasErrors := errorSummary.ChangelogHasAnyErrors()
			revisions[i].ChangelogHasErrors = &changelogHasErrors
		}
	}
	return &view.PackageVersionRevisions{Revisions: revisions}, nil
}

func (v versionServiceImpl) GetTransformedDocuments(ctx context.Context, packageId string, version string, apiType string, groupType view.OperationGroupType, groupName string, buildType string, format string) ([]byte, error) {
	err := view.ValidateFormatForBuildType(buildType, format)
	if err != nil {
		return nil, err
	}
	versionEnt, err := v.publishedRepo.GetVersion(ctx, packageId, version)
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
	group, err := v.operationGroupService.FindOperationGroup(ctx, versionEnt, apiType, groupType, groupName)
	if err != nil {
		return nil, err
	}
	if group == nil {
		return nil, nil
	}
	ent, err := v.exportRepository.GetTransformedDocuments(ctx, packageId, version, apiType, group.GroupId, view.BuildType(buildType), format)
	if err != nil {
		return nil, err
	}
	if ent == nil {
		return nil, nil
	}
	if format == string(view.HtmlDocumentFormat) {
		return v.portalService.GenerateInteractivePageForTransformedDocuments(ctx, packageId, versionEnt.Version, *ent)
	}
	return ent.Data, nil
}

func (v versionServiceImpl) DeleteVersionsRecursively(ctx context.Context, packageId string, deleteBefore time.Time) (string, error) {
	rootPackage, err := v.publishedRepo.GetPackage(ctx, packageId)
	if err != nil {
		return "", err
	}
	if rootPackage == nil {
		return "", &exception.CustomError{
			Status:  http.StatusNotFound,
			Code:    exception.PackageNotFound,
			Message: exception.PackageNotFoundMsg,
			Params:  map[string]interface{}{"packageId": packageId},
		}
	}

	jobId := uuid.New().String()
	ent := entity.VersionCleanupEntity{
		RunId:        jobId,
		InstanceId:   v.systemInfoService.GetInstanceId(),
		PackageId:    &packageId,
		DeleteBefore: deleteBefore,
		Status:       string(view.StatusRunning),
	}
	err = v.versionCleanupRepository.StoreVersionCleanupRun(ctx, ent)
	if err != nil {
		return jobId, err
	}

	utils.SafeAsync(func() {
		// Detach from the request context so this background cleanup survives the response, but keep a safety-net bound
		ctx, cancel := context.WithTimeout(secctx.Detach(ctx), draftCleanupTimeout)
		defer cancel()
		log.Infof("Starting old draft versions cleanup process %s for package %s", jobId, packageId)
		page, limit, deletedItems := 0, 100, 0
		for {
			getPackageListReq := view.PackageListReq{
				Kind:               []string{entity.KIND_PACKAGE, entity.KIND_DASHBOARD},
				Limit:              limit,
				OnlyFavorite:       false,
				OnlyShared:         false,
				Offset:             page * limit,
				ParentId:           packageId,
				ShowAllDescendants: true,
			}
			packages, err := v.publishedRepo.GetPackages(ctx, getPackageListReq, secctx.GetUserId(ctx))
			if err != nil {
				err = utils.WrapContextError(ctx, err)
				log.Errorf("failed to get child packages for versions cleanup %s: %s", jobId, err.Error())
				finishedAt := time.Now()
				err = v.finalizeVersionCleanupRun(ctx, jobId, string(view.StatusError), err.Error(), deletedItems, &finishedAt)
				if err != nil {
					log.Errorf("failed to set '%s' status for cleanup job id %s: %s", "error", jobId, err.Error())
					return
				}
				return
			}
			if len(packages) == 0 {
				if rootPackage.Kind == entity.KIND_PACKAGE || rootPackage.Kind == entity.KIND_DASHBOARD {
					// deleteReleaseRevisions is false, so only draft revisions are deleted - no need to track release_versions_deleted metric
					deleted, _, err := v.publishedRepo.DeletePackageRevisionsBeforeDate(ctx, rootPackage.Id, deleteBefore, true, false, "cleanup_job_"+jobId)
					if err != nil {
						err = utils.WrapContextError(ctx, err)
						log.Errorf("failed to delete versions of package %s during versions cleanup %s: %s", rootPackage.Id, jobId, err.Error())
						finishedAt := time.Now()
						err = v.finalizeVersionCleanupRun(ctx, jobId, string(view.StatusError), err.Error(), deletedItems, &finishedAt)
						if err != nil {
							log.Errorf("failed to set '%s' status for cleanup job id %s: %s", "error", jobId, err.Error())
							return
						}
						return
					}
					deletedItems += deleted
				}
				finishedAt := time.Now()
				err = v.finalizeVersionCleanupRun(ctx, jobId, string(view.StatusComplete), "", deletedItems, &finishedAt)
				if err != nil {
					log.Errorf("failed to set '%s' status for cleanup job id %s: %s", "complete", jobId, err.Error())
					return
				}
				log.Infof("version cleanup job %s has deleted %d versions", jobId, deletedItems)
				return
			}
			for _, pkg := range packages {
				// deleteReleaseRevisions is false, so only draft revisions are deleted - no need to track release_versions_deleted metric
				deleted, _, err := v.publishedRepo.DeletePackageRevisionsBeforeDate(ctx, pkg.Id, deleteBefore, true, false, "cleanup_job_"+jobId)
				if err != nil {
					err = utils.WrapContextError(ctx, err)
					log.Errorf("failed to delete versions of package %s during versions cleanup %s: %s", pkg.Id, jobId, err.Error())
					finishedAt := time.Now()
					err = v.finalizeVersionCleanupRun(ctx, jobId, string(view.StatusError), err.Error(), deletedItems, &finishedAt)
					if err != nil {
						log.Errorf("failed to set '%s' status for cleanup job id %s: %s", "error", jobId, err.Error())
						return
					}
					return
				}
				deletedItems += deleted
			}
			page++
		}
	})
	return jobId, nil
}

func (v versionServiceImpl) CopyVersion(ctx context.Context, packageId string, version string, req view.CopyVersionReq) (string, error) {
	versionEnt, err := v.publishedRepo.GetVersion(ctx, packageId, version)
	if err != nil {
		return "", err
	}
	if versionEnt == nil {
		return "", &exception.CustomError{
			Status:  http.StatusNotFound,
			Code:    exception.PublishedVersionNotFound,
			Message: exception.PublishedVersionNotFoundMsg,
			Params:  map[string]interface{}{"version": version},
		}
	}
	targetPackage, err := v.publishedRepo.GetPackage(ctx, req.TargetPackageId)
	if err != nil {
		return "", err
	}
	if targetPackage == nil {
		return "", &exception.CustomError{
			Status:  http.StatusNotFound,
			Code:    exception.PackageNotFound,
			Message: exception.PackageNotFoundMsg,
			Params:  map[string]interface{}{"packageId": req.TargetPackageId},
		}
	}
	currentPackage, err := v.publishedRepo.GetPackage(ctx, packageId)
	if err != nil {
		return "", err
	}
	if currentPackage == nil {
		return "", &exception.CustomError{
			Status:  http.StatusInternalServerError,
			Code:    exception.PackageNotFound,
			Message: exception.PackageNotFoundMsg,
			Params:  map[string]interface{}{"packageId": packageId},
		}
	}
	if targetPackage.Kind != currentPackage.Kind {
		return "", &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.PackageVersionCannotBeCopied,
			Message: exception.PackageVersionCannotBeCopiedMsg,
			Params: map[string]interface{}{
				"packageId":       packageId,
				"targetPackageId": req.TargetPackageId,
				"version":         version,
				"error":           fmt.Sprintf("target package kind doesn't match current package kind (target='%v', current='%v')", targetPackage.Kind, currentPackage.Kind),
			},
		}
	}
	if err := v.checkSourceVersionCanBeCopied(ctx, versionEnt, currentPackage.Kind, req.TargetStatus); err != nil {
		return "", err
	}
	buildConfig, err := v.publishedService.GetPublishedVersionBuildConfig(ctx, packageId, version)
	if err != nil {
		return "", err
	}
	var versionSources []byte
	if currentPackage.Kind == entity.KIND_PACKAGE {
		versionSources, err = v.publishedService.GetVersionSources(ctx, packageId, version)
		if err != nil {
			return "", err
		}
	}
	targetBuildConfig := view.BuildConfig{
		PackageId:                req.TargetPackageId,
		Version:                  req.TargetVersion,
		PreviousVersion:          req.TargetPreviousVersion,
		PreviousVersionPackageId: req.TargetPreviousVersionPackageId,
		Status:                   req.TargetStatus,
		Refs:                     buildConfig.Refs,
		Files:                    buildConfig.Files,
		Metadata:                 buildConfig.Metadata,
		BuildType:                view.PublishType,
		CreatedBy:                secctx.GetUserId(ctx),
		ComparisonRevision:       buildConfig.ComparisonRevision,
		ComparisonPrevRevision:   buildConfig.ComparisonPrevRevision,
		UnresolvedRefs:           buildConfig.UnresolvedRefs,
		ResolveRefs:              buildConfig.ResolveRefs,
		ResolveConflicts:         buildConfig.ResolveConflicts,
		ServiceName:              buildConfig.ServiceName,
		ApiType:                  buildConfig.ApiType,
		GroupName:                buildConfig.GroupName,
		GroupType:                buildConfig.GroupType,
	}
	if targetBuildConfig.PreviousVersionPackageId == targetBuildConfig.PackageId {
		targetBuildConfig.PreviousVersionPackageId = ""
	}
	targetBuildConfig.Metadata.VersionLabels = req.TargetVersionLabels

	buildTask, err := v.buildService.PublishVersion(ctx, targetBuildConfig, versionSources, false, "", nil, false, false)
	if err != nil {
		return "", err
	}
	return buildTask.PublishId, nil
}

func (v versionServiceImpl) checkSourceVersionCanBeCopied(ctx context.Context, versionEnt *entity.PublishedVersionEntity, packageKind string, targetStatus string) error {
	// A draft copy may carry errors and reference unsound versions; only a release copy must be sound.
	if targetStatus != string(view.Release) {
		return nil
	}
	if packageKind == entity.KIND_DASHBOARD {
		refs, err := v.publishedRepo.GetVersionRefsV3(ctx, versionEnt.PackageId, versionEnt.Version, versionEnt.Revision)
		if err != nil {
			return err
		}
		for _, ref := range refs {
			// An excluded reference is not part of the dashboard's content, so it cannot make the dashboard unsound.
			if ref.Excluded {
				continue
			}
			refHasErrors, err := VersionHasAnyErrors(ctx, v.publishedRepo, ref.RefPackageId, ref.RefVersion, ref.RefRevision)
			if err != nil {
				return err
			}
			if refHasErrors {
				log.Debugf("Blocked copying version %s of package %s with 'release' status by user %s: referenced version %s of package %s contains errors",
					versionEnt.Version, versionEnt.PackageId, secctx.GetUserId(ctx), ref.RefVersion, ref.RefPackageId)
				return &exception.CustomError{
					Status:  http.StatusBadRequest,
					Code:    exception.VersionHasErrors,
					Message: exception.ReferencedVersionHasErrorsMsg,
					Params:  map[string]interface{}{"packageId": ref.RefPackageId, "version": ref.RefVersion},
				}
			}
		}
	}
	errorSummary, err := v.publishedRepo.GetVersionErrorSummary(ctx, versionEnt.PackageId, versionEnt.Version, versionEnt.Revision, false)
	if err != nil {
		return err
	}
	if errorSummary == nil || !errorSummary.HasErrors {
		return nil
	}
	log.Debugf("Blocked copying version %s of package %s with 'release' status by user %s: the version contains errors",
		versionEnt.Version, versionEnt.PackageId, secctx.GetUserId(ctx))
	return &exception.CustomError{
		Status:  http.StatusBadRequest,
		Code:    exception.VersionHasErrors,
		Message: exception.VersionCopyWithErrorsMsg,
		Params:  map[string]interface{}{"packageId": versionEnt.PackageId, "version": versionEnt.Version},
	}
}

func (v versionServiceImpl) GetPublishedVersionsHistory(ctx context.Context, filter view.PublishedVersionHistoryFilter) ([]view.PublishedVersionHistoryView, error) {
	result := make([]view.PublishedVersionHistoryView, 0)
	historyEnts, err := v.publishedRepo.GetPublishedVersionsHistory(ctx, filter)
	if err != nil {
		return nil, err
	}
	for _, ent := range historyEnts {
		result = append(result, entity.MakePublishedVersionHistoryView(ent))
	}

	return result, nil
}

func (v versionServiceImpl) StartPublishFromCSV(ctx context.Context, req view.PublishFromCSVReq) (string, error) {
	if len(req.CSVData) == 0 {
		return "", &exception.CustomError{
			Status:  http.StatusInternalServerError,
			Code:    exception.EmptyCSVFile,
			Message: exception.EmptyCSVFileMsg,
		}
	}
	csvOriginal, err := parseCSV(req.CSVData)
	if err != nil {
		return "", &exception.CustomError{
			Status:  http.StatusInternalServerError,
			Code:    exception.InvalidCSVFile,
			Message: exception.InvalidCSVFileMsg,
			Params:  map[string]interface{}{"error": err.Error()},
		}
	}
	if len(csvOriginal) == 0 || len(csvOriginal[0]) == 0 {
		return "", &exception.CustomError{
			Status:  http.StatusInternalServerError,
			Code:    exception.EmptyCSVFile,
			Message: exception.EmptyCSVFileMsg,
		}
	}
	pkg, err := v.publishedRepo.GetPackage(ctx, req.PackageId)
	if err != nil {
		return "", err
	}
	if pkg == nil {
		return "", &exception.CustomError{
			Status:  http.StatusNotFound,
			Code:    exception.PackageNotFound,
			Message: exception.PackageNotFoundMsg,
			Params:  map[string]interface{}{"packageId": req.PackageId},
		}
	}
	if pkg.Kind != entity.KIND_DASHBOARD {
		return "", &exception.CustomError{
			Status:  http.StatusNotFound,
			Code:    exception.InvalidPackageKind,
			Message: exception.InvalidPackageKindMsg,
			Params:  map[string]interface{}{"kind": pkg.Kind, "allowedKind": entity.KIND_DASHBOARD},
		}
	}
	workspace, err := v.publishedRepo.GetPackage(ctx, req.ServicesWorkspaceId)
	if err != nil {
		return "", err
	}
	if workspace == nil {
		return "", &exception.CustomError{
			Status:  http.StatusNotFound,
			Code:    exception.PackageNotFound,
			Message: exception.PackageNotFoundMsg,
			Params:  map[string]interface{}{"packageId": req.ServicesWorkspaceId},
		}
	}
	if workspace.Kind != entity.KIND_WORKSPACE {
		return "", &exception.CustomError{
			Status:  http.StatusNotFound,
			Code:    exception.InvalidPackageKind,
			Message: exception.InvalidPackageKindMsg,
			Params:  map[string]interface{}{"kind": workspace.Kind, "allowedKind": entity.KIND_WORKSPACE},
		}
	}
	if req.PreviousVersion != "" {
		previousVersionPackageId := req.PreviousVersionPackageId
		if req.PreviousVersionPackageId == "" {
			previousVersionPackageId = req.PackageId
		}
		var previousVersionHasErrors bool
		if v.previousVersionStatusValidationEnabled {
			previousVersionStatus, hasErrors, previousVersionFound, err := v.publishedService.GetVersionStatus(ctx, previousVersionPackageId, req.PreviousVersion)
			if err != nil {
				return "", err
			}
			if !previousVersionFound {
				return "", &exception.CustomError{
					Status:  http.StatusNotFound,
					Code:    exception.PublishedPackageVersionNotFound,
					Message: exception.PublishedPackageVersionNotFoundMsg,
					Params:  map[string]interface{}{"packageId": previousVersionPackageId, "version": req.PreviousVersion},
				}
			}
			// A release version's previous version must be a release; a draft version may reference a draft previous version.
			if req.Status == string(view.Release) && previousVersionStatus == string(view.Draft) {
				return "", newReleaseVersionPreviousVersionNotReleaseError(ctx, req.PackageId, req.Version, previousVersionPackageId, req.PreviousVersion)
			}
			previousVersionHasErrors = hasErrors
		} else {
			prevVersion, err := v.publishedRepo.GetVersion(ctx, previousVersionPackageId, req.PreviousVersion)
			if err != nil {
				return "", err
			}
			if prevVersion == nil {
				return "", &exception.CustomError{
					Status:  http.StatusNotFound,
					Code:    exception.PublishedPackageVersionNotFound,
					Message: exception.PublishedPackageVersionNotFoundMsg,
					Params:  map[string]interface{}{"packageId": previousVersionPackageId, "version": req.PreviousVersion},
				}
			}
			if prevVersion.Status != string(view.Release) {
				// Legacy rule: any previous version must be a release, regardless of the published version status.
				return "", &exception.CustomError{
					Status:  http.StatusNotFound,
					Code:    exception.PreviousPackageVersionNotRelease,
					Message: exception.PreviousPackageVersionNotReleaseMsg,
					Params:  map[string]interface{}{"packageId": previousVersionPackageId, "version": req.PreviousVersion},
				}
			}
			previousVersionHasErrors, err = VersionHasAnyErrors(ctx, v.publishedRepo, prevVersion.PackageId, prevVersion.Version, prevVersion.Revision)
			if err != nil {
				return "", err
			}
		}
		if previousVersionHasErrors {
			return "", &exception.CustomError{
				Status:  http.StatusBadRequest,
				Code:    exception.VersionHasErrors,
				Message: exception.PreviousVersionHasErrorsMsg,
				Params: map[string]interface{}{
					"previousVersionPackageId": previousVersionPackageId,
					"previousVersion":          req.PreviousVersion,
				},
			}
		}
	}

	// Publishing this version as a draft must not leave a release version that references it as its previous version.
	if v.previousVersionStatusValidationEnabled && req.Status == string(view.Draft) {
		if err := v.publishedService.CheckNoReleaseDependentVersions(ctx, req.PackageId, req.Version); err != nil {
			return "", err
		}
	}

	publishEntity := &entity.CSVDashboardPublishEntity{
		PublishId: uuid.NewString(),
		Status:    string(view.StatusRunning),
		Message:   "",
		Report:    []byte{},
	}

	err = v.publishedRepo.StoreCSVDashboardPublishProcess(ctx, publishEntity)
	if err != nil {
		return "", err
	}

	log.Debugf("Starting CSV dashboard publish: publishId=%s, packageId=%s, apiType=%s", publishEntity.PublishId, req.PackageId, req.ApiType)
	// Detach from the request context so the async CSV publish survives the response, but keep a safety-net bound
	bgCtx, cancel := context.WithTimeout(secctx.Detach(ctx), csvPublishTimeout)
	utils.SafeAsync(func() {
		defer cancel()
		v.publishFromCSV(bgCtx, pkg.Name, req, csvOriginal, publishEntity)
	})
	return publishEntity.PublishId, nil
}

func (v versionServiceImpl) publishFromCSV(ctx context.Context, dashboardName string, req view.PublishFromCSVReq, csvOriginal [][]string, publishEntity *entity.CSVDashboardPublishEntity) {
	type ServiceInfo struct {
		PackageId    string
		Version      string
		Revision     int
		OperationIds []string
	}

	separator := ','
	customSeparator := getCSVSeparator(csvOriginal[0][0])
	if customSeparator != nil {
		separator = *customSeparator
	}

	report := make([][]string, len(csvOriginal))
	for i := range csvOriginal {
		report[i] = make([]string, len(csvOriginal[i]))
		copy(report[i], csvOriginal[i])
	}

	colNamesRow := 0
	//skip first row if its just a separator
	if customSeparator != nil {
		colNamesRow = 1
	}

	// TODO: check len(csvOriginal)

	colNames := csvOriginal[colNamesRow]

	serviceNameCol := -1
	serviceVersionCol := -1
	methodCol := -1
	pathCol := -1
	typeCol := -1
	extensionCols := make(map[string]int, 0)

	for i, name := range colNames {
		switch name {
		case "service":
			serviceNameCol = i
		case "version":
			serviceVersionCol = i
		case "method":
			methodCol = i
		case "path":
			pathCol = i
		case "type":
			typeCol = i
		default:
			extensionCols[name] = i
		}
	}

	isGraphql := req.ApiType == string(view.GraphqlApiType)

	if isGraphql {
		if serviceNameCol == -1 || serviceVersionCol == -1 || typeCol == -1 || methodCol == -1 {
			v.updateDashboardPublishProcess(ctx, publishEntity, string(view.StatusError), fmt.Sprintf("Some mandatory columns [%s, %s, %s, %s] are not present in table header", "service", "version", "type", "method"))
			return
		}
	} else {
		if serviceNameCol == -1 || serviceVersionCol == -1 || methodCol == -1 || pathCol == -1 {
			v.updateDashboardPublishProcess(ctx, publishEntity, string(view.StatusError), fmt.Sprintf("Some mandatory columns [%s, %s, %s, %s] are not present in table header", "service", "version", "method", "path"))
			return
		}
	}

	firstRow := colNamesRow + 1

	servicesMap := make(map[string]*ServiceInfo)
	allServices := make(map[string]struct{})
	includedServices := make(map[string]struct{})
	notIncludedServices := make(map[string]struct{})
	notIncludedVersions := make(map[string]struct{})
	notIncludedOperationsCount := 0

	pathParamsRegex := regexp.MustCompile(`\{.+?\}`)
	for i := firstRow; i < len(csvOriginal); i++ {
		row := csvOriginal[i]
		if len(row) < len(colNames) {
			report[i] = append(report[i], fmt.Sprintf("number of columns in row (%d) do not match table header(%d)", len(row), len(colNames)))
			continue
		}
		serviceName := row[serviceNameCol]
		if serviceName == "" {
			report[i] = append(report[i], "empty service name")
			continue
		}
		allServices[serviceName] = struct{}{}
		serviceVersion := row[serviceVersionCol]
		if serviceVersion == "" {
			report[i] = append(report[i], "empty service version")
			continue
		}
		method := row[methodCol]
		if method == "" {
			report[i] = append(report[i], "empty method")
			continue
		}

		// validate API-type-specific column
		operationType := ""
		path := ""
		if isGraphql {
			operationType = strings.ToLower(row[typeCol])
			if operationType == "" {
				report[i] = append(report[i], "empty type")
				continue
			}
			if !view.ValidGraphQLOperationType(operationType) {
				report[i] = append(report[i], fmt.Sprintf("invalid graphql operation type '%s', expected one of: query, mutation, subscription", operationType))
				continue
			}
		} else {
			path = row[pathCol]
			if path == "" {
				report[i] = append(report[i], "empty path")
				continue
			}
			path = pathParamsRegex.ReplaceAllString(path, "*")
		}

		serviceInfo := servicesMap[serviceName]
		if serviceInfo == nil {
			if _, exists := notIncludedServices[serviceName]; exists {
				report[i] = append(report[i], "service package doesn't exist")
				continue
			}
			servicePackageId, err := v.publishedRepo.GetServiceOwner(ctx, req.ServicesWorkspaceId, serviceName)
			if err != nil {
				report[i] = append(report[i], fmt.Sprintf("failed to look up service package: %v", err.Error()))
				continue
			}
			if servicePackageId == "" {
				report[i] = append(report[i], "service package doesn't exist")
				notIncludedServices[serviceName] = struct{}{}
				continue
			}
			svcInfo := ServiceInfo{
				PackageId: servicePackageId,
			}
			serviceInfo = &svcInfo
			servicesMap[serviceName] = serviceInfo
		}

		versionKey := fmt.Sprintf("%v%v%v", serviceInfo.PackageId, stringSeparator, serviceVersion)
		if serviceInfo.Version == "" {
			if _, exists := notIncludedVersions[versionKey]; exists {
				report[i] = append(report[i], "service version doesn't exist")
				continue
			}
			versionEnt, err := v.publishedRepo.GetVersion(ctx, serviceInfo.PackageId, serviceVersion)
			if err != nil {
				report[i] = append(report[i], fmt.Sprintf("failed to look up service version: %v", err.Error()))
				continue
			}
			if versionEnt == nil {
				notIncludedVersions[versionKey] = struct{}{}
				report[i] = append(report[i], "service version doesn't exist")
				continue
			}
			if versionEnt.Status != string(view.Release) {
				notIncludedVersions[versionKey] = struct{}{}
				report[i] = append(report[i], fmt.Sprintf("service version not in '%v' status", view.Release))
				continue
			}
			serviceInfo.Version = versionEnt.Version
			serviceInfo.Revision = versionEnt.Revision
		} else {
			if serviceInfo.Version != serviceVersion {
				notIncludedVersions[versionKey] = struct{}{}
				report[i] = append(report[i], fmt.Sprintf("service already matched with '%v' version", serviceInfo.Version))
				continue
			}
		}

		var serviceOperationIds []string
		var lookupErr error
		var lookupErrMsg string
		if isGraphql {
			lookupErrMsg = "failed to look up operation by type and method"
			serviceOperationIds, lookupErr = v.operationRepo.GetGQLOperationsByTypeAndMethod(ctx, serviceInfo.PackageId, serviceInfo.Version, serviceInfo.Revision, operationType, method)
		} else {
			lookupErrMsg = "failed to look up operation by path and method"
			serviceOperationIds, lookupErr = v.operationRepo.GetRESTOperationsByPathAndMethod(ctx, serviceInfo.PackageId, serviceInfo.Version, serviceInfo.Revision, path, method)
		}
		if lookupErr != nil {
			report[i] = append(report[i], fmt.Sprintf("%s: %v", lookupErrMsg, lookupErr.Error()))
			notIncludedOperationsCount++
			continue
		}
		if len(serviceOperationIds) == 0 {
			report[i] = append(report[i], "endpoint not found")
			notIncludedOperationsCount++
			continue
		}
		if len(serviceOperationIds) > 1 {
			report[i] = append(report[i], "more than 1 endpoint matched")
			notIncludedOperationsCount++
			continue
		}
		serviceInfo.OperationIds = append(serviceInfo.OperationIds, serviceOperationIds[0])
		report[i] = append(report[i], "ok")
		includedServices[serviceName] = struct{}{}
	}
	dashboardRefs := make([]view.BCRef, 0)
	for _, info := range servicesMap {
		if info.Version != "" {
			dashboardRefs = append(dashboardRefs, view.BCRef{
				RefId:   info.PackageId,
				Version: view.MakeVersionRefKey(info.Version, info.Revision),
			})
		}
	}

	var err error
	publishEntity.Report, err = csvToBytes(report, separator)
	if err != nil {
		v.updateDashboardPublishProcess(ctx, publishEntity, string(view.StatusError), fmt.Sprintf("internal server error: failed to generate csv report: %v", err.Error()))
		return
	}
	if len(dashboardRefs) == 0 {
		v.updateDashboardPublishProcess(ctx, publishEntity, string(view.StatusError), "no versions matched")
		return
	}

	dashboardPublishBuildConfig := view.BuildConfig{
		PackageId:                req.PackageId,
		Version:                  req.Version,
		BuildType:                view.PublishType,
		PreviousVersion:          req.PreviousVersion,
		PreviousVersionPackageId: req.PreviousVersionPackageId,
		Status:                   req.Status,
		Refs:                     dashboardRefs,
		CreatedBy:                secctx.GetUserId(ctx),
		Metadata: view.BuildConfigMetadata{
			VersionLabels: req.VersionLabels,
		},
	}
	build, err := v.buildService.PublishVersion(ctx, dashboardPublishBuildConfig, nil, false, "", nil, false, false)
	if err != nil {
		v.updateDashboardPublishProcess(ctx, publishEntity, string(view.StatusError), fmt.Sprintf("failed to start csv dashboard publish: %v", utils.WrapContextError(ctx, err)))
		return
	}
	err = v.buildService.AwaitBuildCompletion(ctx, build.PublishId)
	if err != nil {
		v.updateDashboardPublishProcess(ctx, publishEntity, string(view.StatusError), fmt.Sprintf("failed to publish dashboard from csv: %v", utils.WrapContextError(ctx, err)))
		return
	}
	err = v.operationGroupService.CreateOperationGroup(ctx, req.PackageId, req.Version, req.ApiType, view.OperationGroupTypeManual, view.CreateOperationGroupReq{
		GroupName: dashboardName,
	})
	if err != nil {
		if customError, ok := err.(*exception.CustomError); ok {
			if customError.Code != exception.OperationGroupAlreadyExists {
				v.updateDashboardPublishProcess(ctx, publishEntity, string(view.StatusError), fmt.Sprintf("failed to create operation group: %v", utils.WrapContextError(ctx, err)))
				return
			}
		} else {
			v.updateDashboardPublishProcess(ctx, publishEntity, string(view.StatusError), fmt.Sprintf("failed to create operation group: %v", utils.WrapContextError(ctx, err)))
			return
		}
	}
	groupOperations := make([]view.GroupOperations, 0)
	uniqueOperations := make(map[view.GroupOperations]struct{})
	for _, info := range servicesMap {
		if info.Version != "" && len(info.OperationIds) > 0 {
			for _, operationId := range info.OperationIds {
				op := view.GroupOperations{
					PackageId:   info.PackageId,
					Version:     view.MakeVersionRefKey(info.Version, info.Revision),
					OperationId: operationId,
				}
				if _, exists := uniqueOperations[op]; exists {
					continue
				}
				groupOperations = append(groupOperations, op)
				uniqueOperations[op] = struct{}{}
			}
		}
	}
	err = v.operationGroupService.UpdateOperationGroup(ctx, req.PackageId, req.Version, req.ApiType, view.OperationGroupTypeManual, dashboardName, view.UpdateOperationGroupReq{
		Operations: &groupOperations,
	})
	if err != nil {
		v.updateDashboardPublishProcess(ctx, publishEntity, string(view.StatusError), fmt.Sprintf("failed to add operations to operation group: %v", utils.WrapContextError(ctx, err)))
		return
	}

	notIncludedServicesCount := 0
	for service := range allServices {
		if svc, exists := servicesMap[service]; exists {
			if svc.Version == "" {
				notIncludedServicesCount++
			}
		} else {
			notIncludedServicesCount++
		}
	}
	summary := ""
	if notIncludedServicesCount > 0 {
		summary = fmt.Sprintf(`%v services were not included into dashboard version; `, notIncludedServicesCount)
	}
	if len(notIncludedVersions) > 0 {
		summary += fmt.Sprintf(`%v versions for services were not included into dashboard version; `, len(notIncludedVersions))
	}
	if notIncludedOperationsCount > 0 {
		summary += fmt.Sprintf(`%v operations were not included into %v operation group`, notIncludedOperationsCount, dashboardName)
	}

	v.updateDashboardPublishProcess(ctx, publishEntity, string(view.StatusComplete), summary)
}

// finalizeVersionCleanupRun writes the terminal status of a cleanup run on an independent short-lived
// context, so a timed-out cleanup work context can't leave the run stuck at 'running'.
func (v versionServiceImpl) finalizeVersionCleanupRun(ctx context.Context, runId string, status string, details string, deletedItems int, finishedAt *time.Time) error {
	finCtx, cancel := context.WithTimeout(secctx.Detach(ctx), statusFinalizationTimeout)
	defer cancel()
	return v.versionCleanupRepository.UpdateVersionCleanupRun(finCtx, runId, status, details, deletedItems, finishedAt)
}

func (v versionServiceImpl) updateDashboardPublishProcess(ctx context.Context, publishEntity *entity.CSVDashboardPublishEntity, status string, message string) {
	publishEntity.Status = status
	publishEntity.Message = message
	// Persist the terminal status on an independent short-lived context so a timed-out work context
	// cannot leave the publish record stuck at 'running' (see statusFinalizationTimeout).
	finCtx, cancel := context.WithTimeout(secctx.Detach(ctx), statusFinalizationTimeout)
	defer cancel()
	err := v.publishedRepo.UpdateCSVDashboardPublishProcess(finCtx, publishEntity)
	if err != nil {
		log.Errorf("failed to update dashboard publish process: %v", err.Error())
	}
}

func (v versionServiceImpl) GetCSVDashboardPublishStatus(ctx context.Context, publishId string) (*view.CSVDashboardPublishStatusResponse, error) {
	publishEnt, err := v.publishedRepo.GetCSVDashboardPublishProcess(ctx, publishId)
	if err != nil {
		return nil, err
	}
	if publishEnt == nil {
		return nil, &exception.CustomError{
			Status:  http.StatusNotFound,
			Code:    exception.PublishProcessNotFound,
			Message: exception.PublishProcessNotFoundMsg,
			Params:  map[string]interface{}{"publishId": publishId},
		}
	}
	return &view.CSVDashboardPublishStatusResponse{
		Status:  publishEnt.Status,
		Message: publishEnt.Message,
	}, nil
}

func (v versionServiceImpl) GetCSVDashboardPublishReport(ctx context.Context, publishId string) ([]byte, error) {
	publishEnt, err := v.publishedRepo.GetCSVDashboardPublishReport(ctx, publishId)
	if err != nil {
		return nil, err
	}
	if publishEnt == nil {
		return nil, &exception.CustomError{
			Status:  http.StatusNotFound,
			Code:    exception.PublishProcessNotFound,
			Message: exception.PublishProcessNotFoundMsg,
			Params:  map[string]interface{}{"publishId": publishId},
		}
	}
	return publishEnt.Report, nil
}

func parseCSV(csvData []byte) ([][]string, error) {
	csvReader := csv.NewReader(bytes.NewReader(csvData))
	csvReader.FieldsPerRecord = -1
	firstRow, err := csvReader.Read()
	if err != nil {
		return nil, fmt.Errorf("failed to read first csv record: %w", err)
	}
	//check first row for custom separator
	if len(firstRow) == 1 {
		sep := getCSVSeparator(firstRow[0])
		if sep != nil {
			csvReader.Comma = *sep
		}
	}
	records, err := csvReader.ReadAll()
	if err != nil {
		return nil, fmt.Errorf("failed to parse csv records: %w", err)
	}

	return append([][]string{firstRow}, records...), nil
}

func csvToBytes(csvReport [][]string, separator rune) ([]byte, error) {
	var b bytes.Buffer
	writer := bufio.NewWriter(&b)
	csvWriter := csv.NewWriter(writer)
	csvWriter.Comma = separator
	if err := csvWriter.WriteAll(csvReport); err != nil {
		return nil, err
	}
	csvWriter.Flush()
	return b.Bytes(), nil
}

func getCSVSeparator(record string) *rune {
	if len(strings.Split(strings.ToLower(record), "sep=")) == 2 {
		sep := []rune(strings.Split(strings.ToLower(record), "sep=")[1])
		if len(sep) == 1 {
			return &sep[0]
		}
	}
	return nil
}

func (v versionServiceImpl) GetVersionDocumentsMetadata(ctx context.Context, packageId string, versionName string) ([]entity.PublishedContentEntity, bool, error) {
	versionEnt, err := v.publishedRepo.GetVersion(ctx, packageId, versionName)
	if err != nil {
		return nil, false, err
	}
	if versionEnt == nil {
		return nil, false, nil
	}
	docs, err := v.publishedRepo.GetRevisionContent(ctx, packageId, versionEnt.Version, versionEnt.Revision)
	if err != nil {
		return nil, false, err
	}
	return docs, true, nil
}

func (v versionServiceImpl) GetVersionNotifications(ctx context.Context, packageId string, versionName string, filter view.NotificationsFilter) (*view.Notifications, error) {
	versionEnt, err := v.publishedRepo.GetVersion(ctx, packageId, versionName)
	if err != nil {
		return nil, err
	}
	if versionEnt == nil {
		return nil, &exception.CustomError{
			Status:  http.StatusNotFound,
			Code:    exception.PublishedVersionNotFound,
			Message: exception.PublishedVersionNotFoundMsg,
			Params:  map[string]interface{}{"version": versionName},
		}
	}

	ents, err := v.publishedRepo.GetVersionNotifications(ctx, packageId, versionEnt.Version, versionEnt.Revision, filter)
	if err != nil {
		return nil, err
	}

	notifications := make([]view.Notification, 0, len(ents))
	for _, ent := range ents {
		notifications = append(notifications, entity.MakeVersionNotificationView(ent))
	}
	return &view.Notifications{Notifications: notifications}, nil
}

func (v versionServiceImpl) GetComparisonNotifications(ctx context.Context, packageId string, versionName string, previousVersionPackageId string, previousVersion string, filter view.NotificationsFilter) (*view.Notifications, error) {
	comparisonId, _, err := ResolveVersionComparison(ctx, v.publishedRepo, packageId, versionName, previousVersionPackageId, previousVersion)
	if err != nil {
		return nil, err
	}

	ents, err := v.publishedRepo.GetComparisonNotifications(ctx, comparisonId, filter)
	if err != nil {
		return nil, err
	}
	notifications := make([]view.Notification, 0, len(ents))
	for _, ent := range ents {
		notifications = append(notifications, entity.MakeComparisonNotificationView(ent))
	}
	return &view.Notifications{Notifications: notifications}, nil
}

func (v versionServiceImpl) UpdateDocumentShareability(ctx context.Context, packageId string, versionName string, slug string, shareability string) error {
	versionEnt, err := v.publishedRepo.GetVersion(ctx, packageId, versionName)
	if err != nil {
		return err
	}
	if versionEnt == nil {
		return &exception.CustomError{
			Status:  http.StatusNotFound,
			Code:    exception.PublishedVersionNotFound,
			Message: exception.PublishedVersionNotFoundMsg,
			Params:  map[string]interface{}{"version": versionName},
		}
	}

	document, err := v.publishedRepo.GetLatestContentBySlug(ctx, packageId, versionName, slug)
	if err != nil {
		return err
	}
	if document == nil {
		return &exception.CustomError{
			Status:  http.StatusNotFound,
			Code:    exception.ContentSlugNotFound,
			Message: exception.ContentSlugNotFoundMsg,
			Params:  map[string]interface{}{"contentSlug": slug},
		}
	}

	err = v.publishedRepo.UpdateDocumentShareabilityBySlug(ctx, packageId, versionEnt.Version, versionEnt.Revision, slug, shareability)
	if err != nil {
		return err
	}

	dataMap := map[string]interface{}{}
	dataMap["version"] = versionEnt.Version
	dataMap["revision"] = versionEnt.Revision
	dataMap["documentDisplayName"] = buildDocumentDisplayName(*document)
	dataMap["shareabilityStatus"] = shareability

	v.atService.TrackEvent(ctx, view.ActivityTrackingEvent{
		Type:      view.ATETUpdateDocumentShareability,
		Data:      dataMap,
		PackageId: packageId,
		Date:      time.Now(),
		UserId:    secctx.GetUserId(ctx),
	})
	return nil
}

func (v versionServiceImpl) BulkUpdateDocumentShareability(ctx context.Context, rows []view.ShareabilityReportRow) error {
	if len(rows) == 0 {
		return nil
	}

	type documentKey struct {
		packageId string
		version   string
		slug      string
	}
	type packageVersionKey struct {
		packageId string
		version   string
	}

	uniqueDocumentRows := make(map[documentKey]int, len(rows))
	permissionByPackage := make(map[string]bool)
	docsByPackageVersion := make(map[packageVersionKey]map[string]*entity.PublishedContentEntity)
	diff := make([]*entity.PublishedContentEntity, 0, len(rows))

	for _, r := range rows {
		if !view.ValidateShareability(r.Shareability) {
			return &exception.CustomError{
				Status:  http.StatusBadRequest,
				Code:    exception.InvalidShareabilityReportRow,
				Message: exception.InvalidShareabilityReportRowMsg,
				Params: map[string]interface{}{
					"row":     r.XlsxRowNumber,
					"details": fmt.Sprintf("invalid shareability status '%s'", r.Shareability),
				},
			}
		}
		if err := ValidateVersionName(r.PackageVersion); err != nil {
			if ce, ok := err.(*exception.CustomError); ok {
				return &exception.CustomError{
					Status:  http.StatusBadRequest,
					Code:    exception.InvalidShareabilityReportRow,
					Message: exception.InvalidShareabilityReportRowMsg,
					Params: map[string]interface{}{
						"row":     r.XlsxRowNumber,
						"details": ce.Error(),
					},
				}
			}
			return err
		}

		docKey := documentKey{r.PackageId, r.PackageVersion, r.Slug}
		if firstRow, exists := uniqueDocumentRows[docKey]; exists {
			return &exception.CustomError{
				Status:  http.StatusBadRequest,
				Code:    exception.ShareabilityReportDuplicateRow,
				Message: exception.ShareabilityReportDuplicateRowMsg,
				Params: map[string]interface{}{
					"firstRow":  firstRow,
					"secondRow": r.XlsxRowNumber,
					"packageId": r.PackageId,
					"version":   r.PackageVersion,
					"slug":      r.Slug,
				},
			}
		}
		uniqueDocumentRows[docKey] = r.XlsxRowNumber

		if _, checked := permissionByPackage[r.PackageId]; !checked {
			allowed, err := v.roleService.HasRequiredPermissions(ctx, r.PackageId, view.DocumentShareabilityManagementPermission)
			if err != nil {
				return err
			}
			if !allowed {
				return &exception.CustomError{
					Status:  http.StatusForbidden,
					Code:    exception.InsufficientPrivileges,
					Message: exception.InsufficientPrivilegesMsg,
				}
			}
			permissionByPackage[r.PackageId] = allowed
		}

		pkgVerKey := packageVersionKey{r.PackageId, r.PackageVersion}
		versionDocs, cached := docsByPackageVersion[pkgVerKey]
		if !cached {
			docs, found, err := v.GetVersionDocumentsMetadata(ctx, r.PackageId, r.PackageVersion)
			if err != nil {
				return err
			}
			if !found {
				return &exception.CustomError{
					Status:  http.StatusNotFound,
					Code:    exception.ShareabilityReportVersionNotFound,
					Message: exception.ShareabilityReportVersionNotFoundMsg,
					Params: map[string]interface{}{
						"row":       r.XlsxRowNumber,
						"packageId": r.PackageId,
						"version":   r.PackageVersion,
					},
				}
			}
			versionDocs = make(map[string]*entity.PublishedContentEntity, len(docs))
			for i := range docs {
				versionDocs[docs[i].Slug] = &docs[i]
			}
			docsByPackageVersion[pkgVerKey] = versionDocs
		}

		doc, exists := versionDocs[r.Slug]
		if !exists {
			return &exception.CustomError{
				Status:  http.StatusNotFound,
				Code:    exception.ShareabilityReportDocumentNotFound,
				Message: exception.ShareabilityReportDocumentNotFoundMsg,
				Params: map[string]interface{}{
					"row":       r.XlsxRowNumber,
					"packageId": r.PackageId,
					"version":   r.PackageVersion,
					"slug":      r.Slug,
				},
			}
		}
		if doc.Shareability == r.Shareability {
			continue
		}
		doc.Shareability = r.Shareability
		diff = append(diff, doc)
	}

	if len(diff) == 0 {
		return nil
	}

	if err := v.publishedRepo.BulkUpdateDocumentShareability(ctx, diff); err != nil {
		return err
	}

	for _, doc := range diff {
		v.atService.TrackEvent(ctx, view.ActivityTrackingEvent{
			Type: view.ATETUpdateDocumentShareability,
			Data: map[string]interface{}{
				"version":             doc.Version,
				"revision":            doc.Revision,
				"documentDisplayName": buildDocumentDisplayName(*doc),
				"shareabilityStatus":  doc.Shareability,
			},
			PackageId: doc.PackageId,
			Date:      time.Now(),
			UserId:    secctx.GetUserId(ctx),
		})
	}
	return nil
}
