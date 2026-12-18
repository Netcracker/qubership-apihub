package service

import (
	"context"
	"encoding/json"
	"errors"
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

func (b buildServiceImpl) completeDashboard(ctx context.Context, build *entity.BuildEntity, data []byte) error {
	result, err := readDashboardResult(*build, data)
	if err != nil {
		b.failBuild(ctx, build, err.Error())
		return &exception.CustomError{Status: http.StatusBadRequest, Code: exception.InvalidBuildResult, Message: exception.InvalidBuildResultMsg, Params: map[string]interface{}{"details": err.Error()}}
	}
	if err = b.buildRepository.PublishDashboard(ctx, *build, *result); err != nil {
		if errors.Is(err, repository.ErrBuildNotRunning) {
			return &exception.CustomError{Status: http.StatusConflict, Code: exception.InvalidBuildStatus, Message: exception.InvalidBuildStatusMsg, Params: map[string]interface{}{"status": view.StatusComplete}}
		}
		b.failBuild(ctx, build, err.Error())
		return err
	}
	if b.activity != nil {
		b.activity.TrackEvent(secctx.MakeSysadminContext(context.Background()), view.ActivityEvent{Type: view.ATETPublishDashboard,
			CatalogItemId: build.CatalogItemId, Date: time.Now(), UserId: build.CreatedBy,
			Params: map[string]interface{}{"version": result.Version.Exact(), "status": result.Version.Status, "previousVersion": result.Version.PreviousVersion}})
	}
	return nil
}

func readDashboardResult(build entity.BuildEntity, data []byte) (*repository.DashboardResult, error) {
	entries, err := readResultEntries(data)
	if err != nil {
		return nil, err
	}
	var report view.DashboardBuildReport
	if err := json.Unmarshal(entries[view.ResultReportEntry], &report); err != nil {
		return nil, fmt.Errorf("read dashboard report: %w", err)
	}
	raw, err := json.Marshal(build.Metadata)
	if err != nil {
		return nil, err
	}
	var task view.DashboardTask
	if err := json.Unmarshal(raw, &task); err != nil {
		return nil, err
	}
	name, n, valid := view.SplitDashboardVersion(task.Version)
	if !valid || name != build.Version || n == 0 || !task.Status.Valid() || len(task.Pairs) == 0 || len(report.Pairs) != len(task.Pairs) || report.Usage == nil || report.Diffs == nil {
		return nil, fmt.Errorf("incomplete dashboard report or invalid publication metadata")
	}
	v := entity.DashboardVersionEntity{DashboardId: build.CatalogItemId, Version: name, Revision: n, PreviousVersion: task.PreviousVersion, Status: task.Status,
		Labels: task.Labels, Jdeps: task.Jdeps, Dependencies: task.Dependencies, CreatedAt: time.Now(), CreatedBy: build.CreatedBy, BuildId: build.BuildId}
	result := &repository.DashboardResult{Version: v, Data: data, Counts: map[string]int{}}
	for i, r := range task.References {
		result.References = append(result.References, entity.DashboardReferenceEntity{DashboardId: v.DashboardId, Version: name, Revision: n, CatalogItemId: r.ItemId(), ReferenceVersion: r.Version, Ordinal: i})
	}
	linked := map[string]bool{}
	for _, l := range task.Pairs[0].Libraries {
		for _, c := range l.Classes {
			linked[c.ClassId] = true
		}
	}
	for classId, consumers := range report.Usage {
		if v.Jdeps == nil || !linked[classId] || len(consumers) == 0 || !slices.IsSorted(consumers) || consumers[0] == "" || len(slices.Compact(slices.Clone(consumers))) != len(consumers) {
			return nil, fmt.Errorf("invalid dashboard usage for %q", classId)
		}
		result.Usage = append(result.Usage, entity.DashboardUsageEntity{DashboardId: v.DashboardId, Version: name, Revision: n, ClassId: classId, UsedBy: consumers})
	}
	if v.Jdeps != nil {
		task.Pairs[0].Usage = report.Usage
	}
	if task.PreviousVersion != "" {
		result.ComparisonId = newComparisonId()
	}
	if err := validateFullDiffs(task, report, result); err != nil {
		return nil, err
	}
	remaining := map[string]view.ServicePair{}
	for _, pair := range task.Pairs {
		remaining[pair.Id] = pair
	}
	for _, returned := range report.Pairs {
		pair, ok := remaining[returned.Id]
		if !ok || returned.Changes == nil {
			return nil, fmt.Errorf("unexpected or incomplete service pair %q", returned.Id)
		}
		delete(remaining, returned.Id)
		if task.PreviousVersion == "" {
			if len(returned.Changes) != 0 {
				return nil, fmt.Errorf("unexpected changes without a predecessor")
			}
			continue
		}
		if err := appendServiceChanges(result, pair, returned.Changes); err != nil {
			return nil, err
		}
	}
	return result, nil
}

type diffKey struct{ id, version, previous string }

func validateFullDiffs(task view.DashboardTask, report view.DashboardBuildReport, result *repository.DashboardResult) error {
	missing := map[diffKey][]*view.LibraryPair{}
	for _, pair := range task.Pairs {
		if pair.Changes != nil {
			continue
		}
		for i := range pair.Libraries {
			l := &pair.Libraries[i]
			if l.PreviousVersion != "" && l.Version != "" && l.Version != l.PreviousVersion && l.Changes == nil {
				k := diffKey{l.LibraryId, l.Version, l.PreviousVersion}
				missing[k] = append(missing[k], l)
			}
		}
	}
	for _, diff := range report.Diffs {
		key := diffKey{diff.LibraryId, diff.Version, diff.PreviousVersion}
		libs := missing[key]
		if len(libs) == 0 || diff.Report.Mode != view.ReportModeApiDiff || len(diff.Report.Artifacts) != 1 {
			return fmt.Errorf("unexpected library comparison for %v", key)
		}
		a := diff.Report.Artifacts[0]
		if a.OldVersion != key.previous || a.NewVersion != key.version || a.GroupId != libs[0].GroupId || a.ArtifactId != libs[0].ArtifactId || a.Changes == nil {
			return fmt.Errorf("mismatched library artifact for %v", key)
		}
		for _, change := range a.Changes {
			if change.ClassName == "" || len(change.UsedBy) > 0 {
				return fmt.Errorf("invalid full library change for %v", key)
			}
		}
		for _, l := range libs {
			l.Changes = a.Changes
		}
		comparison, changes, err := makeComparison(entity.BuildEntity{CatalogItemId: key.id, Version: key.version}, key.previous, diff.Report)
		if err != nil {
			return err
		}
		result.Diffs = append(result.Diffs, repository.FullComparison{Comparison: *comparison, Changes: changes})
		delete(missing, key)
	}
	if len(missing) > 0 {
		return fmt.Errorf("missing %d full library comparisons", len(missing))
	}
	slices.SortFunc(result.Diffs, func(a, b repository.FullComparison) int {
		return slices.Compare([]string{a.Comparison.LibraryId, a.Comparison.Version, a.Comparison.PreviousVersion},
			[]string{b.Comparison.LibraryId, b.Comparison.Version, b.Comparison.PreviousVersion})
	})
	return nil
}

// Validate the filtered set against the complete diff, including the consuming classes. The same
// class can contribute separately to several services, but only once per service pair and library.
func appendServiceChanges(result *repository.DashboardResult, pair view.ServicePair, changes []view.FilteredChange) error {
	type identity struct{ library, class, element, member, status string }
	key := func(id string, c view.ApiChange) identity {
		return identity{id, c.ClassName, c.ElementType, c.Member, c.Status}
	}
	expected := map[identity]view.FilteredChange{}
	counts := map[string]map[string]int{}
	for _, l := range pair.Libraries {
		counts[l.LibraryId] = map[string]int{}
		if pair.Changes != nil || l.Version == l.PreviousVersion {
			continue
		}
		usage := pair.PreviousUsage
		if l.PreviousVersion == "" {
			usage = pair.Usage
		}
		add := func(change view.ApiChange) {
			owners, used := usage[change.ClassName]
			if (usage == nil || used) && isReportableChange(change) {
				expected[key(l.LibraryId, change)] = view.FilteredChange{LibraryId: l.LibraryId, Change: change, UsedBy: owners}
			}
		}
		if l.Version == "" || l.PreviousVersion == "" {
			classes, status, removed := l.Classes, view.ChangeStatusNew, false
			if l.Version == "" {
				classes, status, removed = l.PreviousClasses, view.ChangeStatusRemoved, true
			}
			for _, c := range classes {
				kind := strings.ToUpper(string(c.Kind))
				add(view.ApiChange{ClassName: c.ClassId, ClassKind: kind, ElementType: kind, Status: status, Breaking: removed})
			}
		} else {
			for _, change := range l.Changes {
				add(change)
			}
		}
	}
	for _, cached := range pair.Changes {
		expected[key(cached.LibraryId, cached.Change)] = cached
	}
	for _, entry := range changes {
		c := entry.Change
		k := key(entry.LibraryId, c)
		want, ok := expected[k]
		if !ok || counts[entry.LibraryId] == nil || !slices.Equal(entry.UsedBy, want.UsedBy) ||
			c.Kind() != want.Change.Kind() || severityOf(c) != severityOf(want.Change) || changeTypeOf(c) != changeTypeOf(want.Change) ||
			!slices.Equal(c.ChangeTypes, want.Change.ChangeTypes) || c.Details != want.Change.Details {
			return fmt.Errorf("unexpected change for %v in pair %s", k, pair.Id)
		}
		delete(expected, k)
		change, err := makeChangeEntity(result.ComparisonId, c)
		if err != nil {
			return err
		}
		for _, m := range []map[string]int{counts[entry.LibraryId], result.Counts} {
			m[change.ChangeType]++
			m[change.Severity]++
		}
		result.Changes = append(result.Changes, entity.DashboardChangeEntity{ComparisonId: result.ComparisonId, PairId: pair.Id,
			LibraryId: entry.LibraryId, ChangeId: change.ChangeId, ClassId: c.ClassName, Change: c, UsedBy: append([]string{}, entry.UsedBy...)})
	}
	if len(expected) != 0 {
		return fmt.Errorf("incomplete changes for pair %s", pair.Id)
	}
	for _, l := range pair.Libraries {
		result.Breakdown = append(result.Breakdown, entity.DashboardComparisonReferenceEntity{
			ComparisonId: result.ComparisonId, PairId: pair.Id, DashboardId: pair.DashboardId, DashboardVersion: pair.Version, PreviousDashboardVersion: pair.PreviousVersion,
			LibraryId: l.LibraryId, Version: l.Version, PreviousVersion: l.PreviousVersion, Paths: pair.Paths, ChangeCounts: counts[l.LibraryId]})
	}
	return nil
}
