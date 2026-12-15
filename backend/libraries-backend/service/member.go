package service

import (
	"context"
	"fmt"
	"math"
	"net/http"
	"sort"
	"time"

	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/client"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/entity"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/exception"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/repository"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/secctx"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/view"
)

type MemberService interface {
	List(ctx context.Context, library view.Library) (*view.Members, error)
	// AvailableRoles lists the roles the caller may assign on the library. The ceiling is the highest
	// rank among the library's default role, the caller's direct roles on the library, and the roles
	// available on the parent package. An API key's ceiling is the highest rank among its own roles,
	// and only when the library is inside its package scope; the library's default role does not raise
	// it. A system administrator receives every role except none.
	AvailableRoles(ctx context.Context, library view.Library) (*view.PackageRoles, error)
	SetRoles(ctx context.Context, library view.Library, userId string, roleIds []string) error
	Delete(ctx context.Context, library view.Library, userId string) error
}

func NewMemberService(
	memberRepository repository.MemberRepository,
	authorizationService AuthorizationService,
	apihubClient client.ApihubClient,
	activity ActivityService,
) MemberService {
	return memberServiceImpl{
		memberRepository:     memberRepository,
		authorizationService: authorizationService,
		apihubClient:         apihubClient,
		activity:             activity,
	}
}

type memberServiceImpl struct {
	memberRepository     repository.MemberRepository
	authorizationService AuthorizationService
	apihubClient         client.ApihubClient
	activity             ActivityService
}

func (m memberServiceImpl) List(ctx context.Context, library view.Library) (*view.Members, error) {
	memberEnts, err := m.memberRepository.List(ctx, library.LibraryId)
	if err != nil {
		return nil, err
	}

	catalogue, err := m.authorizationService.KnownRoles(ctx)
	if err != nil {
		return nil, err
	}

	result := view.Members{Members: make([]view.Member, 0, len(memberEnts))}
	memberIndexes := make(map[string]int)
	if library.ParentPackageId != "" {
		inherited, err := m.apihubClient.GetPackageMembers(secctx.MakeSysadminContext(ctx), library.ParentPackageId)
		if err != nil {
			return nil, fmt.Errorf("failed to get inherited members of package %s: %w",
				library.ParentPackageId, err)
		}
		if inherited == nil {
			return nil, fmt.Errorf("failed to get inherited members of package %s: empty response",
				library.ParentPackageId)
		}
		for _, member := range inherited.Members {
			memberIndexes[member.User.Id] = len(result.Members)
			result.Members = append(result.Members, member)
		}
	}
	for _, memberEnt := range memberEnts {
		// An empty role list is a cleared assignment, so the user is not a member.
		if len(memberEnt.Roles) == 0 {
			continue
		}
		index, exists := memberIndexes[memberEnt.UserId]
		if !exists {
			user, err := m.apihubClient.GetUserById(secctx.MakeSysadminContext(ctx), memberEnt.UserId)
			if err != nil {
				return nil, fmt.Errorf("failed to resolve user %s: %w", memberEnt.UserId, err)
			}
			member := view.Member{User: view.MemberUser{Id: memberEnt.UserId}}
			if user == nil {
				return nil, fmt.Errorf("user %s not found while listing members of library %s",
					memberEnt.UserId, library.LibraryId)
			}
			member.User = view.MemberUser{
				Id:        user.Id,
				Email:     user.Email,
				Name:      user.Name,
				AvatarUrl: user.AvatarUrl,
			}
			index = len(result.Members)
			memberIndexes[memberEnt.UserId] = index
			result.Members = append(result.Members, member)
		}
		roles := result.Members[index].Roles
		for _, roleId := range memberEnt.Roles {
			roles = append(roles, view.MemberRole{RoleId: roleId, Role: catalogue[roleId].RoleName})
		}
		result.Members[index].Roles = roles
	}
	sort.Slice(result.Members, func(i, j int) bool {
		if result.Members[i].User.Name != result.Members[j].User.Name {
			return result.Members[i].User.Name < result.Members[j].User.Name
		}
		return result.Members[i].User.Id < result.Members[j].User.Id
	})
	return &result, nil
}

func (m memberServiceImpl) AvailableRoles(ctx context.Context, library view.Library) (*view.PackageRoles, error) {
	catalogue, err := m.authorizationService.KnownRoles(ctx)
	if err != nil {
		return nil, err
	}
	if secctx.IsSysadm(ctx) {
		return &view.PackageRoles{Roles: rolesAtOrBelow(catalogue, math.MaxInt)}, nil
	}
	if scope := secctx.GetApiKeyPackageId(ctx); scope != "" {
		if !apiKeyCoversPackage(scope, library.ParentPackageId) {
			return &view.PackageRoles{Roles: []view.PackageRole{}}, nil
		}
		maxRank := -1
		for _, roleId := range secctx.GetApiKeyRoles(ctx) {
			if role, known := catalogue[roleId]; known && role.Rank > maxRank {
				maxRank = role.Rank
			}
		}
		return &view.PackageRoles{Roles: rolesAtOrBelow(catalogue, maxRank)}, nil
	}

	maxRank := -1
	if role, known := catalogue[library.DefaultRole]; known && role.Rank > maxRank {
		maxRank = role.Rank
	}
	userId := secctx.GetUserId(ctx)
	if userId != "" {
		member, err := m.memberRepository.Get(ctx, library.LibraryId, userId)
		if err != nil {
			return nil, fmt.Errorf("failed to read the roles of user %s on library %s: %w", userId, library.LibraryId, err)
		}
		if member != nil {
			for _, roleId := range member.Roles {
				if role, known := catalogue[roleId]; known && role.Rank > maxRank {
					maxRank = role.Rank
				}
			}
		}
	}
	if library.ParentPackageId != "" {
		parentRoles, err := m.apihubClient.GetAvailableRoles(ctx, library.ParentPackageId)
		if err != nil {
			return nil, err
		}
		if parentRoles != nil {
			for _, role := range parentRoles.Roles {
				if role.Rank > maxRank {
					maxRank = role.Rank
				}
			}
		}
	}
	return &view.PackageRoles{Roles: rolesAtOrBelow(catalogue, maxRank)}, nil
}

// rolesAtOrBelow returns the catalogue roles at or below maxRank, except none, highest rank first.
func rolesAtOrBelow(catalogue map[string]view.PackageRole, maxRank int) []view.PackageRole {
	roles := make([]view.PackageRole, 0)
	for _, role := range catalogue {
		if role.RoleId == view.NoneRoleId || role.Rank > maxRank {
			continue
		}
		roles = append(roles, role)
	}
	sort.Slice(roles, func(i, j int) bool {
		if roles[i].Rank != roles[j].Rank {
			return roles[i].Rank > roles[j].Rank
		}
		return roles[i].RoleId < roles[j].RoleId
	})
	return roles
}

func (m memberServiceImpl) SetRoles(ctx context.Context, library view.Library, userId string, roleIds []string) error {
	existing, err := m.memberRepository.Get(ctx, library.LibraryId, userId)
	if err != nil {
		return err
	}
	if len(roleIds) == 0 {
		return m.removeRoles(ctx, library, userId, existing)
	}
	catalogue, err := m.authorizationService.KnownRoles(ctx)
	if err != nil {
		return err
	}
	for _, roleId := range roleIds {
		if _, known := catalogue[roleId]; !known {
			return &exception.CustomError{
				Status:  http.StatusBadRequest,
				Code:    exception.InvalidParameterValue,
				Message: exception.InvalidParameterValueMsg,
				Params:  map[string]interface{}{"value": roleId, "param": "roleIds"},
			}
		}
	}

	user, err := m.apihubClient.GetUserById(ctx, userId)
	if err != nil {
		return fmt.Errorf("failed to resolve user %s: %w", userId, err)
	}
	if user == nil {
		return &exception.CustomError{
			Status:  http.StatusNotFound,
			Code:    exception.InvalidParameterValue,
			Message: exception.InvalidParameterValueMsg,
			Params:  map[string]interface{}{"value": userId, "param": "userId"},
		}
	}

	if err := m.memberRepository.SetRoles(ctx, library.LibraryId, userId, roleIds, secctx.GetUserId(ctx)); err != nil {
		return err
	}
	eventType := view.ATETGrantRole
	if existing != nil && len(existing.Roles) > 0 {
		eventType = view.ATETUpdateRole
	}
	m.trackRoles(ctx, library.LibraryId, eventType, userId, user.Name, catalogue, roleIds)
	return nil
}

func (m memberServiceImpl) Delete(ctx context.Context, library view.Library, userId string) error {
	existing, err := m.memberRepository.Get(ctx, library.LibraryId, userId)
	if err != nil {
		return err
	}
	if existing == nil || len(existing.Roles) == 0 {
		return &exception.CustomError{
			Status:  http.StatusNotFound,
			Code:    exception.UserNotFound,
			Message: exception.UserNotFoundMsg,
			Params:  map[string]interface{}{"userId": userId},
		}
	}
	return m.removeRoles(ctx, library, userId, existing)
}

func (m memberServiceImpl) removeRoles(ctx context.Context, library view.Library, userId string, existing *entity.LibraryMemberRoleEntity) error {
	var params map[string]interface{}
	if existing != nil && len(existing.Roles) > 0 && m.activity != nil {
		catalogue, err := m.authorizationService.KnownRoles(ctx)
		if err != nil {
			return err
		}
		name, err := m.memberName(ctx, userId)
		if err != nil {
			return err
		}
		params = roleEventParams(userId, name, catalogue, existing.Roles)
	}
	if err := m.memberRepository.Delete(ctx, library.LibraryId, userId); err != nil {
		return err
	}
	if params != nil {
		m.track(ctx, view.ActivityEvent{
			Type:      view.ATETDeleteRole,
			LibraryId: library.LibraryId,
			Date:      time.Now(),
			UserId:    secctx.GetUserId(ctx),
			Params:    params,
		})
	}
	return nil
}

func (m memberServiceImpl) memberName(ctx context.Context, userId string) (string, error) {
	user, err := m.apihubClient.GetUserById(ctx, userId)
	if err != nil {
		return "", fmt.Errorf("failed to resolve user %s: %w", userId, err)
	}
	if user == nil {
		return "", nil
	}
	return user.Name, nil
}

func (m memberServiceImpl) trackRoles(ctx context.Context, libraryId string, eventType view.ATEventType, userId, memberName string, catalogue map[string]view.PackageRole, roleIds []string) {
	m.track(ctx, view.ActivityEvent{
		Type:      eventType,
		LibraryId: libraryId,
		Date:      time.Now(),
		UserId:    secctx.GetUserId(ctx),
		Params:    roleEventParams(userId, memberName, catalogue, roleIds),
	})
}

func (m memberServiceImpl) track(ctx context.Context, event view.ActivityEvent) {
	if m.activity == nil {
		return
	}
	m.activity.TrackEvent(ctx, event)
}

func roleEventParams(userId, memberName string, catalogue map[string]view.PackageRole, roleIds []string) map[string]interface{} {
	roles := make([]view.EventRoleView, 0, len(roleIds))
	for _, roleId := range roleIds {
		roles = append(roles, view.EventRoleView{RoleId: roleId, Role: catalogue[roleId].RoleName})
	}
	return map[string]interface{}{
		"memberId":   userId,
		"memberName": memberName,
		"roles":      roles,
	}
}
