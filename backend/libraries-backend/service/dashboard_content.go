package service

import (
	"context"

	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/entity"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/view"
)

type DashboardContentService struct {
	versions *DashboardVersionService
	content  ContentService
}

func NewDashboardContentService(versions *DashboardVersionService, content ContentService) *DashboardContentService {
	return &DashboardContentService{versions: versions, content: content}
}

func (s *DashboardContentService) Classes(ctx context.Context, id, version, classId string, usedOnly bool, page view.DashboardPage) (map[string]any, error) {
	v, err := s.versions.resolve(ctx, id, version, true)
	if err != nil {
		return nil, err
	}
	rows, err := s.versions.repo.Classes(ctx, v, classId, usedOnly, page)
	if err != nil {
		return nil, err
	}
	classes := make([]view.DashboardClass, 0, len(rows))
	details := make([]view.DashboardClassDetails, 0)
	// Shared services often link the same library version. Resolve its member details once per page.
	type libraryKey struct{ id, version string }
	loaded := make(map[libraryKey]*view.LibraryClassDetails)
	for _, r := range rows {
		source := view.DashboardSource{DashboardId: r.DashboardId, DashboardVersion: r.DashboardVersion, LibraryId: r.LibraryId, Version: r.Version, Paths: r.Paths}
		if classId == "" {
			classes = append(classes, view.DashboardClass{LibraryClass: entity.MakeLibraryClassView(r.LibraryClassEntity), DashboardSource: source, UsedBy: r.UsedBy})
		} else {
			key := libraryKey{r.LibraryId, r.Version}
			c := loaded[key]
			if c == nil {
				c, err = s.content.GetClass(ctx, r.LibraryId, r.Version, classId)
				if err != nil {
					return nil, err
				}
				loaded[key] = c
			}
			details = append(details, view.DashboardClassDetails{LibraryClassDetails: *c, DashboardSource: source, UsedBy: r.UsedBy})
		}
	}
	if classId != "" {
		if len(details) == 0 && page.Page == 0 {
			return nil, dashboardContentMissing("class " + classId)
		}
		return map[string]any{"classes": details}, nil
	}
	return map[string]any{"classes": classes}, nil
}
