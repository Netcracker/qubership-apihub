package entity

import (
	"time"

	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/view"
	"github.com/google/uuid"
)

type ActivityEntity struct {
	tableName struct{} `pg:"activity,alias:at"`

	Id            string                 `pg:"id,pk,type:varchar"`
	Type          string                 `pg:"event_type,type:varchar"`
	Params        map[string]interface{} `pg:"params,type:jsonb"`
	LibraryId     string                 `pg:"library_id,type:varchar"`
	Date          time.Time              `pg:"date,type:timestamp without time zone"`
	UserId        string                 `pg:"user_id,type:varchar"`
	UserName      string                 `pg:"user_name,type:varchar"`
	UserEmail     string                 `pg:"user_email,type:varchar"`
	UserAvatarUrl string                 `pg:"user_avatar_url,type:varchar"`
	PrincipalType string                 `pg:"principal_type,type:varchar"`
}

type EnrichedActivityEntity struct {
	tableName struct{} `pg:"activity,alias:at"`

	ActivityEntity
	LibraryName string `pg:"library_name,type:varchar"`
}

func MakeActivityEntity(event view.ActivityEvent) ActivityEntity {
	return ActivityEntity{
		Id:        uuid.NewString(),
		Type:      string(event.Type),
		Params:    event.Params,
		LibraryId: event.LibraryId,
		Date:      event.Date,
		UserId:    event.UserId,
	}
}

func MakeActivityHistoryItem(ent EnrichedActivityEntity) view.ActivityHistoryItem {
	principalType := ent.PrincipalType
	if principalType == "" {
		principalType = string(view.PTUser)
	}
	return view.ActivityHistoryItem{
		Date: ent.Date,
		Principal: view.ActivityPrincipal{
			Type:      principalType,
			Id:        ent.UserId,
			Name:      ent.UserName,
			Email:     ent.UserEmail,
			AvatarUrl: ent.UserAvatarUrl,
		},
		LibraryId:   ent.LibraryId,
		LibraryName: ent.LibraryName,
		EventType:   view.ATEventType(ent.Type),
		Params:      ent.Params,
	}
}
