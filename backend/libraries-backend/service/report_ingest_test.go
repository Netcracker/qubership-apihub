package service

import (
	"encoding/json"
	"strings"
	"testing"

	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/entity"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/view"
)

func boolPtr(value bool) *bool {
	return &value
}

func TestErasedMethodId(t *testing.T) {
	tests := []struct {
		name   string
		member string
		want   string
	}{
		{
			name:   "a method drops its return type",
			member: "java.lang.String getName(int, boolean)",
			want:   "getName(int, boolean)",
		},
		{
			name:   "a generic return type is dropped as one token",
			member: "java.util.List<java.lang.String> names()",
			want:   "names()",
		},
		{
			name:   "a constructor has no return type to drop",
			member: "ObjectMapper(com.fasterxml.jackson.core.JsonFactory)",
			want:   "ObjectMapper(com.fasterxml.jackson.core.JsonFactory)",
		},
		{
			name:   "a member without parentheses is used as it is",
			member: "int MAX_VALUE",
			want:   "int MAX_VALUE",
		},
		{
			name:   "an empty member stays empty",
			member: "",
			want:   "",
		},
	}

	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			if got := erasedMethodId(test.member); got != test.want {
				t.Errorf("got %q, want %q", got, test.want)
			}
		})
	}
}

// Two overloads of one method must not collapse onto one id, or the second would violate the primary key of
// library_method.
func TestErasedMethodIdSeparatesOverloads(t *testing.T) {
	first := erasedMethodId("void writeValue(java.io.File, java.lang.Object)")
	second := erasedMethodId("void writeValue(java.io.OutputStream, java.lang.Object)")
	if first == second {
		t.Errorf("overloads share the id %q", first)
	}
}

// A return-type change must not change the id, which is what makes a method traceable across versions.
func TestErasedMethodIdSurvivesAReturnTypeChange(t *testing.T) {
	before := erasedMethodId("java.lang.Object read(java.io.File)")
	after := erasedMethodId("java.lang.String read(java.io.File)")
	if before != after {
		t.Errorf("the id changed with the return type: %q then %q", before, after)
	}
}

func TestMethodNameOf(t *testing.T) {
	tests := []struct{ member, want string }{
		{"java.lang.String getName(int)", "getName"},
		{"ObjectMapper()", "ObjectMapper"},
		{"int MAX_VALUE", "MAX_VALUE"},
		{"", ""},
	}
	for _, test := range tests {
		if got := methodNameOf(test.member); got != test.want {
			t.Errorf("methodNameOf(%q) = %q, want %q", test.member, got, test.want)
		}
	}
}

func TestPackageNameOf(t *testing.T) {
	tests := []struct{ qualifiedName, want string }{
		{"com.fasterxml.jackson.databind.ObjectMapper", "com.fasterxml.jackson.databind"},
		{"ObjectMapper", ""},
		{"a.B", "a"},
	}
	for _, test := range tests {
		if got := packageNameOf(test.qualifiedName); got != test.want {
			t.Errorf("packageNameOf(%q) = %q, want %q", test.qualifiedName, got, test.want)
		}
	}
}

func TestSeverityOf(t *testing.T) {
	tests := []struct {
		name   string
		change view.ApiChange
		want   view.ChangeSeverity
	}{
		{
			name:   "a breaking change is breaking whatever its codes say",
			change: view.ApiChange{Breaking: true, ChangeTypes: []string{"ANNOTATION_DEPRECATED_ADDED"}},
			want:   view.ChangeSeverityBreaking,
		},
		{
			name:   "only annotation codes make an annotation change",
			change: view.ApiChange{ChangeTypes: []string{"ANNOTATION_ADDED", "ANNOTATION_DEPRECATED_ADDED"}},
			want:   view.ChangeSeverityAnnotation,
		},
		{
			name:   "one non-annotation code makes it non-breaking",
			change: view.ApiChange{ChangeTypes: []string{"ANNOTATION_ADDED", "METHOD_ADDED"}},
			want:   view.ChangeSeverityNonBreaking,
		},
		{
			name:   "no codes at all is non-breaking, not annotation",
			change: view.ApiChange{},
			want:   view.ChangeSeverityNonBreaking,
		},
	}

	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			if got := severityOf(test.change); got != test.want {
				t.Errorf("got %q, want %q", got, test.want)
			}
		})
	}
}

func TestChangeTypeOf(t *testing.T) {
	tests := []struct {
		name   string
		change view.ApiChange
		want   view.ChangeType
	}{
		{
			name:   "new",
			change: view.ApiChange{Status: view.ChangeStatusNew},
			want:   view.ChangeTypeAdded,
		},
		{
			name:   "removed",
			change: view.ApiChange{Status: view.ChangeStatusRemoved},
			want:   view.ChangeTypeRemoved,
		},
		{
			name:   "modified",
			change: view.ApiChange{Status: view.ChangeStatusModified},
			want:   view.ChangeTypeChanged,
		},
		{
			name: "a newly deprecated element is reported as deprecated, not as changed",
			change: view.ApiChange{
				Status:      view.ChangeStatusModified,
				ChangeTypes: []string{view.DeprecatedChangeType},
			},
			want: view.ChangeTypeDeprecated,
		},
		{
			name: "removal wins over a deprecation marker",
			change: view.ApiChange{
				Status:      view.ChangeStatusRemoved,
				ChangeTypes: []string{view.DeprecatedChangeType},
			},
			want: view.ChangeTypeRemoved,
		},
	}

	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			if got := changeTypeOf(test.change); got != test.want {
				t.Errorf("got %q, want %q", got, test.want)
			}
		})
	}
}

func TestIsReportableChange(t *testing.T) {
	tests := []struct {
		name   string
		change view.ApiChange
		want   bool
	}{
		{
			name:   "an unchanged element with no codes is not a change",
			change: view.ApiChange{Status: view.ChangeStatusUnchanged},
			want:   false,
		},
		{
			name: "an unchanged element that gained an annotation is a change",
			change: view.ApiChange{
				Status:      view.ChangeStatusUnchanged,
				ChangeTypes: []string{"ANNOTATION_ADDED"},
			},
			want: true,
		},
		{
			name:   "a modified class with no code and no detail is not a change",
			change: view.ApiChange{Status: view.ChangeStatusModified},
			want:   false,
		},
		{
			name: "a modified class with a compatibility code is a change",
			change: view.ApiChange{
				Status:      view.ChangeStatusModified,
				ChangeTypes: []string{"METHOD_ADDED_TO_PUBLIC_CLASS"},
			},
			want: true,
		},
		{
			name: "a modified class with only an extracted detail is a change",
			change: view.ApiChange{
				Status:  view.ChangeStatusModified,
				Details: "Class file format version: 61.0 (Java 17) -> 65.0 (Java 21)",
			},
			want: true,
		},
		{
			name:   "an added class is a change even without a code",
			change: view.ApiChange{Status: view.ChangeStatusNew},
			want:   true,
		},
		{
			name:   "a removed class is a change even without a code",
			change: view.ApiChange{Status: view.ChangeStatusRemoved},
			want:   true,
		},
	}

	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			if got := isReportableChange(test.change); got != test.want {
				t.Errorf("got %v, want %v", got, test.want)
			}
		})
	}
}

func TestMakeComparisonWithNoChangesReportsZeroCounts(t *testing.T) {
	build := entity.BuildEntity{CatalogItemId: "lib-1", Version: "2.0.0"}
	comparison, changes, err := makeComparison(build, "1.0.0", view.DiffReport{})
	if err != nil {
		t.Fatalf("makeComparison failed: %v", err)
	}
	if len(changes) != 0 {
		t.Fatalf("got %d changes, want none", len(changes))
	}
	if !comparison.NoContent {
		t.Error("a comparison with no changes is marked as having content")
	}
	if comparison.OpenCount != 0 {
		t.Errorf("openCount is %d, want 0", comparison.OpenCount)
	}
	wantCounts := view.ComparisonCountsOrZero(nil, nil)
	if len(comparison.ChangeCounts) != len(wantCounts) {
		t.Fatalf("change counts are %v, want all severity and change-type keys", comparison.ChangeCounts)
	}
	for key, value := range wantCounts {
		if comparison.ChangeCounts[key] != value {
			t.Errorf("changeCounts[%s] is %d, want %d", key, comparison.ChangeCounts[key], value)
		}
	}
}

func TestMakeComparisonDropsModifiedClassWithNoDelta(t *testing.T) {
	build := entity.BuildEntity{CatalogItemId: "lib-1", Version: "2.18.2"}
	diff := view.DiffReport{Artifacts: []view.ArtifactReport{{Changes: []view.ApiChange{
		{
			ClassName:   "com.example.Outer",
			ElementType: view.ElementTypeMethod,
			ClassKind:   view.ElementTypeClass,
			Member:      "void filterOutAll()",
			Status:      view.ChangeStatusNew,
			ChangeTypes: []string{"METHOD_ADDED_TO_PUBLIC_CLASS"},
		},
		{
			ClassName:   "com.example.Outer$FilterExceptFilter",
			ElementType: view.ElementTypeClass,
			ClassKind:   view.ElementTypeClass,
			Status:      view.ChangeStatusModified,
		},
		{
			ClassName:   "com.example.Retargeted",
			ElementType: view.ElementTypeClass,
			ClassKind:   view.ElementTypeClass,
			Status:      view.ChangeStatusModified,
			Details:     "Class file format version: 61.0 (Java 17) -> 65.0 (Java 21)",
		},
	}}}}

	comparison, changes, err := makeComparison(build, "2.18.1", diff)
	if err != nil {
		t.Fatalf("makeComparison failed: %v", err)
	}

	for _, change := range changes {
		if change.ClassId == "com.example.Outer$FilterExceptFilter" {
			t.Errorf("the empty nested-class change was stored: %+v", change)
		}
	}
	if len(changes) != 2 {
		t.Fatalf("got %d changes, want the method and the class-file change", len(changes))
	}
	if comparison.OpenCount != 2 {
		t.Errorf("openCount is %d, want 2", comparison.OpenCount)
	}
	counts := comparison.ChangeCounts
	if counts["added"] != 1 || counts["changed"] != 1 || counts["non-breaking"] != 2 {
		t.Errorf("changeCounts are %v, want added 1, changed 1, non-breaking 2", counts)
	}
	if breaking, ok := counts["breaking"]; !ok || breaking != 0 {
		t.Errorf("changeCounts[breaking] is missing or %d, want 0", breaking)
	}
	if comparison.NoContent {
		t.Error("a comparison that kept real changes is marked as having no content")
	}
}

func TestMakeChangeEntityScopesMembers(t *testing.T) {
	method := view.ApiChange{
		ClassName:   "com.example.Service",
		ElementType: view.ElementTypeMethod,
		Member:      "void run(int)",
		Status:      view.ChangeStatusRemoved,
		Breaking:    true,
	}
	entity, err := makeChangeEntity("cmp-1", method)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if entity.MethodId != "run(int)" {
		t.Errorf("method change has methodId %q, want %q", entity.MethodId, "run(int)")
	}
	if entity.ClassId != "com.example.Service" {
		t.Errorf("method change has classId %q", entity.ClassId)
	}

	// A field has no row in library_method, so it is recorded as a class-level change and the member is
	// kept in the details instead.
	field := view.ApiChange{
		ClassName:   "com.example.Service",
		ElementType: view.ElementTypeField,
		Member:      "int retries",
		Status:      view.ChangeStatusRemoved,
	}
	entity, err = makeChangeEntity("cmp-1", field)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if entity.MethodId != "" {
		t.Errorf("field change has methodId %q, want it empty", entity.MethodId)
	}
	if entity.Details["member"] != "int retries" {
		t.Errorf("field change lost its member: %v", entity.Details["member"])
	}
}

// The stored kind is the kind of the class from the report, not the element type of the changing member.
func TestMakeChangeEntityStoresTheClassKind(t *testing.T) {
	method := view.ApiChange{
		ClassName:   "com.example.Repository",
		ElementType: view.ElementTypeMethod,
		ClassKind:   view.ElementTypeInterface,
		Member:      "void save(java.lang.Object)",
		Status:      view.ChangeStatusRemoved,
	}
	change, err := makeChangeEntity("cmp-1", method)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if change.Kind != string(view.ClassKindInterface) {
		t.Errorf("method change of an interface has kind %q, want %q", change.Kind, view.ClassKindInterface)
	}

	// A class-level entry of a report that predates classKind still yields its own kind.
	removedEnum := view.ApiChange{
		ClassName:   "com.example.Mode",
		ElementType: view.ElementTypeEnum,
		Status:      view.ChangeStatusRemoved,
	}
	change, err = makeChangeEntity("cmp-1", removedEnum)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if change.Kind != string(view.ClassKindEnum) {
		t.Errorf("removed enum has kind %q, want %q", change.Kind, view.ClassKindEnum)
	}
}

// Re-running the same diff must produce the same change ids, so a stored comparison can be replaced without
// every change looking new.
func TestMakeChangeEntityIdIsStable(t *testing.T) {
	change := view.ApiChange{
		ClassName:   "com.example.Service",
		ElementType: view.ElementTypeMethod,
		Member:      "void run(int)",
		Status:      view.ChangeStatusRemoved,
	}
	first, err := makeChangeEntity("cmp-1", change)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	second, err := makeChangeEntity("cmp-2", change)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if first.ChangeId != second.ChangeId {
		t.Errorf("the change id is not stable: %q then %q", first.ChangeId, second.ChangeId)
	}

	other := change
	other.Member = "void run(long)"
	third, err := makeChangeEntity("cmp-1", other)
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if first.ChangeId == third.ChangeId {
		t.Error("two different members share one change id")
	}
}

func TestInventoryBuilder(t *testing.T) {
	builder := newInventoryBuilder("lib-1", "2.0.0")
	builder.add(view.ApiChange{
		ClassName:        "com.example.Service",
		ElementType:      view.ElementTypeInterface,
		Status:           view.ChangeStatusUnchanged,
		BinaryCompatible: boolPtr(true),
		Modifiers:        []string{"public", "abstract"},
		Interfaces:       []string{"java.io.Closeable"},
		DeprecatedFlag:   boolPtr(true),
	})
	builder.add(view.ApiChange{
		ClassName:   "com.example.Service",
		ElementType: view.ElementTypeMethod,
		Member:      "void run(int)",
		Name:        "run",
		Status:      view.ChangeStatusUnchanged,
		Modifiers:   []string{"public", "default"},
	})
	builder.add(view.ApiChange{
		ClassName:   "com.example.Service",
		ElementType: view.ElementTypeMethod,
		Member:      "void run(long)",
		Status:      view.ChangeStatusUnchanged,
	})
	builder.add(view.ApiChange{
		ClassName:      "com.example.Service",
		ElementType:    view.ElementTypeField,
		Member:         "int retries",
		Name:           "retries",
		Type:           "int",
		Status:         view.ChangeStatusUnchanged,
		Modifiers:      []string{"public"},
		DeprecatedFlag: boolPtr(false),
		EnumConstant:   boolPtr(false),
	})
	builder.add(view.ApiChange{
		ClassName:   "com.example.Service",
		ElementType: view.ElementTypeConstructor,
		Member:      "Service()",
		Status:      view.ChangeStatusUnchanged,
	})
	// A member whose erased id repeats is dropped rather than breaking the primary key.
	builder.add(view.ApiChange{
		ClassName:   "com.example.Service",
		ElementType: view.ElementTypeMethod,
		Member:      "int run(int)",
		Status:      view.ChangeStatusUnchanged,
	})
	// A class with no class-level entry still gets a row, so its methods have a parent.
	builder.add(view.ApiChange{
		ClassName:   "com.example.Helper",
		ElementType: view.ElementTypeMethod,
		Member:      "void help()",
		Status:      view.ChangeStatusUnchanged,
	})
	// An entry without a class name has nothing to hang off.
	builder.add(view.ApiChange{ElementType: view.ElementTypeMethod, Member: "void orphan()"})

	content, err := builder.build()
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}

	if len(content.Classes) != 2 {
		t.Fatalf("got %d classes, want 2: %+v", len(content.Classes), content.Classes)
	}
	service := content.Classes[0]
	if service.ClassId != "com.example.Service" || service.Kind != string(view.ClassKindInterface) {
		t.Errorf("unexpected class row: %+v", service)
	}
	if service.PackageName != "com.example" {
		t.Errorf("got package name %q, want %q", service.PackageName, "com.example")
	}
	if len(service.Modifiers) != 2 || service.Modifiers[0] != "public" || !service.Deprecated {
		t.Errorf("class modifiers/deprecated: %+v", service)
	}
	var classBody struct {
		Interfaces []string `json:"interfaces"`
		Fields     []struct {
			Name         string   `json:"name"`
			Type         string   `json:"type"`
			Modifiers    []string `json:"modifiers"`
			EnumConstant *bool    `json:"enumConstant"`
		} `json:"fields"`
	}
	for _, data := range content.ClassData {
		if data.DataHash == service.DataHash {
			if err := json.Unmarshal(data.Data, &classBody); err != nil {
				t.Fatalf("class body: %v", err)
			}
			break
		}
	}
	if len(classBody.Interfaces) != 1 || classBody.Interfaces[0] != "java.io.Closeable" {
		t.Errorf("class body interfaces: %+v", classBody.Interfaces)
	}
	if len(classBody.Fields) != 1 || classBody.Fields[0].Name != "retries" || classBody.Fields[0].Type != "int" {
		t.Errorf("class body fields: %+v", classBody.Fields)
	}
	if content.Classes[1].Kind != string(view.ClassKindClass) {
		t.Errorf("a class without a class-level entry should default to 'class', got %q", content.Classes[1].Kind)
	}

	if len(content.Methods) != 4 {
		t.Fatalf("got %d methods, want 4: %+v", len(content.Methods), content.Methods)
	}
	if service.MethodCount != 2 || service.ConstructorCount != 1 || service.FieldCount != 1 {
		t.Errorf("got counters methods=%d constructors=%d fields=%d, want 2, 1, 1",
			service.MethodCount, service.ConstructorCount, service.FieldCount)
	}
	for _, method := range content.Methods {
		if method.LibraryId != "lib-1" || method.Version != "2.0.0" {
			t.Errorf("method row is not keyed on the version: %+v", method)
		}
		if method.DataHash == "" {
			t.Errorf("method row has no data hash: %+v", method)
		}
	}

	// Every class and method row must point at a data row that the same write provides.
	hashes := map[string]bool{}
	for _, data := range content.ClassData {
		hashes[data.DataHash] = true
	}
	for _, class := range content.Classes {
		if !hashes[class.DataHash] {
			t.Errorf("class %s references data %s that is not written", class.ClassId, class.DataHash)
		}
	}
	methodHashes := map[string]bool{}
	for _, data := range content.MethodData {
		methodHashes[data.DataHash] = true
	}
	for _, method := range content.Methods {
		if !methodHashes[method.DataHash] {
			t.Errorf("method %s references data %s that is not written", method.MethodId, method.DataHash)
		}
	}
}

// Identical bodies must share one content-addressed row, which is the point of the data tables.
func TestInventoryBuilderDeduplicatesData(t *testing.T) {
	builder := newInventoryBuilder("lib-1", "1.0.0")
	for _, className := range []string{"com.example.A", "com.example.B"} {
		builder.add(view.ApiChange{
			ClassName:   className,
			ElementType: view.ElementTypeMethod,
			Member:      "void run()",
			Status:      view.ChangeStatusUnchanged,
		})
	}

	content, err := builder.build()
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if len(content.Methods) != 2 {
		t.Fatalf("got %d methods, want 2", len(content.Methods))
	}
	if len(content.MethodData) != 1 {
		t.Errorf("got %d method data rows, want 1", len(content.MethodData))
	}
	if content.Methods[0].DataHash != content.Methods[1].DataHash {
		t.Error("identical method bodies do not share a data row")
	}
}

func TestMakeImportResult(t *testing.T) {
	build := entity.BuildEntity{
		BuildId:       "build-1",
		CatalogItemId: "lib-1",
		Version:       "2.0.0",
		BuildType:     string(view.BuildTypeImport),
		CreatedBy:     "user-1",
		// Metadata read back from jsonb holds a list as []interface{}.
		Metadata: map[string]interface{}{
			view.BuildMetadataVersionStatus:   string(view.VersionStatusDraft),
			view.BuildMetadataPreviousVersion: "1.0.0",
			view.BuildMetadataLabels:          []interface{}{"lts"},
		},
	}
	report := view.DiffReport{Artifacts: []view.ArtifactReport{{Changes: []view.ApiChange{
		{ClassName: "com.example.Service", ElementType: view.ElementTypeInterface, Status: view.ChangeStatusUnchanged},
		{ClassName: "com.example.Impl", ElementType: view.ElementTypeClass, Status: view.ChangeStatusUnchanged},
	}}}}
	diff := view.DiffReport{ToolVersion: "1.2.3", Artifacts: []view.ArtifactReport{{Changes: []view.ApiChange{
		{ClassName: "com.example.Impl", ElementType: view.ElementTypeClass, Status: view.ChangeStatusNew},
		{ClassName: "com.example.Service", ElementType: view.ElementTypeInterface, Status: view.ChangeStatusUnchanged},
	}}}}

	result, err := makeImportResult(build, report, &diff, []byte("zip"))
	if err != nil {
		t.Fatalf("makeImportResult failed: %v", err)
	}

	version := result.Version
	if version.Status != string(view.VersionStatusDraft) || version.PreviousVersion != "1.0.0" || version.CreatedBy != "user-1" {
		t.Errorf("unexpected version: %+v", version)
	}
	if len(version.Labels) != 1 || version.Labels[0] != "lts" {
		t.Errorf("labels are %v, want [lts]", version.Labels)
	}
	if version.Metadata[view.VersionMetadataBuildId] != "build-1" {
		t.Errorf("metadata is %v, want the build id", version.Metadata)
	}
	if version.ClassCount != 1 || version.InterfaceCount != 1 {
		t.Errorf("statistics are %d classes and %d interfaces, want 1 and 1", version.ClassCount, version.InterfaceCount)
	}
	if len(result.Content.Classes) != 2 {
		t.Errorf("got %d classes, want 2", len(result.Content.Classes))
	}
	if result.Comparison == nil {
		t.Fatal("the comparison is missing")
	}
	if result.Comparison.PreviousVersion != "1.0.0" || result.Comparison.BuilderVersion != "1.2.3" {
		t.Errorf("unexpected comparison: %+v", result.Comparison)
	}
	// The unchanged interface is not a reportable change.
	if len(result.Changes) != 1 || result.Changes[0].ComparisonId != result.Comparison.ComparisonId {
		t.Errorf("unexpected changes: %+v", result.Changes)
	}
	if string(result.BuildResult) != "zip" {
		t.Errorf("the build result is %q, want the posted ZIP", result.BuildResult)
	}
}

func TestMakeImportResultCountsAllClassKinds(t *testing.T) {
	build := entity.BuildEntity{
		BuildId:       "build-records",
		CatalogItemId: "lib-1",
		Version:       "1.0.0",
		Metadata: map[string]interface{}{
			view.BuildMetadataVersionStatus: string(view.VersionStatusRelease),
		},
	}
	classes := []struct {
		className string
		kind      string
	}{
		{"com.example.Service", "CLASS"},
		{"com.example.Contract", "INTERFACE"},
		{"com.example.State", "ENUM"},
		{"com.example.Marked", "ANNOTATION"},
		{"com.example.Point", "RECORD"},
		{"com.example.Coordinate", "RECORD"},
	}
	changes := make([]view.ApiChange, 0, len(classes))
	for _, class := range classes {
		changes = append(changes, view.ApiChange{
			ClassName:   class.className,
			ElementType: class.kind,
			ClassKind:   class.kind,
			Status:      view.ChangeStatusUnchanged,
		})
	}

	result, err := makeImportResult(build, view.DiffReport{
		Artifacts: []view.ArtifactReport{{Changes: changes}},
	}, nil, nil)
	if err != nil {
		t.Fatalf("makeImportResult failed: %v", err)
	}
	statistics := result.Version
	if statistics.ClassCount != 1 || statistics.InterfaceCount != 1 || statistics.EnumCount != 1 ||
		statistics.AnnotationTypeCount != 1 || statistics.RecordCount != 2 {
		t.Errorf("unexpected statistics: %+v", statistics)
	}
	total := statistics.ClassCount + statistics.InterfaceCount + statistics.EnumCount +
		statistics.AnnotationTypeCount + statistics.RecordCount
	if total != len(classes) {
		t.Errorf("statistics total is %d, want %d", total, len(classes))
	}
}

func TestMakeImportResultWithoutDiff(t *testing.T) {
	build := entity.BuildEntity{
		BuildId:       "build-1",
		CatalogItemId: "lib-1",
		Version:       "1.0.0",
		BuildType:     string(view.BuildTypeImport),
		Metadata: map[string]interface{}{
			view.BuildMetadataVersionStatus: string(view.VersionStatusRelease),
		},
	}

	result, err := makeImportResult(build, view.DiffReport{}, nil, nil)
	if err != nil {
		t.Fatalf("makeImportResult failed: %v", err)
	}
	if result.Comparison != nil || len(result.Changes) != 0 {
		t.Errorf("a version without a previous version got a comparison: %+v", result.Comparison)
	}
	if result.Version.PreviousVersion != "" {
		t.Errorf("previous version is %q, want empty", result.Version.PreviousVersion)
	}
	if result.Version.Status != string(view.VersionStatusRelease) {
		t.Errorf("status is %q, want release", result.Version.Status)
	}
}

func TestMakeImportResultRejectsVersionStatus(t *testing.T) {
	build := entity.BuildEntity{BuildId: "build-1", CatalogItemId: "lib-1", Version: "1.0.0"}
	_, err := makeImportResult(build, view.DiffReport{}, nil, nil)
	if err == nil || !strings.Contains(err.Error(), "metadata status") {
		t.Fatalf("got error %v, want a metadata status error", err)
	}
}

// The point of the content-addressed tables: the same method in two versions must share one data row, so a
// library with many versions does not store its unchanged API once per version.
func TestInventoryBuilderSharesDataAcrossVersions(t *testing.T) {
	method := view.ApiChange{
		ClassName:   "com.example.Service",
		ElementType: view.ElementTypeMethod,
		Member:      "void run(int)",
		Status:      view.ChangeStatusUnchanged,
	}

	first := newInventoryBuilder("lib-1", "1.0.0")
	first.add(method)
	firstContent, err := first.build()
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}

	second := newInventoryBuilder("lib-1", "2.0.0")
	second.add(method)
	secondContent, err := second.build()
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}

	if firstContent.Methods[0].DataHash != secondContent.Methods[0].DataHash {
		t.Error("the same method in two versions does not share a data row")
	}
	if firstContent.Classes[0].DataHash != secondContent.Classes[0].DataHash {
		t.Error("the same class in two versions does not share a data row")
	}
}

func TestMakeChangeSummaryViewSendsZeroCounts(t *testing.T) {
	for _, counts := range []map[string]int{nil, {}} {
		severityCounts, changeTypeCounts := marshalChangeCounts(t, counts)
		assertZeroSeverityCounts(t, severityCounts)
		assertZeroChangeTypeCounts(t, changeTypeCounts)
	}
}

func TestMakeChangeSummaryViewSeparatesSeverityAndChangeTypeCounts(t *testing.T) {
	severityCounts, changeTypeCounts := marshalChangeCounts(t, map[string]int{"added": 1, "non-breaking": 1})
	if len(severityCounts) != 3 || severityCounts["non-breaking"] != 1 {
		t.Errorf("changeCounts are %v, want only severity keys with non-breaking 1", severityCounts)
	}
	breaking, ok := severityCounts["breaking"]
	if !ok || breaking != 0 {
		t.Errorf("changeCounts[breaking] is missing or %d, want 0", breaking)
	}
	if len(changeTypeCounts) != 4 || changeTypeCounts["added"] != 1 {
		t.Errorf("changeTypeCounts are %v, want only change-type keys with added 1", changeTypeCounts)
	}
	for _, key := range []string{"removed", "changed", "deprecated"} {
		if _, present := changeTypeCounts[key]; !present {
			t.Errorf("changeTypeCounts[%s] is missing, want 0", key)
		}
	}
}

func marshalChangeCounts(t *testing.T, counts map[string]int) (map[string]int, map[string]int) {
	t.Helper()
	summary := entity.MakeChangeSummaryView(entity.LibraryVersionComparisonEntity{ChangeCounts: counts})
	body, err := json.Marshal(summary)
	if err != nil {
		t.Fatalf("marshal failed: %v", err)
	}
	var decoded struct {
		ChangeCounts     map[string]int `json:"changeCounts"`
		ChangeTypeCounts map[string]int `json:"changeTypeCounts"`
	}
	if err := json.Unmarshal(body, &decoded); err != nil {
		t.Fatalf("unmarshal failed: %v", err)
	}
	return decoded.ChangeCounts, decoded.ChangeTypeCounts
}

func assertZeroSeverityCounts(t *testing.T, counts map[string]int) {
	t.Helper()
	want := view.SeverityCountsOrZero(nil)
	if len(counts) != len(want) {
		t.Fatalf("changeCounts are %v, want every severity key at zero", counts)
	}
	for key, value := range want {
		if counts[key] != value {
			t.Errorf("changeCounts[%s] is %d, want 0", key, counts[key])
		}
	}
}

func assertZeroChangeTypeCounts(t *testing.T, counts map[string]int) {
	t.Helper()
	want := view.ChangeTypeCountsOrZero(nil)
	if len(counts) != len(want) {
		t.Fatalf("changeTypeCounts are %v, want every change-type key at zero", counts)
	}
	for key, value := range want {
		if counts[key] != value {
			t.Errorf("changeTypeCounts[%s] is %d, want %d", key, counts[key], value)
		}
	}
}
