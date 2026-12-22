package entity

import (
	"time"

	"github.com/Netcracker/qubership-apihub/backend/portal-backend/utils"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/view"
)

type OperationGroupEntity struct {
	tableName struct{} `pg:"operation_group"`

	PackageId        string                  `pg:"package_id, pk, type:varchar"`
	Version          string                  `pg:"version, pk, type:varchar"`
	Revision         int                     `pg:"revision, pk, type:integer"`
	ApiType          string                  `pg:"api_type, pk, type:varchar"`
	GroupType        view.OperationGroupType `pg:"group_type, pk, type:varchar"`
	GroupName        string                  `pg:"group_name, pk, type:varchar"`
	GroupId          string                  `pg:"group_id, type:varchar"`
	Description      string                  `pg:"description, type:varchar"`
	TemplateChecksum string                  `pg:"template_checksum, type:varchar"`
	TemplateFilename string                  `pg:"template_filename, type:varchar"`
	Rule             *view.AutoGroupRule     `pg:"rule, type:jsonb"`
	Calculated       bool                    `pg:"calculated, type:boolean, use_zero"`
}

type OperationGroupTemplateEntity struct {
	tableName struct{} `pg:"operation_group_template"`

	Checksum string `pg:"checksum, pk, type:varchar"`
	Template []byte `pg:"template, type:bytea"`
}

type OperationGroupHistoryEntity struct {
	tableName struct{} `pg:"operation_group_history"`

	GroupId   string               `pg:"group_id, type:varchar"`
	Action    string               `pg:"action, type:varchar"`
	Data      OperationGroupEntity `pg:"data, type:jsonb"`
	UserId    string               `pg:"user_id, type:varchar"`
	Date      time.Time            `pg:"date, type:type:timestamp without time zone"`
	Automatic bool                 `pg:"automatic, type:boolean, use_zero"`
}

type GroupedOperationEntity struct {
	tableName struct{} `pg:"grouped_operation"`

	GroupId     string `pg:"group_id, type:varchar"`
	PackageId   string `pg:"package_id, type:varchar"`
	Version     string `pg:"version, type:varchar"`
	Revision    int    `pg:"revision, type:integer"`
	OperationId string `pg:"operation_id, type:varchar"`
}

type OperationGroupCountEntity struct {
	tableName struct{} `pg:"operation_group, alias:operation_group"`

	OperationGroupEntity
	OperationsCount        int    `pg:"operations_count, type:integer"`
	ExportTemplateFilename string `pg:"export_template_filename, type:varchar"`
}

type OperationGroupPublishEntity struct {
	tableName struct{} `pg:"operation_group_publication, alias:operation_group_publication"`

	PublishId string `pg:"publish_id, pk, type:varchar"`
	Status    string `pg:"status, type:varchar"`
	Details   string `pg:"details, type:varchar, use_zero"`
}

func MakeVersionOperationGroupView(ent OperationGroupCountEntity) view.VersionOperationGroup {
	var calculated *bool
	if ent.GroupType == view.OperationGroupTypeAuto {
		calculated = &ent.Calculated
	}
	return view.VersionOperationGroup{
		GroupName:              ent.GroupName,
		ApiType:                ent.ApiType,
		Description:            ent.Description,
		GroupType:              ent.GroupType,
		IsPrefixGroup:          ent.GroupType == view.OperationGroupTypePathPrefix,
		OperationsCount:        ent.OperationsCount,
		ExportTemplateFilename: ent.ExportTemplateFilename,
		Rule:                   ent.Rule,
		Calculated:             calculated,
	}
}

func MakeOperationGroupHistoryEntity(ent OperationGroupEntity, action string, userId string) *OperationGroupHistoryEntity {
	return &OperationGroupHistoryEntity{
		GroupId:   ent.GroupId,
		Action:    action,
		Data:      ent,
		UserId:    userId,
		Date:      time.Now(),
		Automatic: false,
	}
}

func MakeOperationGroupTemplateEntity(templateData []byte) *OperationGroupTemplateEntity {
	return &OperationGroupTemplateEntity{
		Checksum: utils.GetEncodedChecksum(templateData),
		Template: templateData,
	}
}

// MakeAutoGroupOperationEntities returns the members that the rules of the auto groups select from the operations.
func MakeAutoGroupOperationEntities(groups []OperationGroupEntity, operations []OperationExtensionsEntity) []GroupedOperationEntity {
	groupedOperations := make([]GroupedOperationEntity, 0)
	for _, operation := range operations {
		for _, group := range groups {
			if group.ApiType == operation.ApiType && group.Rule.Matches(operation.Extensions) {
				groupedOperations = append(groupedOperations, GroupedOperationEntity{
					GroupId:     group.GroupId,
					PackageId:   operation.PackageId,
					Version:     operation.Version,
					Revision:    operation.Revision,
					OperationId: operation.OperationId,
				})
			}
		}
	}
	return groupedOperations
}
