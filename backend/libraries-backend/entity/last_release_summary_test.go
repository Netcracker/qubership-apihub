package entity

import (
	"encoding/json"
	"testing"

	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/view"
)

func TestMakeLastReleaseChangeSummaryMapsSeverities(t *testing.T) {
	summary := MakeLastReleaseChangeSummary(map[string]int{
		"breaking":     2,
		"non-breaking": 5,
		"annotation":   1,
		"added":        3,
		"removed":      1,
	})
	if summary == nil {
		t.Fatal("summary is nil")
	}
	if summary.Breaking != 2 || summary.NonBreaking != 5 || summary.Annotation != 1 {
		t.Fatalf("severities are %+v, want breaking 2 non-breaking 5 annotation 1", summary)
	}
	if summary.SemiBreaking != 0 || summary.Deprecated != 0 || summary.Unclassified != 0 {
		t.Fatalf("unused portal severities are %+v, want zeros", summary)
	}

	body, err := json.Marshal(summary)
	if err != nil {
		t.Fatalf("marshal failed: %v", err)
	}
	var decoded map[string]int
	if err := json.Unmarshal(body, &decoded); err != nil {
		t.Fatalf("unmarshal failed: %v", err)
	}
	for _, key := range []string{"breaking", "semi-breaking", "deprecated", "non-breaking", "annotation", "unclassified"} {
		if _, ok := decoded[key]; !ok {
			t.Errorf("JSON is missing %q: %s", key, body)
		}
	}
	if _, ok := decoded["added"]; ok {
		t.Errorf("JSON must not carry change-type keys: %s", body)
	}
}

func TestMakeLastReleaseChangeSummaryNilCountsAreZero(t *testing.T) {
	summary := MakeLastReleaseChangeSummary(nil)
	want := &view.LastReleaseChangeSummary{}
	if summary == nil || *summary != *want {
		t.Fatalf("got %+v, want zeros", summary)
	}
}
