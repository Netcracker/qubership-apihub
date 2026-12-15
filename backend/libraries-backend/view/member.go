package view

const ActionAddRole = "add"
const ActionRemoveRole = "remove"

type MemberUser struct {
	Id        string `json:"id"`
	Email     string `json:"email"`
	Name      string `json:"name"`
	AvatarUrl string `json:"avatarUrl"`
}

// Inheritance names the portal-backend package group a role comes from when it is not assigned on the library.
type Inheritance struct {
	PackageId string `json:"packageId"`
	Kind      string `json:"kind"`
	Name      string `json:"name"`
}

type MemberRole struct {
	RoleId      string       `json:"roleId"`
	Role        string       `json:"role"`
	Inheritance *Inheritance `json:"inheritance,omitempty"`
}

type Member struct {
	User  MemberUser   `json:"user"`
	Roles []MemberRole `json:"roles"`
}

type Members struct {
	Members []Member `json:"members"`
}

type AddMembersReq struct {
	Emails  []string `json:"emails"`
	RoleIds []string `json:"roleIds"`
}

type PatchMemberRoleReq struct {
	RoleId string `json:"roleId"`
	Action string `json:"action"`
}
