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
