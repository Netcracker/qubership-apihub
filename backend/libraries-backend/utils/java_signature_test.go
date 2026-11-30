package utils

import "testing"

func TestExtractSignatureTypeRefs(t *testing.T) {
	tests := []struct {
		name      string
		signature string
		want      []string
	}{
		{
			name:      "return type and parameters",
			signature: "com.fasterxml.jackson.core.JsonParser createParser(java.io.File)",
			want: []string{
				"com.fasterxml.jackson.core.JsonParser",
				"java.io.File",
			},
		},
		{
			name:      "primitives are omitted",
			signature: "boolean isEnabled(com.fasterxml.jackson.core.JsonParser$Feature)",
			want: []string{
				"com.fasterxml.jackson.core.JsonParser$Feature",
			},
		},
		{
			name:      "generics",
			signature: "java.util.List<java.lang.String> names()",
			want: []string{
				"java.util.List",
				"java.lang.String",
			},
		},
		{
			name:      "field",
			signature: "java.lang.String FORMAT_NAME_JSON",
			want:      []string{"java.lang.String"},
		},
		{
			name:      "constructor",
			signature: "ObjectMapper(com.fasterxml.jackson.core.JsonFactory)",
			want:      []string{"com.fasterxml.jackson.core.JsonFactory"},
		},
		{
			name:      "dependency type is still extracted",
			signature: "com.fasterxml.jackson.core.JsonParser getParser()",
			want:      []string{"com.fasterxml.jackson.core.JsonParser"},
		},
		{
			name:      "databind return with core dependency",
			signature: "com.fasterxml.jackson.databind.node.JsonNodeFactory getNodeFactory()",
			want:      []string{"com.fasterxml.jackson.databind.node.JsonNodeFactory"},
		},
	}

	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			got := ExtractSignatureTypeRefs(test.signature)
			if len(got) != len(test.want) {
				t.Fatalf("got %d refs %+v, want %d %v", len(got), got, len(test.want), test.want)
			}
			for i := range test.want {
				if got[i].QualifiedName != test.want[i] {
					t.Errorf("ref %d qualified name = %q, want %q", i, got[i].QualifiedName, test.want[i])
				}
				fragment := test.signature[got[i].Start:got[i].End]
				if fragment != test.want[i] {
					t.Errorf("ref %d span %q does not match %q", i, fragment, test.want[i])
				}
			}
		})
	}
}