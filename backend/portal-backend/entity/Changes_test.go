package entity

import (
	"slices"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestVersionComparisonEntityGetChangesRefs(t *testing.T) {
	const (
		refA = "comparison-a"
		refB = "comparison-b"
		refC = "comparison-c"
	)
	tests := []struct {
		name        string
		oldRefs     []string
		newRefs     []string
		wantChanges bool
	}{
		{
			name:    "unchanged refs",
			oldRefs: []string{refA, refB},
			newRefs: []string{refA, refB},
		},
		{
			name:    "reordered refs",
			oldRefs: []string{refA, refB},
			newRefs: []string{refB, refA},
		},
		{
			name:        "added ref",
			oldRefs:     []string{refA},
			newRefs:     []string{refB, refA},
			wantChanges: true,
		},
		{
			name:        "removed ref",
			oldRefs:     []string{refA, refB},
			newRefs:     []string{refB},
			wantChanges: true,
		},
		{
			name:        "replaced ref with unchanged length",
			oldRefs:     []string{refA, refB},
			newRefs:     []string{refA, refC},
			wantChanges: true,
		},
		{
			name: "nil refs",
		},
		{
			name:    "empty refs",
			oldRefs: []string{},
			newRefs: []string{},
		},
		{
			name:    "nil to empty refs",
			newRefs: []string{},
		},
		{
			name:    "empty to nil refs",
			oldRefs: []string{},
		},
		{
			name:        "added ref to nil refs",
			newRefs:     []string{refA},
			wantChanges: true,
		},
		{
			name:        "removed all refs",
			oldRefs:     []string{refA},
			newRefs:     []string{},
			wantChanges: true,
		},
		{
			name:    "added duplicate ref",
			oldRefs: []string{refA, refB},
			newRefs: []string{refB, refA, refB},
		},
		{
			name:    "removed duplicate ref",
			oldRefs: []string{refA, refB, refA},
			newRefs: []string{refB, refA},
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			oldRefs := slices.Clone(tt.oldRefs)
			newRefs := slices.Clone(tt.newRefs)
			oldComparison := VersionComparisonEntity{Refs: oldRefs}
			newComparison := VersionComparisonEntity{Refs: newRefs}

			changes := oldComparison.GetChanges(newComparison)

			require.Equal(t, tt.oldRefs, oldComparison.Refs)
			require.Equal(t, tt.newRefs, newComparison.Refs)
			if tt.wantChanges {
				require.Equal(t, map[string]interface{}{
					"Refs": map[string]interface{}{
						"old": tt.oldRefs,
						"new": tt.newRefs,
					},
				}, changes)
			} else {
				require.Empty(t, changes)
			}
		})
	}
}
