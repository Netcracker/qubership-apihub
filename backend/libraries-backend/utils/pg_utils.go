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

// LikeEscaped escapes literal text for PostgreSQL LIKE and ILIKE patterns using the default escape character.
func LikeEscaped(s string) string {
	return strings.NewReplacer(`\`, `\\`, "%", `\%`, "_", `\_`).Replace(s)
}
