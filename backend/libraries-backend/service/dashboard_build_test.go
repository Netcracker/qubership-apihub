package service

import (
	"encoding/json"
	"slices"
	"testing"

	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/entity"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/view"
)

func TestDashboardGraphKeepsPathsAndExactPairs(t *testing.T) {
	graph := dashboardGraph{}
	node := func(id, version string, refs ...view.VersionReference) view.VersionReference {
		ref := view.VersionReference{DashboardId: id, Version: version}
		graph[ref] = entity.DashboardNode{DashboardId: id, Version: version, References: refs}
		return ref
	}
	lib := func(version string) view.VersionReference {
		return view.VersionReference{LibraryId: "lib", Version: version}
	}
	old := node("child", "1@3", lib("1"))
	revised := node("child", "1@4", lib("2"))
	latest := node("child", "2@1", lib("3"))
	node("root", "1@1", node("left", "1@1", old), node("right", "1@1", old), node("other", "1@1", revised))
	root := node("root", "2@1", node("left", "2@1", latest, lib("2")), node("right", "2@1", latest), node("other", "2@1", latest))
	pairs, err := graph.pairs("root", "2@1", "1@1")
	if err != nil {
		t.Fatal(err)
	}
	if len(pairs) != 6 {
		t.Fatalf("expected 6 unique pairs, got %+v", pairs)
	}
	bySource := map[string]view.ServicePair{}
	for _, pair := range pairs {
		if pair.DashboardId == "child" {
			bySource[pair.PreviousVersion] = pair
		}
	}
	diamond, other := bySource["1@3"], bySource["1@4"]
	if len(diamond.Paths) != 2 || !slices.Equal(diamond.Paths[0], []string{"root", "left", "child"}) ||
		!slices.Equal(diamond.Paths[1], []string{"root", "right", "child"}) || len(other.Paths) != 1 {
		t.Fatalf("paths by child source: %+v", bySource)
	}
	if len(diamond.Libraries) != 1 || diamond.Libraries[0].PreviousVersion != "1" || diamond.Libraries[0].Version != "3" ||
		len(other.Libraries) != 1 || other.Libraries[0].PreviousVersion != "2" {
		t.Fatalf("compared the wrong library versions: %+v", bySource)
	}
	if _, err := graph.tree(root, nil); err != nil {
		t.Fatal(err)
	}
	node("child", "2@1", root)
	if _, err := graph.tree(root, nil); err == nil {
		t.Fatal("reference tree accepted a cycle")
	}
	if _, err := graph.pairs("root", "2@1", "1@1"); err == nil {
		t.Fatal("comparison accepted a cycle")
	}
}

func TestDashboardResultRequiresCompleteUnfilteredDiff(t *testing.T) {
	used := view.ApiChange{ClassName: "lib.A", ElementType: view.ElementTypeMethod, ClassKind: view.ElementTypeClass,
		Status: view.ChangeStatusRemoved, Member: "void old()", Breaking: true}
	unused := used
	unused.ClassName = "lib.B"
	library := view.LibraryPair{LibraryId: "lib", GroupId: "g", ArtifactId: "a", Version: "2", PreviousVersion: "1",
		PreviousClasses: []view.InventoryClass{{ClassId: "lib.A", Kind: view.ClassKindClass}, {ClassId: "lib.B", Kind: view.ClassKindClass}}}
	task := view.DashboardTask{
		DashboardPublishReq: view.DashboardPublishReq{Version: "2@1", PreviousVersion: "1@1", Status: view.VersionStatusRelease,
			References: []view.VersionReference{{LibraryId: "lib", Version: "2"}}},
		Pairs: []view.ServicePair{{Id: "p0", DashboardId: "service", Version: "2@1", PreviousVersion: "1@1",
			PreviousUsage: view.ClassUsage{"lib.A": {"app.Customer"}}, Libraries: []view.LibraryPair{library}}},
	}
	build := entity.BuildEntity{BuildId: "build", CatalogItemId: "service", Version: "2", CreatedBy: "publisher"}
	raw, err := json.Marshal(task)
	if err != nil {
		t.Fatal(err)
	}
	if err = json.Unmarshal(raw, &build.Metadata); err != nil {
		t.Fatal(err)
	}
	filtered := view.FilteredChange{LibraryId: "lib", Change: used, UsedBy: []string{"app.Customer"}}
	report := view.DashboardBuildReport{Usage: view.ClassUsage{}, Pairs: []view.ServicePairResult{{Id: "p0", Changes: []view.FilteredChange{filtered}}},
		Diffs: []view.LibraryDiff{{LibraryId: "lib", Version: "2", PreviousVersion: "1", Report: view.DiffReport{
			Mode: view.ReportModeApiDiff, Artifacts: []view.ArtifactReport{{GroupId: "g", ArtifactId: "a", OldVersion: "1", NewVersion: "2",
				Changes: []view.ApiChange{used, unused}}}}}}}
	zipResult := func(r view.DashboardBuildReport) []byte {
		t.Helper()
		data, err := json.Marshal(r)
		if err != nil {
			t.Fatal(err)
		}
		return makeZip(t, map[string]string{view.ResultReportEntry: string(data)})
	}
	result, err := readDashboardResult(build, zipResult(report))
	if err != nil {
		t.Fatal(err)
	}
	if len(result.Diffs) != 1 || len(result.Diffs[0].Changes) != 2 || len(result.Changes) != 1 ||
		result.Counts["breaking"] != 1 || result.Counts["removed"] != 1 || result.Changes[0].UsedBy[0] != "app.Customer" {
		t.Fatalf("full and filtered results %+v", result)
	}
	for _, test := range []struct {
		name string
		edit func(*view.DashboardBuildReport)
	}{
		{"no full comparison", func(r *view.DashboardBuildReport) { r.Diffs = []view.LibraryDiff{} }},
		{"wrong source", func(r *view.DashboardBuildReport) { r.Diffs[0].Report.Artifacts[0].OldVersion = "0" }},
		{"unknown pair", func(r *view.DashboardBuildReport) { r.Pairs[0].Id = "other" }},
		{"omitted change", func(r *view.DashboardBuildReport) { r.Pairs[0].Changes = []view.FilteredChange{} }},
		{"unrelated class", func(r *view.DashboardBuildReport) { r.Pairs[0].Changes[0].Change = unused }},
		{"wrong consumer", func(r *view.DashboardBuildReport) { r.Pairs[0].Changes[0].UsedBy = []string{"other"} }},
		{"wrong usage", func(r *view.DashboardBuildReport) { r.Usage["outside"] = []string{"consumer"} }},
	} {
		t.Run(test.name, func(t *testing.T) {
			var invalid view.DashboardBuildReport
			data, err := json.Marshal(report)
			if err != nil {
				t.Fatal(err)
			}
			if err = json.Unmarshal(data, &invalid); err != nil {
				t.Fatal(err)
			}
			test.edit(&invalid)
			if _, err := readDashboardResult(build, zipResult(invalid)); err == nil {
				t.Fatal("accepted inconsistent dashboard result")
			}
		})
	}
}

func TestDashboardVersionNotation(t *testing.T) {
	for _, version := range []string{"@1", "2@", "2@-1", "2@0", "2@+1", "2@2@1", " 2", "2@2147483648"} {
		if _, _, ok := view.SplitDashboardVersion(version); ok {
			t.Errorf("accepted %q", version)
		}
	}
	for _, v := range []struct {
		version  string
		revision int
	}{{"2.0", 0}, {"2.0@3", 3}} {
		if name, revision, ok := view.SplitDashboardVersion(v.version); !ok || name != "2.0" || revision != v.revision {
			t.Fatalf("%s resolved to %q and %d (%v)", v.version, name, revision, ok)
		}
	}
}
