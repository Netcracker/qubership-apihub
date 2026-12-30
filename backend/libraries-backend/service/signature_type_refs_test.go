package service

import (
	"testing"

	"github.com/Netcracker/qubership-apihub/backend/libraries-backend/view"
)

func TestSignatureTypeRefsMarksInventoryHits(t *testing.T) {
	inventory := map[string]view.ClassKind{
		"com.fasterxml.jackson.databind.node.JsonNodeFactory":   view.ClassKindClass,
		"com.fasterxml.jackson.databind.DeserializationContext": view.ClassKindClass,
		"com.fasterxml.jackson.core.JsonParser$Feature":         view.ClassKindEnum,
	}
	signature := "com.fasterxml.jackson.core.JsonParser getParser()"
	refs := signatureTypeRefs(signature, inventory)
	if len(refs) != 1 || refs[0].QualifiedName != "com.fasterxml.jackson.core.JsonParser" {
		t.Fatalf("got %+v", refs)
	}
	if refs[0].ClassId != "" {
		t.Fatalf("dependency type must not be linked, got classId %q", refs[0].ClassId)
	}

	signature = "com.fasterxml.jackson.databind.node.JsonNodeFactory getNodeFactory()"
	refs = signatureTypeRefs(signature, inventory)
	if len(refs) != 1 || refs[0].ClassId != "com.fasterxml.jackson.databind.node.JsonNodeFactory" {
		t.Fatalf("got %+v", refs)
	}
	if refs[0].Kind != view.ClassKindClass {
		t.Fatalf("kind = %q, want class", refs[0].Kind)
	}
}

func TestSignatureTypeRefsIncludesDefaultPackageAndUnicodeInventoryTypes(t *testing.T) {
	inventory := map[string]view.ClassKind{
		"Widget":            view.ClassKindClass,
		"com.example.𐐀Type": view.ClassKindClass,
		"Café":              view.ClassKindClass,
	}

	refs := signatureTypeRefs("Widget copy(Widget)", inventory)
	if len(refs) != 2 {
		t.Fatalf("got %+v, want return and parameter type refs", refs)
	}
	if refs[0].QualifiedName != "Widget" || refs[0].Start != 0 || refs[0].End != 6 || refs[0].ClassId != "Widget" {
		t.Errorf("return type ref = %+v, want Widget span [0,6)", refs[0])
	}
	if refs[1].QualifiedName != "Widget" || refs[1].Start != 12 || refs[1].End != 18 || refs[1].ClassId != "Widget" {
		t.Errorf("parameter type ref = %+v, want Widget span [12,18)", refs[1])
	}

	refs = signatureTypeRefs("com.example.𐐀Type copy(Café)", inventory)
	if len(refs) != 2 {
		t.Fatalf("got %+v, want Unicode return and parameter type refs", refs)
	}
	if refs[0].QualifiedName != "com.example.𐐀Type" || refs[0].Start != 0 || refs[0].End != 18 {
		t.Errorf("Unicode return type ref = %+v, want span [0,18)", refs[0])
	}
	if refs[1].QualifiedName != "Café" || refs[1].Start != 24 || refs[1].End != 28 {
		t.Errorf("Unicode parameter type ref = %+v, want span [24,28)", refs[1])
	}
}
