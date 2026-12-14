package service

import (
	"testing"

	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/repository"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/view"
)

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
