package service

import (
	"encoding/json"
	"fmt"
	"strings"
	"time"

	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/entity"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/repository"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/utils"
	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/view"
)

// makeImportResult turns the reports of a finished import build into the rows PublishImport writes: the
// version, its API inventory, and, when diff is not nil, its comparison with the previous version.
func makeImportResult(build entity.BuildEntity, report view.DiffReport, diff *view.DiffReport, resultZip []byte) (*repository.ImportResult, error) {
	previousVersion := metadataString(build.Metadata, view.BuildMetadataPreviousVersion)
	status := view.VersionStatus(metadataString(build.Metadata, view.BuildMetadataVersionStatus))
	if !status.Valid() {
		return nil, fmt.Errorf("build %s metadata status is %q; allowed values are draft and release",
			build.BuildId, status)
	}

	inventory := newInventoryBuilder(build.CatalogItemId, build.Version)
	for _, artifact := range report.Artifacts {
		for _, change := range artifact.Changes {
			inventory.add(change)
		}
	}
	content, err := inventory.build()
	if err != nil {
		return nil, err
	}

	statistics := classStatistics(content.Classes)
	result := &repository.ImportResult{
		Version: entity.LibraryVersionEntity{
			LibraryId:       build.CatalogItemId,
			Version:         build.Version,
			PreviousVersion: previousVersion,
			Status:          string(status),
			Labels:          metadataStrings(build.Metadata, view.BuildMetadataLabels),
			Metadata: map[string]interface{}{
				view.VersionMetadataBuildId: build.BuildId,
			},
			CreatedAt:           time.Now(),
			CreatedBy:           build.CreatedBy,
			ClassCount:          statistics.ClassCount,
			InterfaceCount:      statistics.InterfaceCount,
			EnumCount:           statistics.EnumCount,
			AnnotationTypeCount: statistics.AnnotationTypeCount,
			RecordCount:         statistics.RecordCount,
		},
		Content:     content,
		BuildResult: resultZip,
	}

	if diff != nil {
		comparison, changes, err := makeComparison(build, previousVersion, *diff)
		if err != nil {
			return nil, err
		}
		result.Comparison = comparison
		result.Changes = changes
	}
	return result, nil
}

func metadataString(metadata map[string]interface{}, key string) string {
	value, _ := metadata[key].(string)
	return value
}

// metadataStrings reads a string list from build metadata. A list read back from jsonb arrives as
// []interface{}, a list set in the same process as []string.
func metadataStrings(metadata map[string]interface{}, key string) []string {
	switch value := metadata[key].(type) {
	case []string:
		return value
	case []interface{}:
		result := make([]string, 0, len(value))
		for _, item := range value {
			if text, ok := item.(string); ok {
				result = append(result, text)
			}
		}
		return result
	}
	return nil
}

// classStatistics totals the classes by kind, nested ones included.
func classStatistics(classes []entity.LibraryClassEntity) view.LibraryVersionStatistics {
	var statistics view.LibraryVersionStatistics
	for _, class := range classes {
		switch view.ClassKind(class.Kind) {
		case view.ClassKindClass:
			statistics.ClassCount++
		case view.ClassKindInterface:
			statistics.InterfaceCount++
		case view.ClassKindEnum:
			statistics.EnumCount++
		case view.ClassKindAnnotation:
			statistics.AnnotationTypeCount++
		case view.ClassKindRecord:
			statistics.RecordCount++
		}
	}
	return statistics
}

// makeComparison builds the change list of the diff from previousVersion to the build's version.
func makeComparison(build entity.BuildEntity, previousVersion string, diff view.DiffReport) (*entity.LibraryVersionComparisonEntity, []entity.LibraryVersionChangeEntity, error) {
	comparisonId := newComparisonId()
	changes := make([]entity.LibraryVersionChangeEntity, 0)
	severityCounts := map[string]int{}
	changeTypeCounts := map[string]int{}

	for _, artifact := range diff.Artifacts {
		for _, change := range artifact.Changes {
			if !isReportableChange(change) {
				continue
			}
			changeEntity, err := makeChangeEntity(comparisonId, change)
			if err != nil {
				return nil, nil, err
			}
			changes = append(changes, *changeEntity)
			changeTypeCounts[changeEntity.ChangeType]++
			severityCounts[changeEntity.Severity]++
		}
	}
	changeCounts := view.ComparisonCountsOrZero(severityCounts, changeTypeCounts)

	comparison := &entity.LibraryVersionComparisonEntity{
		LibraryId:         build.CatalogItemId,
		Version:           build.Version,
		PreviousLibraryId: build.CatalogItemId,
		PreviousVersion:   previousVersion,
		ComparisonId:      comparisonId,
		ChangeCounts:      changeCounts,
		// Nothing in this service reviews a change, so every change counts as open. The column exists to
		// mirror portal-backend's version_comparison; revisit it when a review workflow is defined.
		OpenCount:      len(changes),
		LastActive:     time.Now(),
		NoContent:      len(changes) == 0,
		BuilderVersion: diff.ToolVersion,
	}
	return comparison, changes, nil
}

// isReportableChange drops a diff entry that carries no API delta. japicmp marks a class MODIFIED when a
// nested type or an attribute changed, and that entry has neither a compatibility code nor an extracted
// detail. An added or removed element is a change even without a code. An unchanged element is a change
// only when a code is attached, such as an annotation on an otherwise unchanged member.
func isReportableChange(change view.ApiChange) bool {
	switch change.Status {
	case view.ChangeStatusNew, view.ChangeStatusRemoved:
		return true
	default:
		return len(change.ChangeTypes) > 0 || change.Details != ""
	}
}

func makeChangeEntity(comparisonId string, change view.ApiChange) (*entity.LibraryVersionChangeEntity, error) {
	changeType := changeTypeOf(change)
	methodId := ""
	switch change.ElementType {
	case view.ElementTypeMethod, view.ElementTypeConstructor:
		methodId = erasedMethodId(change.Member)
	}

	details := map[string]interface{}{
		"elementType": change.ElementType,
		"status":      change.Status,
		"semver":      change.Semver,
	}
	if change.Member != "" {
		details["member"] = change.Member
	}
	if len(change.ChangeTypes) > 0 {
		details["changeTypes"] = change.ChangeTypes
	}
	if change.Details != "" {
		details["details"] = change.Details
	}
	if change.BinaryCompatible != nil {
		details["binaryCompatible"] = *change.BinaryCompatible
	}
	if change.SourceCompatible != nil {
		details["sourceCompatible"] = *change.SourceCompatible
	}
	if len(change.UsedBy) > 0 {
		details["usedBy"] = change.UsedBy
	}

	// The change id is derived from what identifies the change inside its comparison, so re-running the
	// same diff produces the same ids instead of a fresh set every time.
	changeId := utils.GetEncodedChecksum([]byte(change.ClassName), []byte(change.ElementType),
		[]byte(change.Member), []byte(changeType))

	return &entity.LibraryVersionChangeEntity{
		ComparisonId: comparisonId,
		ChangeId:     changeId,
		ClassId:      change.ClassName,
		Kind:         string(change.Kind()),
		MethodId:     methodId,
		ChangeType:   string(changeType),
		Severity:     string(severityOf(change)),
		Description:  describeChange(change),
		Details:      details,
	}, nil
}

func changeTypeOf(change view.ApiChange) view.ChangeType {
	switch change.Status {
	case view.ChangeStatusNew:
		return view.ChangeTypeAdded
	case view.ChangeStatusRemoved:
		return view.ChangeTypeRemoved
	}
	if change.Deprecated() {
		return view.ChangeTypeDeprecated
	}
	return view.ChangeTypeChanged
}

// severityOf maps jdiff's compatibility verdict onto the breaking / non-breaking / annotation vocabulary
// api-diff already uses elsewhere in this repository.
func severityOf(change view.ApiChange) view.ChangeSeverity {
	if change.Breaking {
		return view.ChangeSeverityBreaking
	}
	if len(change.ChangeTypes) > 0 && onlyAnnotationChanges(change.ChangeTypes) {
		return view.ChangeSeverityAnnotation
	}
	return view.ChangeSeverityNonBreaking
}

func onlyAnnotationChanges(changeTypes []string) bool {
	for _, changeType := range changeTypes {
		if !strings.HasPrefix(changeType, view.AnnotationChangeTypePrefix) {
			return false
		}
	}
	return true
}

func describeChange(change view.ApiChange) string {
	element := change.ClassName
	if change.Member != "" {
		element += "#" + change.Member
	}
	description := fmt.Sprintf("%s %s", element, strings.ToLower(change.Status))
	if len(change.ChangeTypes) > 0 {
		description += ": " + strings.Join(change.ChangeTypes, ", ")
	}
	if change.Details != "" {
		description += " (" + change.Details + ")"
	}
	return description
}

// inventoryBuilder collects the class and method rows of one version, keeping each class's members with it
// so the stored class body stays complete.
type inventoryBuilder struct {
	libraryId string
	version   string
	order     []string
	classes   map[string]*inventoryClass
}

type inventoryClass struct {
	entry   view.ApiChange
	fields  []view.ApiChange
	methods []view.ApiChange
	// seen keeps the first entry per erased method id: an overload set shares a name but not an id, while a
	// repeated id would violate the primary key of library_method.
	seen map[string]bool
}

func newInventoryBuilder(libraryId, version string) *inventoryBuilder {
	return &inventoryBuilder{
		libraryId: libraryId,
		version:   version,
		classes:   map[string]*inventoryClass{},
	}
}

func (b *inventoryBuilder) classOf(className string) *inventoryClass {
	existing, found := b.classes[className]
	if found {
		return existing
	}
	created := &inventoryClass{seen: map[string]bool{}}
	b.classes[className] = created
	b.order = append(b.order, className)
	return created
}

func (b *inventoryBuilder) add(change view.ApiChange) {
	if change.ClassName == "" {
		return
	}
	class := b.classOf(change.ClassName)

	switch change.ElementType {
	case view.ElementTypeMethod, view.ElementTypeConstructor:
		methodId := erasedMethodId(change.Member)
		if methodId == "" || class.seen[methodId] {
			return
		}
		class.seen[methodId] = true
		class.methods = append(class.methods, change)
	case view.ElementTypeField:
		// There is no field table: fields live inside the stored class body, which keeps the inventory
		// complete without a normalised row nothing filters on.
		class.fields = append(class.fields, change)
	default:
		class.entry = change
	}
}

func (b *inventoryBuilder) build() (repository.LibraryContent, error) {
	content := repository.LibraryContent{}
	// One data row per distinct body, so a class unchanged across versions is stored once.
	classDataSeen := map[string]bool{}
	methodDataSeen := map[string]bool{}

	for _, className := range b.order {
		class := b.classes[className]

		classBodyMap := map[string]interface{}{
			"qualifiedName": className,
			"kind":          class.entry.Kind(),
			"elementType":   class.entry.ElementType,
			"details":       class.entry.Details,
			"changeTypes":   class.entry.ChangeTypes,
			"interfaces":    nonNilStringList(class.entry.Interfaces),
			"fields":        class.fields,
		}
		if class.entry.Superclass != "" {
			classBodyMap["superclass"] = class.entry.Superclass
		}
		classBody, err := json.Marshal(classBodyMap)
		if err != nil {
			return content, fmt.Errorf("failed to encode the body of class %s: %w", className, err)
		}
		classDataHash := utils.CreateSHA256Hash(classBody)
		if !classDataSeen[classDataHash] {
			classDataSeen[classDataHash] = true
			content.ClassData = append(content.ClassData, entity.LibraryClassDataEntity{
				DataHash: classDataHash,
				Data:     classBody,
			})
		}

		constructorCount := 0
		for _, method := range class.methods {
			if method.ElementType == view.ElementTypeConstructor {
				constructorCount++
			}
		}
		methodCount := len(class.methods) - constructorCount

		content.Classes = append(content.Classes, entity.LibraryClassEntity{
			LibraryId:        b.libraryId,
			Version:          b.version,
			ClassId:          className,
			DataHash:         classDataHash,
			Kind:             string(class.entry.Kind()),
			QualifiedName:    className,
			PackageName:      packageNameOf(className),
			Modifiers:        nonNilStringList(class.entry.Modifiers),
			Deprecated:       class.entry.Deprecated(),
			MethodCount:      methodCount,
			ConstructorCount: constructorCount,
			FieldCount:       len(class.fields),
		})

		for _, method := range class.methods {
			methodBody, err := json.Marshal(methodBodyOf(method))
			if err != nil {
				return content, fmt.Errorf("failed to encode the body of %s#%s: %w", className, method.Member, err)
			}
			methodDataHash := utils.CreateSHA256Hash(methodBody)
			if !methodDataSeen[methodDataHash] {
				methodDataSeen[methodDataHash] = true
				content.MethodData = append(content.MethodData, entity.LibraryMethodDataEntity{
					DataHash: methodDataHash,
					Data:     methodBody,
				})
			}

			methodName := method.Name
			if methodName == "" {
				methodName = methodNameOf(method.Member)
			}
			content.Methods = append(content.Methods, entity.LibraryMethodEntity{
				LibraryId:  b.libraryId,
				Version:    b.version,
				ClassId:    className,
				MethodId:   erasedMethodId(method.Member),
				DataHash:   methodDataHash,
				Name:       methodName,
				Signature:  method.Member,
				Modifiers:  nonNilStringList(method.Modifiers),
				Deprecated: method.Deprecated(),
			})
		}
	}
	return content, nil
}

// methodBodyOf is the stored body of one method: its signature and what jdiff says about it, without the
// class name. The class name is already on the row that points here, and leaving it out of the body is what
// lets the same method in two versions share a single content-addressed row.
func methodBodyOf(method view.ApiChange) map[string]interface{} {
	body := map[string]interface{}{
		"signature":   method.Member,
		"elementType": method.ElementType,
	}
	if method.Status != "" {
		body["status"] = method.Status
	}
	if len(method.ChangeTypes) > 0 {
		body["changeTypes"] = method.ChangeTypes
	}
	if method.Details != "" {
		body["details"] = method.Details
	}
	if method.BinaryCompatible != nil {
		body["binaryCompatible"] = *method.BinaryCompatible
	}
	if method.SourceCompatible != nil {
		body["sourceCompatible"] = *method.SourceCompatible
	}
	if len(method.Modifiers) > 0 {
		body["modifiers"] = method.Modifiers
	}
	return body
}

func nonNilStringList(values []string) []string {
	if values == nil {
		return []string{}
	}
	return values
}

func packageNameOf(qualifiedName string) string {
	lastDot := strings.LastIndex(qualifiedName, ".")
	if lastDot < 0 {
		return ""
	}
	return qualifiedName[:lastDot]
}

// erasedMethodId reduces a jdiff member signature to the part that stays stable across versions: the name
// and the parameter types. jdiff renders a method as `<returnType> <name>(<params>)` and a constructor as
// `<name>(<params>)`, so dropping the leading return type keeps the id from changing when only the return
// type does.
func erasedMethodId(member string) string {
	if member == "" {
		return ""
	}
	openParen := strings.Index(member, "(")
	if openParen < 0 {
		return member
	}
	return methodNameOf(member) + member[openParen:]
}

// methodNameOf extracts the bare method or constructor name from a jdiff member signature.
func methodNameOf(member string) string {
	head := member
	if openParen := strings.Index(member, "("); openParen >= 0 {
		head = member[:openParen]
	}
	if lastSpace := strings.LastIndex(head, " "); lastSpace >= 0 {
		return head[lastSpace+1:]
	}
	return head
}
