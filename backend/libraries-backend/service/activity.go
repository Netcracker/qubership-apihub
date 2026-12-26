package service

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/client"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/entity"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/exception"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/repository"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/secctx"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/utils"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/view"

	log "github.com/sirupsen/logrus"
)

// activitySaveTimeout bounds the insert that runs after the request has returned.
const activitySaveTimeout = 30 * time.Second

type ActivityService interface {
	// TrackEvent records one event. A failure to store it is logged and does not fail the action that
	// caused it.
	TrackEvent(ctx context.Context, event view.ActivityEvent)
	GetActivityHistory(ctx context.Context, req view.ActivityHistoryReq) (*view.ActivityHistory, error)
	GetCatalogItemActivity(ctx context.Context, catalogItemId string, req view.ActivityHistoryReq) (*view.ActivityHistory, error)
}

func NewActivityService(
	activityRepository repository.ActivityRepository,
	catalogRepository repository.CatalogRepository,
	authorizationService AuthorizationService,
	searchVisibility SearchVisibilityService,
	users client.ApihubClient,
) ActivityService {
	return activityServiceImpl{
		repo:          activityRepository,
		catalog:       catalogRepository,
		authorization: authorizationService,
		visibility:    searchVisibility,
		users:         users,
	}
}

type activityServiceImpl struct {
	repo          repository.ActivityRepository
	catalog       repository.CatalogRepository
	authorization AuthorizationService
	visibility    SearchVisibilityService
	users         client.ApihubClient
}

func (a activityServiceImpl) TrackEvent(ctx context.Context, event view.ActivityEvent) {
	ent := entity.MakeActivityEntity(event)
	bgCtx, cancel := context.WithTimeout(secctx.Detach(ctx), activitySaveTimeout)
	utils.SafeAsync(func() {
		defer cancel()
		a.fillPrincipal(bgCtx, &ent)
		if err := a.repo.Create(bgCtx, &ent); err != nil {
			log.Errorf("Failed to save activity event %s for catalog item %s: %v", ent.Type, ent.CatalogItemId, err)
		}
	})
}

func (a activityServiceImpl) fillPrincipal(ctx context.Context, ent *entity.ActivityEntity) {
	if secctx.GetApiKey(ctx) != "" {
		ent.PrincipalType = string(view.PTApiKey)
		ent.UserName = secctx.GetUserName(ctx)
		return
	}
	ent.PrincipalType = string(view.PTUser)
	if a.users == nil || ent.UserId == "" {
		return
	}
	user, err := a.users.GetUserById(ctx, ent.UserId)
	if err != nil {
		log.Warnf("Failed to resolve the name of user %s for an activity event: %v", ent.UserId, err)
		return
	}
	if user == nil {
		return
	}
	ent.UserName = user.Name
	ent.UserEmail = user.Email
	ent.UserAvatarUrl = user.AvatarUrl
}

func (a activityServiceImpl) GetActivityHistory(ctx context.Context, req view.ActivityHistoryReq) (*view.ActivityHistory, error) {
	types, err := eventTypesForFilter(req.Types)
	if err != nil {
		return nil, err
	}
	req.Types = types

	scope, empty, err := resolveCatalogReadScope(ctx, a.authorization, a.visibility)
	if err != nil {
		return nil, err
	}
	if empty {
		return &view.ActivityHistory{Events: []view.ActivityHistoryItem{}}, nil
	}

	ents, err := a.repo.List(ctx, secctx.GetUserId(ctx), scope, true, req)
	if err != nil {
		return nil, fmt.Errorf("failed to get activity events: %w", err)
	}
	return activityHistory(ents), nil
}

func (a activityServiceImpl) GetCatalogItemActivity(ctx context.Context, catalogItemId string, req view.ActivityHistoryReq) (*view.ActivityHistory, error) {
	types, err := eventTypesForFilter(req.Types)
	if err != nil {
		return nil, err
	}
	req.Types = types
	req.CatalogItemId = catalogItemId
	req.OnlyFavorite = false

	item, err := a.catalog.GetIncludingDeleted(ctx, catalogItemId)
	if err != nil {
		return nil, err
	}
	if item == nil {
		return nil, catalogItemNotFound(catalogItemId)
	}

	ents, err := a.repo.List(ctx, secctx.GetUserId(ctx), view.CatalogReadScope{}, false, req)
	if err != nil {
		return nil, fmt.Errorf("failed to get activity events for catalog item %s: %w", catalogItemId, err)
	}
	return activityHistory(ents), nil
}

func eventTypesForFilter(groups []string) ([]string, error) {
	types, unknown := view.EventTypesForGroups(groups)
	if unknown != "" {
		return nil, &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.InvalidParameterValue,
			Message: exception.InvalidParameterValueMsg,
			Params:  map[string]interface{}{"value": unknown, "param": "types"},
		}
	}
	return types, nil
}

func activityHistory(ents []entity.EnrichedActivityEntity) *view.ActivityHistory {
	result := view.ActivityHistory{Events: make([]view.ActivityHistoryItem, len(ents))}
	for i, ent := range ents {
		formatActivityParams(ent.Type, ent.Params)
		result.Events[i] = entity.MakeActivityHistoryItem(ent)
	}
	return &result
}

// formatActivityParams rewrites the changed-field list into the text the history shows.
// Stored values stay on the event so a client can still read the raw change.
func formatActivityParams(eventType string, params map[string]interface{}) {
	if params == nil {
		return
	}
	switch view.ATEventType(eventType) {
	case view.ATETPatchVersionMeta:
		rewriteMeta(params, "versionMeta", map[string]string{
			"status": changeText("status", params["oldStatus"], params["newStatus"]),
			"labels": labelsChangeText(params["oldVersionLabels"], params["newVersionLabels"]),
		})
	case view.ATETPatchLibraryMeta, view.ATETPatchDashboardMeta:
		key := "libraryMeta"
		if view.ATEventType(eventType) == view.ATETPatchDashboardMeta {
			key = "dashboardMeta"
		}
		rewriteMeta(params, key, map[string]string{
			"name":        changeText("name", params["oldName"], params["newName"]),
			"description": changeText("description", params["oldDescription"], params["newDescription"]),
			"defaultRole": changeText("defaultRole", params["oldDefaultRole"], params["newDefaultRole"]),
		})
	}
}

func rewriteMeta(params map[string]interface{}, key string, text map[string]string) {
	fields, ok := stringList(params[key])
	if !ok {
		return
	}
	for i, field := range fields {
		if rewritten, known := text[field]; known && rewritten != "" {
			fields[i] = rewritten
		}
	}
	params[key] = fields
}

func changeText(field string, oldValue, newValue interface{}) string {
	oldText, oldOK := oldValue.(string)
	newText, newOK := newValue.(string)
	if !oldOK || !newOK {
		return ""
	}
	return fmt.Sprintf("%s from '%s' to '%s'", field, oldText, newText)
}

func labelsChangeText(oldValue, newValue interface{}) string {
	oldLabels, oldOK := stringList(oldValue)
	newLabels, newOK := stringList(newValue)
	if !oldOK || !newOK {
		return ""
	}
	return fmt.Sprintf("labels from [%s] to [%s]", strings.Join(oldLabels, ", "), strings.Join(newLabels, ", "))
}

func stringList(value interface{}) ([]string, bool) {
	switch typed := value.(type) {
	case []string:
		return append([]string(nil), typed...), true
	case []interface{}:
		out := make([]string, len(typed))
		for i, item := range typed {
			text, ok := item.(string)
			if !ok {
				return nil, false
			}
			out[i] = text
		}
		return out, true
	default:
		return nil, false
	}
}
