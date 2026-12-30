package nifi

import (
	"fmt"
	"net/url"
	"regexp"
	"strings"
)

type exclusionFilter struct {
	hosts     map[string]struct{}
	pathRegex *regexp.Regexp
}

func newExclusionFilter(settings Settings) (*exclusionFilter, error) {
	filter := &exclusionFilter{hosts: map[string]struct{}{}}
	for _, host := range settings.ExcludedHosts {
		normalized := normalizeHost(host)
		if normalized != "" {
			filter.hosts[normalized] = struct{}{}
		}
	}
	pattern := strings.TrimSpace(settings.ExcludedPathRegex)
	if pattern != "" {
		re, err := regexp.Compile(pattern)
		if err != nil {
			return nil, fmt.Errorf("invalid excluded path regex: %w", err)
		}
		filter.pathRegex = re
	}
	return filter, nil
}

func (f *exclusionFilter) excludeREST(direction, apiType, processorName, processorID string, pathSteps []PathStep, groupName, groupID string, additional map[string]interface{}) (bool, string) {
	if f == nil || apiType != apiTypeREST {
		return false, ""
	}
	rawURL, _ := additional["url"].(string)
	if host := hostOfRESTURL(rawURL); host != "" {
		if _, blocked := f.hosts[host]; blocked {
			return true, fmt.Sprintf("host %s is in the excluded hosts list", host)
		}
	}
	path, _ := additional["path"].(string)
	if f.pathRegex != nil && path != "" && f.pathRegex.MatchString(path) {
		return true, fmt.Sprintf("path %s matches the excluded path pattern", path)
	}
	return false, ""
}

func normalizeHost(host string) string {
	trimmed := strings.TrimSpace(strings.ToLower(host))
	if trimmed == "" {
		return ""
	}
	if strings.Contains(trimmed, "://") {
		if u, err := url.Parse(trimmed); err == nil {
			return strings.ToLower(u.Hostname())
		}
	}
	if h, _, ok := strings.Cut(trimmed, ":"); ok {
		return h
	}
	return trimmed
}

func hostOfRESTURL(raw string) string {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" || !strings.Contains(trimmed, "://") {
		return ""
	}
	u, err := url.Parse(trimmed)
	if err != nil {
		return ""
	}
	return strings.ToLower(u.Hostname())
}
