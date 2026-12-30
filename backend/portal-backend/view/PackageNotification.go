package view

type PublishNotification struct {
	EventId   string
	PackageId string
	Version   string
	Revision  int
	Status    string
	CreatedBy string
}

type PackageLifecycleEventType string

const (
	PackageMoved   PackageLifecycleEventType = "package-moved"
	PackageDeleted PackageLifecycleEventType = "package-deleted"
)

type PackageLifecycleNotification struct {
	PackageId string
	EventType PackageLifecycleEventType
}
