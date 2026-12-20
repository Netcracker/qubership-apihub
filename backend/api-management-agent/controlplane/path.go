package controlplane

import (
	"regexp"
	"strings"
)

var pathTemplate = regexp.MustCompile(`\{[^}]+\}`)

// NormalizeConsumerPath makes paths comparable for gateway matching.
func NormalizeConsumerPath(path string) string {
	trimmed := strings.TrimSpace(path)
	if trimmed == "" {
		return "/"
	}
	normalized := pathTemplate.ReplaceAllString(trimmed, "*")
	for strings.Contains(normalized, "//") {
		normalized = strings.ReplaceAll(normalized, "//", "/")
	}
	normalized = strings.TrimRight(normalized, "/")
	if normalized == "" {
		return "/"
	}
	if !strings.HasPrefix(normalized, "/") {
		normalized = "/" + normalized
	}
	return normalized
}

func isCIPRoute(route Route) bool {
	prefix := NormalizeConsumerPath(route.Prefix)
	if prefix == cipRoutePrefix || hasSegmentPrefix(prefix, cipRoutePrefix) {
		return true
	}
	if route.Pattern == cipRoutePrefix || strings.HasPrefix(route.Pattern, cipRoutePrefix+"/") {
		return true
	}
	return false
}

func hasSegmentPrefix(path, prefix string) bool {
	if path == prefix {
		return true
	}
	return strings.HasPrefix(path, prefix+"/")
}

func isExternalConsumerPath(path string) bool {
	normalized := NormalizeConsumerPath(path)
	return normalized == cipRoutePrefix || hasSegmentPrefix(normalized, cipRoutePrefix)
}

func isInternalConsumerPath(path string) bool {
	normalized := NormalizeConsumerPath(path)
	return normalized == internalPrefix || hasSegmentPrefix(normalized, internalPrefix)
}