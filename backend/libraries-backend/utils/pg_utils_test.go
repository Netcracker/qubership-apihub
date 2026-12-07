package utils

import "testing"

func TestNormalizeJavaQualifiedNameForFilter(t *testing.T) {
	tests := []struct{ in, want string }{
		{"PropertyNamingStrategies.SnakeCase", "propertynamingstrategies.snakecase"},
		{"PropertyNamingStrategies$SnakeCase", "propertynamingstrategies.snakecase"},
		{"com.foo.Bar$Inner", "com.foo.bar.inner"},
	}
	for _, test := range tests {
		if got := NormalizeJavaQualifiedNameForFilter(test.in); got != test.want {
			t.Errorf("NormalizeJavaQualifiedNameForFilter(%q) = %q, want %q", test.in, got, test.want)
		}
	}
}

func TestQualifiedNameLikePattern_nestedSeparatorsMatch(t *testing.T) {
	dotted := QualifiedNameLikePattern("Outer.Inner")
	dollar := QualifiedNameLikePattern("Outer$Inner")
	if dotted != dollar {
		t.Errorf("dotted pattern %q != dollar pattern %q", dotted, dollar)
	}
}