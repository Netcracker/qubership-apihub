package service

import (
	"context"
	"reflect"
	"testing"

	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/entity"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/repository"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/view"
)

type changedClassComparisonRepo struct {
	repository.ComparisonRepository
	rows []repository.ChangedClassRow
	got  view.ChangedClassListReq
}

func (r *changedClassComparisonRepo) Get(_ context.Context, _ view.ComparisonKey) (*entity.LibraryVersionComparisonEntity, error) {
	return &entity.LibraryVersionComparisonEntity{
		ComparisonId: "comparison-1",
		LibraryId:    "library-1",
		Version:      "2.0.0",
	}, nil
}

func (r *changedClassComparisonRepo) ListChangedClasses(_ context.Context, _ string, req view.ChangedClassListReq) ([]repository.ChangedClassRow, error) {
	r.got = req
	return r.rows, nil
}

type changedClassVersionRepo struct {
	repository.LibraryVersionRepository
}

func (changedClassVersionRepo) Get(_ context.Context, _, _ string) (*entity.LibraryVersionEntity, error) {
	return &entity.LibraryVersionEntity{PreviousVersion: "1.0.0"}, nil
}

func TestGetChangedClassesAppliesFiltersAndMapsAggregates(t *testing.T) {
	comparisonRepository := &changedClassComparisonRepo{
		rows: []repository.ChangedClassRow{{
			ClassId:          "com.example.Widget",
			Kind:             string(view.ClassKindClass),
			Status:           string(view.ChangeTypeChanged),
			BreakingCount:    2,
			NonBreakingCount: 1,
			AnnotationCount:  3,
			MethodCount:      4,
			ConstructorCount: 1,
			FieldCount:       2,
		}},
	}
	changesService := NewChangesService(comparisonRepository, changedClassVersionRepo{})
	request := view.ChangedClassListReq{
		TextFilter: "Widget",
		Kind:       []view.ClassKind{view.ClassKindClass},
		Severity:   []view.ChangeSeverity{view.ChangeSeverityBreaking},
		Limit:      25,
		Page:       2,
	}

	result, err := changesService.GetChangedClasses(context.Background(), "library-1", "2.0.0", "", "1.0.0", request)
	if err != nil {
		t.Fatalf("GetChangedClasses() error = %v", err)
	}
	if !reflect.DeepEqual(comparisonRepository.got, request) {
		t.Fatalf("repository request = %+v, want %+v", comparisonRepository.got, request)
	}
	if len(result.Classes) != 1 {
		t.Fatalf("got %d classes, want 1", len(result.Classes))
	}
	class := result.Classes[0]
	if class.ClassId != "com.example.Widget" || class.Kind != view.ClassKindClass || class.Status != view.ChangeTypeChanged {
		t.Errorf("class summary = %+v", class)
	}
	if class.ChangeCounts[string(view.ChangeSeverityBreaking)] != 2 || class.ChangeCounts[string(view.ChangeSeverityNonBreaking)] != 1 || class.ChangeCounts[string(view.ChangeSeverityAnnotation)] != 3 {
		t.Errorf("change counts = %+v", class.ChangeCounts)
	}
	if class.MemberCounts != (view.MemberCounts{Methods: 4, Constructors: 1, Fields: 2}) {
		t.Errorf("member counts = %+v", class.MemberCounts)
	}
}

func TestMakeNestedClassChangeStatus(t *testing.T) {
	tests := []struct {
		name string
		row  repository.NestedClassChangeRow
		want view.ChangeType
	}{
		{
			name: "field added to existing nested type",
			row: repository.NestedClassChangeRow{
				ClassId:      "example.Outer$Inner",
				Kind:         "enum",
				SeverityRank: 1,
			},
			want: view.ChangeTypeChanged,
		},
		{
			name: "nested type added",
			row: repository.NestedClassChangeRow{
				Added:        true,
				SeverityRank: 1,
			},
			want: view.ChangeTypeAdded,
		},
		{
			name: "nested type removed",
			row: repository.NestedClassChangeRow{
				Removed:      true,
				SeverityRank: 1,
			},
			want: view.ChangeTypeRemoved,
		},
	}

	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			got := makeNestedClassChange(test.row)
			if got.Status != test.want {
				t.Errorf("status = %q, want %q", got.Status, test.want)
			}
		})
	}
}
