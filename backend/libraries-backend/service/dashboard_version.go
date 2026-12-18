package service

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/entity"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/exception"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/repository"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/secctx"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/view"
)

type DashboardVersionService struct {
	repo     *repository.DashboardRepository
	catalog  CatalogItemService
	auth     AuthorizationService
	activity ActivityService
}

func NewDashboardVersionService(repo *repository.DashboardRepository, catalog CatalogItemService, auth AuthorizationService, activity ActivityService) *DashboardVersionService {
	return &DashboardVersionService{repo: repo, catalog: catalog, auth: auth, activity: activity}
}

func (s *DashboardVersionService) authorize(ctx context.Context, id string, kind view.CatalogKind, p view.RolePermission) error {
	return requireResourcePermission(ctx, s.catalog, s.auth, id, kind, p)
}

func (s *DashboardVersionService) resolve(ctx context.Context, id, version string, content bool) (*entity.DashboardVersionEntity, error) {
	if err := s.authorize(ctx, id, view.KindDashboard, view.ReadPermission); err != nil {
		return nil, err
	}
	name, n, ok := view.SplitDashboardVersion(version)
	if !ok {
		return nil, invalidParameter("version", version)
	}
	v, err := s.repo.Resolve(ctx, id, name, n)
	if err != nil {
		return nil, err
	}
	if v == nil {
		return nil, &exception.CustomError{Status: http.StatusNotFound, Code: exception.DashboardVersionNotFound, Message: exception.DashboardVersionNotFoundMsg,
			Params: map[string]interface{}{"dashboardId": id, "version": version}}
	}
	if content {
		if err := s.catalog.CheckDependencies(ctx, v.Dependencies); err != nil {
			return nil, err
		}
	}
	return v, nil
}

func (s *DashboardVersionService) Get(ctx context.Context, id, version string) (*view.DashboardVersion, error) {
	v, err := s.resolve(ctx, id, version, false)
	if err != nil {
		return nil, err
	}
	result := entity.MakeDashboardVersionView(*v)
	return &result, nil
}

func (s *DashboardVersionService) List(ctx context.Context, id, version string, req view.LibraryVersionListReq) (map[string][]view.DashboardVersion, error) {
	name, key := "", "versions"
	if version != "" {
		v, err := s.resolve(ctx, id, version, false)
		if err != nil {
			return nil, err
		}
		name, key = v.Version, "revisions"
	} else if err := s.authorize(ctx, id, view.KindDashboard, view.ReadPermission); err != nil {
		return nil, err
	}
	for _, st := range req.Status {
		if !st.Valid() {
			return nil, invalidParameter("status", st)
		}
	}
	rows, err := s.repo.Versions(ctx, id, name, req)
	if err != nil {
		return nil, err
	}
	result := make([]view.DashboardVersion, 0, len(rows))
	for _, r := range rows {
		result = append(result, entity.MakeDashboardVersionView(r))
	}
	return map[string][]view.DashboardVersion{key: result}, nil
}

func (s *DashboardVersionService) Patch(ctx context.Context, id, version string, req view.LibraryVersionPatchReq) (*view.DashboardVersion, error) {
	v, err := s.resolve(ctx, id, version, false)
	if err != nil {
		return nil, err
	}
	permissions, ok := view.RequiredPatchPermissions(v.Status, req)
	if !ok {
		return nil, invalidParameter("patch", req)
	}
	for _, p := range permissions {
		if err := s.authorize(ctx, id, view.KindDashboard, p); err != nil {
			return nil, err
		}
	}
	if err := s.repo.Patch(ctx, v, req); err != nil {
		return nil, err
	}
	s.track(ctx, v, view.ATETPatchVersionMeta)
	result := entity.MakeDashboardVersionView(*v)
	return &result, nil
}

func (s *DashboardVersionService) Delete(ctx context.Context, id, version string) error {
	v, err := s.resolve(ctx, id, version, false)
	if err != nil {
		return err
	}
	p, _ := v.Status.ManagePermission()
	if err := s.authorize(ctx, id, view.KindDashboard, p); err != nil {
		return err
	}
	if err := s.repo.Delete(ctx, v, secctx.GetUserId(ctx)); err != nil {
		return err
	}
	s.track(ctx, v, view.ATETDeleteVersion)
	return nil
}

func (s *DashboardVersionService) track(ctx context.Context, v *entity.DashboardVersionEntity, event view.ATEventType) {
	if s.activity != nil {
		s.activity.TrackEvent(ctx, view.ActivityEvent{Type: event, CatalogItemId: v.DashboardId, Date: time.Now(), UserId: secctx.GetUserId(ctx),
			Params: map[string]interface{}{"version": v.Exact(), "status": v.Status}})
	}
}

func dashboardContentMissing(content string) error {
	return &exception.CustomError{Status: http.StatusNotFound, Code: exception.DashboardContentNotFound, Message: exception.DashboardContentNotFoundMsg, Params: map[string]interface{}{"content": content}}
}

func (s *DashboardVersionService) Jdeps(ctx context.Context, id, version string) (map[string]string, error) {
	v, err := s.resolve(ctx, id, version, true)
	if err != nil {
		return nil, err
	}
	if v.Jdeps == nil {
		return nil, dashboardContentMissing("jdeps report")
	}
	return map[string]string{"jdeps": *v.Jdeps}, nil
}

func (s *DashboardVersionService) References(ctx context.Context, id, version string) (map[string][]view.ReferenceTree, error) {
	v, err := s.resolve(ctx, id, version, true)
	if err != nil {
		return nil, err
	}
	root := view.VersionReference{DashboardId: id, Version: v.Exact()}
	nodes, err := s.repo.Graph(ctx, []view.VersionReference{root})
	if err != nil {
		return nil, err
	}
	graph := indexNodes(nodes)
	tree, err := graph.tree(root, nil)
	if err != nil {
		return nil, err
	}
	return map[string][]view.ReferenceTree{"references": tree}, nil
}

func (s *DashboardVersionService) Publish(ctx context.Context, id string, req view.DashboardPublishReq) (*view.LibraryVersionImportResp, error) {
	permission, valid := req.Status.ManagePermission()
	if !valid {
		return nil, invalidParameter("status", req.Status)
	}
	if err := s.authorize(ctx, id, view.KindDashboard, permission); err != nil {
		return nil, err
	}
	name, n, ok := view.SplitDashboardVersion(req.Version)
	if !ok || n != 0 {
		return nil, invalidParameter("version", req.Version)
	}
	if req.References == nil {
		return nil, invalidParameter("references", nil)
	}
	if req.Jdeps != nil && strings.TrimSpace(*req.Jdeps) == "" {
		return nil, invalidParameter("jdeps", "")
	}
	started, err := s.repo.PublicationTime(ctx)
	if err != nil {
		return nil, err
	}
	revision, err := s.repo.NextRevision(ctx, id, name)
	if err != nil {
		return nil, err
	}
	req.Version = view.PinnedVersion(name, revision)
	roots := make([]view.VersionReference, 0)
	if req.PreviousVersion != "" {
		prev, err := s.resolve(ctx, id, req.PreviousVersion, false)
		if err != nil {
			return nil, err
		}
		req.PreviousVersion = prev.Exact()
		roots = append(roots, view.VersionReference{DashboardId: id, Version: prev.Exact()})
	}
	seen := map[string]bool{id: true}
	req.References = slices.Clone(req.References)
	for i, r := range req.References {
		if (r.LibraryId == "") == (r.DashboardId == "") || strings.TrimSpace(r.Version) == "" || seen[r.ItemId()] {
			return nil, invalidParameter("references", r)
		}
		seen[r.ItemId()] = true
		if r.LibraryId != "" {
			if err := s.authorize(ctx, r.LibraryId, view.KindLibrary, view.ReadPermission); err != nil {
				return nil, err
			}
		} else {
			child, err := s.resolve(ctx, r.DashboardId, r.Version, false)
			if err != nil {
				return nil, err
			}
			r.Version = child.Exact()
			req.References[i] = r
			roots = append(roots, r)
		}
	}
	nodes, err := s.repo.Graph(ctx, roots)
	if err != nil {
		return nil, err
	}
	dependencies := map[string]bool{}
	for _, r := range req.References {
		dependencies[r.ItemId()] = true
	}
	for _, node := range nodes {
		for _, r := range node.References {
			if r.DashboardId == id {
				return nil, invalidParameter("circular reference", id)
			}
			dependencies[r.ItemId()] = true
		}
	}
	task := view.DashboardTask{DashboardPublishReq: req, Dependencies: make([]string, 0, len(dependencies))}
	for dep := range dependencies {
		task.Dependencies = append(task.Dependencies, dep)
	}
	if err := s.catalog.CheckDependencies(ctx, task.Dependencies); err != nil {
		return nil, err
	}
	slices.Sort(task.Dependencies)
	graph := indexNodes(nodes)
	graph[view.VersionReference{DashboardId: id, Version: req.Version}] = entity.DashboardNode{DashboardId: id, Version: req.Version, References: req.References}
	task.Pairs, err = graph.pairs(id, req.Version, req.PreviousVersion)
	if err != nil {
		return nil, err
	}
	if err := s.repo.PreparePairs(ctx, task.Pairs, req.Jdeps != nil); err != nil {
		return nil, err
	}
	data, err := json.Marshal(task)
	if err != nil {
		return nil, err
	}
	build := entity.BuildEntity{BuildId: newBuildId(), CatalogItemId: id, Version: name, BuildType: string(view.BuildTypePublishDashboard),
		Status: string(view.StatusNotStarted), CreatedBy: secctx.GetUserId(ctx), CreatedAt: started, LastActive: started}
	if err := json.Unmarshal(data, &build.Metadata); err != nil {
		return nil, fmt.Errorf("encode dashboard build: %w", err)
	}
	if err := s.repo.Enqueue(ctx, build, task); err != nil {
		return nil, err
	}
	return &view.LibraryVersionImportResp{BuildId: build.BuildId}, nil
}
