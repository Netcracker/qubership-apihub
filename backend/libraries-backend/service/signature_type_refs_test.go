package service

import "testing"

func TestSignatureTypeRefsMarksInventoryHits(t *testing.T) {
	inventory := map[string]struct{}{
		"com.fasterxml.jackson.databind.node.JsonNodeFactory":       {},
		"com.fasterxml.jackson.databind.DeserializationContext":     {},
		"com.fasterxml.jackson.core.JsonParser$Feature":           {},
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
}