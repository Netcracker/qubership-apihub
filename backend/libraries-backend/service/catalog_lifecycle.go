package service

import (
	"context"
	"errors"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/entity"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/exception"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/repository"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/secctx"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/view"
	"github.com/go-pg/pg/v10"
	"net/http"
	"regexp"
	"strings"
	"time"
)

// The discriminator comes from the resource service, never from a request body.
type catalogLifecycle struct {
	kind                 view.CatalogKind
	catalogRepository    repository.CatalogRepository
	authorizationService AuthorizationService
	memberService        MemberService
	activity             ActivityService
}

var aliasPattern = regexp.MustCompile(`^[a-zA-Z0-9_-]+$`)

func (l catalogLifecycle) create(ctx context.Context, item *entity.CatalogItemEntity) error {
	if !aliasPattern.MatchString(item.Alias) {
		return invalidParameter("alias", item.Alias)
	}
	if strings.TrimSpace(item.Name) == "" {
		return invalidParameter("name", item.Name)
	}
	if strings.TrimSpace(item.ParentPackageId) == "" {
		return invalidParameter("parentPackageId", item.ParentPackageId)
	}
	item.Kind = l.kind
	item.Id = item.ParentPackageId + "." + item.Alias
	item.CreatedAt = time.Now()
	item.CreatedBy = secctx.GetUserId(ctx)
	item.DefaultRole = view.NormalizeDefaultRole(item.DefaultRole)
	if err := l.validateDefaultRole(ctx, view.CatalogItem{ParentPackageId: item.ParentPackageId, DefaultRole: view.NoneRoleId}, item.DefaultRole); err != nil {
		return err
	}

	// A deleted item still owns its ID. The unique constraint also covers concurrent creates.
	taken, err := l.catalogRepository.ExistsById(ctx, item.Id)
	if err != nil {
		return err
	}
	if taken {
		return duplicateCatalogId(item.Id)
	}
	if err := l.catalogRepository.Create(ctx, *item); err != nil {
		var pgErr pg.Error
		if errors.As(err, &pgErr) && pgErr.IntegrityViolation() {
			switch pgErr.Field('n') {
			case "pk_catalog":
				return duplicateCatalogId(item.Id)
			case "uq_library_repository_coordinates":
				existing, lookupErr := l.catalogRepository.GetByCoordinates(ctx, item.Repository, item.CoordinatesKey)
				if lookupErr != nil {
					return lookupErr
				}
				if existing != nil {
					return duplicateCoordinates(existing.Id)
				}
			}
		}
		return err
	}
	eventType := view.ATETCreateLibrary
	if l.kind == view.KindDashboard {
		eventType = view.ATETCreateDashboard
	}
	l.track(ctx, view.ActivityEvent{Type: eventType, CatalogItemId: item.Id, Date: item.CreatedAt, UserId: item.CreatedBy})
	return nil
}

func duplicateCatalogId(id string) error {
	return &exception.CustomError{Status: http.StatusConflict, Code: exception.CatalogItemIdAlreadyExists, Message: exception.CatalogItemIdAlreadyExistsMsg, Params: map[string]interface{}{"catalogItemId": id}}
}

func (l catalogLifecycle) get(ctx context.Context, id string) (*entity.CatalogItemWithFavoriteEntity, error) {
	item, err := l.catalogRepository.GetById(ctx, id)
	if err != nil {
		return nil, err
	}
	if item == nil || item.Kind != l.kind {
		return nil, resourceNotFound(id, l.kind)
	}
	favorite, err := l.catalogRepository.IsFavorite(ctx, secctx.GetUserId(ctx), id)
	if err != nil {
		return nil, err
	}
	return &entity.CatalogItemWithFavoriteEntity{CatalogItemEntity: *item, IsFavorite: favorite}, nil
}

func (l catalogLifecycle) update(ctx context.Context, id string, req view.CatalogUpdateReq) (*entity.CatalogItemWithFavoriteEntity, error) {
	item, err := l.get(ctx, id)
	if err != nil {
		return nil, err
	}
	if req.Name != nil && strings.TrimSpace(*req.Name) == "" {
		return nil, invalidParameter("name", *req.Name)
	}
	params := map[string]interface{}{}
	meta := make([]string, 0)
	if req.Name != nil && *req.Name != item.Name {
		params["oldName"] = item.Name
		params["newName"] = *req.Name
		meta = append(meta, "name")
		item.Name = *req.Name
	}
	if req.Description != nil && *req.Description != item.Description {
		params["oldDescription"] = item.Description
		params["newDescription"] = *req.Description
		meta = append(meta, "description")
		item.Description = *req.Description
	}
	if req.DefaultRole != nil {
		defaultRole := strings.ToLower(*req.DefaultRole)
		if defaultRole != item.DefaultRole {
			if err := l.validateDefaultRole(ctx, entity.MakeCatalogItemView(item.CatalogItemEntity, false), defaultRole); err != nil {
				return nil, err
			}
			params["oldDefaultRole"] = item.DefaultRole
			params["newDefaultRole"] = defaultRole
			meta = append(meta, "defaultRole")
			item.DefaultRole = defaultRole
		}
	}

	if err := l.catalogRepository.Update(ctx, item.CatalogItemEntity); err != nil {
		if err == pg.ErrNoRows {
			return nil, resourceNotFound(id, l.kind)
		}
		return nil, err
	}
	if len(meta) > 0 {
		eventType := view.ATETPatchLibraryMeta
		if l.kind == view.KindDashboard {
			eventType = view.ATETPatchDashboardMeta
		}
		params[string(l.kind)+"Meta"] = meta
		l.track(ctx, view.ActivityEvent{
			Type:          eventType,
			CatalogItemId: id,
			Date:          time.Now(),
			UserId:        secctx.GetUserId(ctx),
			Params:        params,
		})
	}

	return item, nil
}

func (l catalogLifecycle) Delete(ctx context.Context, id string) error {
	userId := secctx.GetUserId(ctx)
	err := l.catalogRepository.SoftDelete(ctx, id, userId, l.kind)
	if err == pg.ErrNoRows {
		return resourceNotFound(id, l.kind)
	}
	if err != nil {
		return err
	}
	eventType := view.ATETDeleteLibrary
	if l.kind == view.KindDashboard {
		eventType = view.ATETDeleteDashboard
	}
	l.track(ctx, view.ActivityEvent{Type: eventType, CatalogItemId: id, Date: time.Now(), UserId: userId})
	return nil
}

func (l catalogLifecycle) track(ctx context.Context, event view.ActivityEvent) {
	if l.activity == nil {
		return
	}
	l.activity.TrackEvent(ctx, event)
}

// validateDefaultRole checks that roleId is in the portal catalogue and that the caller may assign it
// on the item. item carries the parent package and the current default role used for the ceiling;
// on create the current default is none so the proposed role does not raise its own ceiling.
func (l catalogLifecycle) validateDefaultRole(ctx context.Context, item view.CatalogItem, roleId string) error {
	// Portal excludes none from the member role catalog. As a default it grants no access.
	if roleId == view.NoneRoleId {
		return nil
	}
	catalogue, err := l.authorizationService.KnownRoles(ctx)
	if err != nil {
		return err
	}
	if _, known := catalogue[roleId]; !known {
		return &exception.CustomError{
			Status:  http.StatusBadRequest,
			Code:    exception.RoleDoesntExist,
			Message: exception.RoleDoesntExistMsg,
			Params:  map[string]interface{}{"roleId": roleId},
		}
	}
	available, err := l.memberService.AvailableRoles(ctx, item)
	if err != nil {
		return err
	}
	for _, role := range available.Roles {
		if role.RoleId == roleId {
			return nil
		}
	}
	return &exception.CustomError{
		Status:  http.StatusBadRequest,
		Code:    exception.NotEnoughPermissionsForRole,
		Message: exception.NotEnoughPermissionsForRoleMsg,
		Params:  map[string]interface{}{"roleId": roleId},
	}
}
