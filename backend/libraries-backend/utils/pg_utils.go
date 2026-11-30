package utils

import "strings"

// NormalizeJavaQualifiedNameForFilter lowercases s and maps '$' to '.'. Substring filters on stored
// JVM binary names must use the same mapping as qualifiedNameFilterColumn in repository/common.go.
func NormalizeJavaQualifiedNameForFilter(s string) string {
	return strings.ReplaceAll(strings.ToLower(s), "$", ".")
}

// QualifiedNameLikePattern builds a case-insensitive LIKE pattern for qualified-name filters.
func QualifiedNameLikePattern(textFilter string) string {
	return "%" + LikeEscaped(NormalizeJavaQualifiedNameForFilter(textFilter)) + "%"
}

func LikeEscaped(s string) string {
	s = strings.Replace(s, "\\", "\\\\\\\\", -1)
	s = strings.Replace(s, "%", "\\%", -1)
	s = strings.Replace(s, "_", "\\_", -1)
	return s
}
