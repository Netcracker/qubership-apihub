package service

import (
	"context"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/entity"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/repository"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/view"
)

type DashboardService interface {
	Create(ctx context.Context, req view.DashboardCreateReq) (*view.Dashboard, error)
	Get(ctx context.Context, id string) (*view.Dashboard, error)
	Update(ctx context.Context, id string, req view.DashboardUpdateReq) (*view.Dashboard, error)
	Delete(ctx context.Context, id string) error
}

func NewDashboardService(repo repository.CatalogRepository, authorization AuthorizationService, members MemberService, activity ActivityService) DashboardService {
	return dashboardServiceImpl{catalogLifecycle{kind: view.KindDashboard, catalogRepository: repo, authorizationService: authorization, memberService: members, activity: activity}}
}

type dashboardServiceImpl struct {
	catalogLifecycle
}

func (d dashboardServiceImpl) Create(ctx context.Context, req view.DashboardCreateReq) (*view.Dashboard, error) {
	item := entity.CatalogItemEntity{
		Alias: req.Alias, Name: req.Name, Description: req.Description, ParentPackageId: req.ParentPackageId, DefaultRole: req.DefaultRole,
	}
	if err := d.create(ctx, &item); err != nil {
		return nil, err
	}
	result := entity.MakeDashboardView(item, false)
	return &result, nil
}

func (d dashboardServiceImpl) Get(ctx context.Context, id string) (*view.Dashboard, error) {
	item, err := d.get(ctx, id)
	if err != nil {
		return nil, err
	}
	result := entity.MakeDashboardView(item.CatalogItemEntity, item.IsFavorite)
	return &result, nil
}

func (d dashboardServiceImpl) Update(ctx context.Context, id string, req view.DashboardUpdateReq) (*view.Dashboard, error) {
	item, err := d.update(ctx, id, req)
	if err != nil {
		return nil, err
	}
	result := entity.MakeDashboardView(item.CatalogItemEntity, item.IsFavorite)
	return &result, nil
}
