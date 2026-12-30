package service

import (
	"context"

	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/entity"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/view"
)

type DashboardChangesService struct{ versions *DashboardVersionService }

func NewDashboardChangesService(versions *DashboardVersionService) *DashboardChangesService {
	return &DashboardChangesService{versions: versions}
}

func (s *DashboardChangesService) Summary(ctx context.Context, id, version string) (*view.DashboardComparison, error) {
	v, err := s.versions.resolve(ctx, id, version, true)
	if err != nil {
		return nil, err
	}
	summary, err := s.versions.repo.Summary(ctx, v)
	if err != nil {
		return nil, err
	}
	if summary == nil {
		return nil, dashboardContentMissing("comparison")
	}
	return summary, nil
}

func (s *DashboardChangesService) References(ctx context.Context, id, version string, page view.DashboardPage) (map[string]any, error) {
	summary, err := s.Summary(ctx, id, version)
	if err != nil {
		return nil, err
	}
	rows, err := s.versions.repo.Breakdown(ctx, summary.ComparisonId, page)
	if err != nil {
		return nil, err
	}
	refs := make([]view.DashboardComparisonReference, 0, len(rows))
	for _, r := range rows {
		refs = append(refs, view.DashboardComparisonReference{DashboardSource: entity.MakeDashboardSourceView(r),
			DashboardCounts: view.DashboardCounts{ChangeCounts: view.SeverityCountsOrZero(r.ChangeCounts), ChangeTypeCounts: view.ChangeTypeCountsOrZero(r.ChangeCounts)}})
	}
	return map[string]any{"comparison": summary, "references": refs}, nil
}

func (s *DashboardChangesService) Changes(ctx context.Context, id, version, classId string, page view.DashboardPage) (map[string]any, error) {
	summary, err := s.Summary(ctx, id, version)
	if err != nil {
		return nil, err
	}
	rows, err := s.versions.repo.Changes(ctx, summary.ComparisonId, classId, page)
	if err != nil {
		return nil, err
	}
	classes := make([]view.DashboardChangedClass, 0)
	changes := make([]view.DashboardChange, 0)
	for i, r := range rows {
		source := entity.MakeDashboardSourceView(r.DashboardComparisonReferenceEntity)
		if classId == "" {
			if i == 0 || rows[i-1].Change.ClassName != r.Change.ClassName || rows[i-1].PairId != r.PairId || rows[i-1].LibraryId != r.LibraryId {
				classes = append(classes, view.DashboardChangedClass{DashboardSource: source, ClassId: r.Change.ClassName, Kind: r.Change.Kind(),
					UsedBy: r.UsedBy, ChangeCounts: view.SeverityCountsOrZero(nil)})
			}
			classes[len(classes)-1].ChangeCounts[string(severityOf(r.Change))]++
		} else {
			change, err := makeChangeEntity(summary.ComparisonId, r.Change)
			if err != nil {
				return nil, err
			}
			changes = append(changes, view.DashboardChange{DashboardSource: source, Change: entity.MakeChangeView(*change), UsedBy: r.UsedBy})
		}
	}
	if classId != "" {
		return map[string]any{"comparison": summary, "changes": changes}, nil
	}
	return map[string]any{"comparison": summary, "classes": classes}, nil
}
