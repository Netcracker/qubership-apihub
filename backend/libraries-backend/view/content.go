package view

type ClassKind string

const (
	ClassKindClass      ClassKind = "class"
	ClassKindInterface  ClassKind = "interface"
	ClassKindEnum       ClassKind = "enum"
	ClassKindAnnotation ClassKind = "annotation"
	ClassKindRecord     ClassKind = "record"
)

func (k ClassKind) Valid() bool {
	switch k {
	case ClassKindClass, ClassKindInterface, ClassKindEnum, ClassKindAnnotation, ClassKindRecord:
		return true
	}
	return false
}

// LibraryClass is one class of a library version's parsed API inventory.
type LibraryClass struct {
	ClassId       string    `json:"classId"`
	Kind          ClassKind `json:"kind"`
	QualifiedName string    `json:"qualifiedName"`
	PackageName   string    `json:"packageName,omitempty"`
	Modifiers     []string  `json:"modifiers"`
	Deprecated    bool      `json:"deprecated"`
	// The counters cover the members nested in the class: methods and constructors are counted apart, and
	// fields come from the class body.
	MethodCount      int `json:"methodCount"`
	ConstructorCount int `json:"constructorCount"`
	FieldCount       int `json:"fieldCount"`
	// Data is the full parsed class body, stored content-addressed so an unchanged class is shared
	// between versions instead of duplicated.
	Data []byte `json:"-"`
}

// SignatureTypeRef is one Java type token from a japicmp member signature. ClassId is set when the same
// fully-qualified name exists as a class in the library version inventory and the UI can link to it.
type SignatureTypeRef struct {
	Start         int       `json:"start"`
	End           int       `json:"end"`
	QualifiedName string    `json:"qualifiedName"`
	ClassId       string    `json:"classId,omitempty"`
	Kind          ClassKind `json:"kind,omitempty"`
}

// TypeLink is a reference to a class by name for superclass and interface lists.
type TypeLink struct {
	QualifiedName string    `json:"qualifiedName"`
	ClassId       string    `json:"classId,omitempty"`
	Kind          ClassKind `json:"kind,omitempty"`
}

// LibraryMethod is one method or constructor of a class in a library version's inventory.
type LibraryMethod struct {
	ClassId    string             `json:"classId"`
	MethodId   string             `json:"methodId"`
	Name       string             `json:"name"`
	Signature  string             `json:"signature"`
	TypeRefs   []SignatureTypeRef `json:"typeRefs,omitempty"`
	Modifiers  []string           `json:"modifiers"`
	Deprecated bool               `json:"deprecated"`
	Data       []byte             `json:"-"`
}

// LibraryField is one field of a class in a library version's inventory.
type LibraryField struct {
	ClassId      string             `json:"classId"`
	Name         string             `json:"name"`
	Type         string             `json:"type"`
	Signature    string             `json:"signature"`
	Modifiers    []string           `json:"modifiers"`
	Deprecated   bool               `json:"deprecated"`
	EnumConstant bool               `json:"enumConstant"`
	TypeRefs     []SignatureTypeRef `json:"typeRefs,omitempty"`
}

// LibraryNestedClass identifies a class declared directly inside another class.
type LibraryNestedClass struct {
	ClassId string    `json:"classId"`
	Kind    ClassKind `json:"kind"`
}

// LibraryClassDetails is one class of a library version together with its methods, constructors, fields and
// nested classes.
type LibraryClassDetails struct {
	LibraryClass
	Superclass    *TypeLink            `json:"superclass,omitempty"`
	Interfaces    []TypeLink           `json:"interfaces"`
	Methods       []LibraryMethod      `json:"methods"`
	Constructors  []LibraryMethod      `json:"constructors"`
	Fields        []LibraryField       `json:"fields"`
	NestedClasses []LibraryNestedClass `json:"nestedClasses"`
}

type LibraryClasses struct {
	Classes []LibraryClass `json:"classes"`
}

type LibraryClassListReq struct {
	TextFilter string
	Kind       []ClassKind
	Limit      int
	Page       int
}
