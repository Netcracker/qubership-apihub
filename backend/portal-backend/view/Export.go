package view

type ExportApiChangesRequestView struct {
	PreviousVersion          string
	PreviousVersionPackageId string
	TextFilter               string
	Tags                     []string
	ApiKind                  string
	EmptyTag                 bool
	RefPackageId             string
	Group                    string
	GroupType                OperationGroupType
	EmptyGroup               bool
	ApiAudience              string
	AsyncapiChannel          string
	AsyncapiProtocol         string
}

type ExportOperationRequestView struct {
	EmptyTag         bool
	Kind             string
	Tag              string
	TextFilter       string
	Tags             []string
	RefPackageId     string
	Group            string
	GroupType        OperationGroupType
	EmptyGroup       bool
	ApiAudience      string
	AsyncapiChannel  string
	AsyncapiProtocol string
}

type ExportDdlEntitiesRequestView struct {
	RefPackageId string
	TextFilter   string
}

type ExportDdlChangesRequestView struct {
	PreviousVersion          string
	PreviousVersionPackageId string
	RefPackageId             string
	Severities               []string
	TextFilter               string
}

type ExportMcpEntitiesRequestView struct {
	RefPackageId string
	TextFilter   string
}

const ExportFormatXlsx = "xlsx"
const ExportFormatJson = "json"

func ValidateApiChangesExportFormat(format string) bool {
	switch format {
	case ExportFormatXlsx:
		return true
	default:
		return false
	}
}

type ExportedEntity string

const (
	ExportEntityVersion                 ExportedEntity = "version"
	ExportEntityRestDocument            ExportedEntity = "restDocument"
	ExportEntityRestOperationsGroup     ExportedEntity = "restOperationsGroup"
	ExportEntityGraphqlOperationsGroup  ExportedEntity = "graphqlOperationsGroup"
	ExportEntityAsyncapiOperationsGroup ExportedEntity = "asyncapiOperationsGroup"
)

type ExportRequestDiscriminator struct {
	ExportedEntity ExportedEntity `json:"exportedEntity" validate:"required"`
	PackageId      string         `json:"packageId" validate:"required"`
	Version        string         `json:"version" validate:"required"`
}

type ExportVersionReq struct {
	ExportedEntity              ExportedEntity `json:"exportedEntity" validate:"required"`
	PackageId                   string         `json:"packageId" validate:"required"`
	Version                     string         `json:"version" validate:"required"`
	Format                      string         `json:"format" validate:"required"`
	RemoveOasExtensions         bool           `json:"removeOasExtensions"`
	AllowedShareabilityStatuses []string       `json:"allowedShareabilityStatuses,omitempty"`
}

type ExportOASDocumentReq struct {
	ExportedEntity      ExportedEntity `json:"exportedEntity" validate:"required"`
	PackageId           string         `json:"packageId" validate:"required"`
	Version             string         `json:"version" validate:"required"`
	DocumentID          string         `json:"documentId"  validate:"required"`
	Format              string         `json:"format"  validate:"required"`
	RemoveOasExtensions bool           `json:"removeOasExtensions,omitempty"`
}

type ExportRestOperationsGroupReq struct {
	ExportedEntity               ExportedEntity     `json:"exportedEntity" validate:"required"`
	PackageId                    string             `json:"packageId" validate:"required"`
	Version                      string             `json:"version" validate:"required"`
	GroupName                    string             `json:"groupName" validate:"required"`
	GroupType                    OperationGroupType `json:"groupType"`
	OperationsSpecTransformation string             `json:"operationsSpecTransformation" validate:"required"`
	Format                       string             `json:"format" validate:"required"`
	RemoveOasExtensions          bool               `json:"removeOasExtensions,omitempty"`
}

type ExportGraphqlOperationsGroupReq struct {
	ExportedEntity ExportedEntity     `json:"exportedEntity" validate:"required"`
	PackageId      string             `json:"packageId" validate:"required"`
	Version        string             `json:"version" validate:"required"`
	GroupName      string             `json:"groupName" validate:"required"`
	GroupType      OperationGroupType `json:"groupType"`
}

type ExportAsyncapiOperationsGroupReq struct {
	ExportedEntity ExportedEntity     `json:"exportedEntity" validate:"required"`
	PackageId      string             `json:"packageId" validate:"required"`
	Version        string             `json:"version" validate:"required"`
	GroupName      string             `json:"groupName" validate:"required"`
	GroupType      OperationGroupType `json:"groupType"`
	Format         string             `json:"format" validate:"required"`
}

type ExportResponse struct {
	ExportID string `json:"exportId"`
}

const (
	FormatHTML = "html"
	FormatYAML = "yaml"
	FormatJSON = "json"
)

const (
	TransformationReducedSource = "reducedSourceSpecifications"
	TransformationMerged        = "mergedSpecification"
)

type ExportStatus struct {
	Status  string  `json:"status"`
	Message *string `json:"message,omitempty"`
}

type ExportResult struct {
	Data     []byte
	FileName string
}
