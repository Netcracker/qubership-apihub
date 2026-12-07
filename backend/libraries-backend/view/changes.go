package view

import "time"

type ChangeSeverity string

const (
	ChangeSeverityBreaking    ChangeSeverity = "breaking"
	ChangeSeverityNonBreaking ChangeSeverity = "non-breaking"
	ChangeSeverityAnnotation  ChangeSeverity = "annotation"
)

func (s ChangeSeverity) Valid() bool {
	switch s {
	case ChangeSeverityBreaking, ChangeSeverityNonBreaking, ChangeSeverityAnnotation:
		return true
	}
	return false
}

type ChangeType string

const (
	ChangeTypeAdded      ChangeType = "added"
	ChangeTypeRemoved    ChangeType = "removed"
	ChangeTypeChanged    ChangeType = "changed"
	ChangeTypeDeprecated ChangeType = "deprecated"
)

func (t ChangeType) Valid() bool {
	switch t {
	case ChangeTypeAdded, ChangeTypeRemoved, ChangeTypeChanged, ChangeTypeDeprecated:
		return true
	}
	return false
}

type ChangeSummary struct {
	ComparisonId      string         `json:"comparisonId"`
	LibraryId         string         `json:"libraryId"`
	Version           string         `json:"version"`
	PreviousLibraryId string         `json:"previousLibraryId"`
	PreviousVersion   string         `json:"previousVersion"`
	ChangeCounts      map[string]int `json:"changeCounts"`
	OpenCount         int            `json:"openCount"`
	NoContent         bool           `json:"noContent"`
	BuilderVersion    string         `json:"builderVersion,omitempty"`
	LastActive        time.Time      `json:"lastActive"`
}

// ChangeCountsOrZero returns counts with every counted change type and severity present.
// A key that did not occur is 0.
func ChangeCountsOrZero(counts map[string]int) map[string]int {
	filled := map[string]int{
		string(ChangeTypeAdded):           0,
		string(ChangeTypeRemoved):         0,
		string(ChangeTypeChanged):         0,
		string(ChangeTypeDeprecated):      0,
		string(ChangeSeverityBreaking):    0,
		string(ChangeSeverityNonBreaking): 0,
		string(ChangeSeverityAnnotation):  0,
	}
	for key, value := range counts {
		filled[key] = value
	}
	return filled
}

type Change struct {
	ChangeId string `json:"changeId"`
	ClassId  string `json:"classId"`
	// Kind is the kind of the class the change belongs to, so a caller can tell an interface change from a
	// class change without loading the class itself.
	Kind        ClassKind              `json:"kind"`
	MethodId    string                 `json:"methodId,omitempty"`
	ChangeType  ChangeType             `json:"changeType"`
	Severity    ChangeSeverity         `json:"severity"`
	Description string                 `json:"description,omitempty"`
	Details     map[string]interface{} `json:"details,omitempty"`
}

// NestedClassChange summarises all stored changes of one class declared directly inside the requested class.
type NestedClassChange struct {
	ClassId string    `json:"classId"`
	Kind    ClassKind `json:"kind"`
	// Status is added or removed when the class itself was added or removed, and changed otherwise.
	Status ChangeType `json:"status"`
	// Severity is the most severe severity among the class's changes.
	Severity ChangeSeverity `json:"severity"`
}

type VersionChanges struct {
	Comparison ChangeSummary `json:"comparison"`
	Changes    []Change      `json:"changes"`
	// NestedChanges is filled only when the request names a class; it is empty otherwise.
	NestedChanges []NestedClassChange `json:"nestedChanges"`
}

// ComparisonKey identifies one comparison: a version of a library against a version of a — possibly
// different — library. A cross-library pair is how an upgrade-impact diff is stored.
type ComparisonKey struct {
	LibraryId         string
	Version           string
	PreviousLibraryId string
	PreviousVersion   string
}

type ChangeListReq struct {
	Severity   []ChangeSeverity
	ChangeType []ChangeType
	ClassId    string
	Limit      int
	Page       int
}
