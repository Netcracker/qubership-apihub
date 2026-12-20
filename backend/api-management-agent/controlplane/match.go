package controlplane

import (
	"regexp"
	"sort"
)

type routeMatch struct {
	Gateway   string
	RouteID   string
	MatchKind string
	Stage     *string
	Method    string
	blocked   bool
	length    int
}

type matcher struct {
	allowed []Route
	blocked []Route
}

func newMatcher(routes []Route) *matcher {
	m := &matcher{}
	for _, route := range routes {
		if route.Blocked {
			m.blocked = append(m.blocked, route)
			continue
		}
		if route.DirectResponse {
			continue
		}
		m.allowed = append(m.allowed, route)
	}
	sort.SliceStable(m.allowed, func(i, j int) bool {
		return routeLen(m.allowed[i]) > routeLen(m.allowed[j])
	})
	return m
}

func routeLen(route Route) int {
	switch {
	case route.Pattern != "":
		return len(route.Pattern)
	case route.Prefix != "":
		return len(route.Prefix)
	default:
		return 0
	}
}

func (m *matcher) matchMethod(method, target string) (allowed []routeMatch, blockedGateways []string) {
	blockedLen := m.blockedLen(method, target)
	for _, route := range m.allowed {
		match, ok := matchRoute(route, method, target)
		if !ok {
			continue
		}
		if threshold, denied := blockedLen[route.Gateway]; denied && threshold >= match.length {
			continue
		}
		allowed = append(allowed, match)
	}
	allowed = dedupeLongest(allowed)
	for gateway := range blockedLen {
		stillBlocked := true
		for _, match := range allowed {
			if match.Gateway == gateway {
				stillBlocked = false
				break
			}
		}
		if stillBlocked {
			blockedGateways = append(blockedGateways, gateway)
		}
	}
	sort.Strings(blockedGateways)
	return allowed, blockedGateways
}

func (m *matcher) blockedLen(method, target string) map[string]int {
	blocked := map[string]int{}
	for _, route := range m.blocked {
		if _, ok := matchRoute(route, method, target); !ok {
			continue
		}
		if length := routeLen(route); length > blocked[route.Gateway] {
			blocked[route.Gateway] = length
		}
	}
	if len(blocked) == 0 {
		return blocked
	}
	for _, route := range m.allowed {
		threshold, denied := blocked[route.Gateway]
		if !denied {
			continue
		}
		if _, ok := matchRoute(route, method, target); !ok {
			continue
		}
		if routeLen(route) > threshold {
			delete(blocked, route.Gateway)
		}
	}
	return blocked
}

func matchRoute(route Route, method, target string) (routeMatch, bool) {
	if route.Method != nil && *route.Method != "" && !equalsFold(*route.Method, method) {
		return routeMatch{}, false
	}
	kind := "prefix"
	switch route.MatchType {
	case "path":
		if NormalizeConsumerPath(route.Prefix) != target {
			return routeMatch{}, false
		}
		kind = "path"
	case "regex":
		if !matchPattern(route.Pattern, target) {
			return routeMatch{}, false
		}
		kind = "regex"
	default:
		if !hasSegmentPrefix(target, NormalizeConsumerPath(route.Prefix)) {
			return routeMatch{}, false
		}
		if NormalizeConsumerPath(route.Prefix) == target {
			kind = "path"
		}
	}
	return routeMatch{
		Gateway:   route.Gateway,
		RouteID:   route.ID,
		MatchKind: kind,
		Stage:     route.Stage,
		Method:    method,
		length:    routeLen(route),
	}, true
}

func matchPattern(pattern, path string) bool {
	compiled, err := regexp.Compile(pattern)
	if err != nil {
		return false
	}
	return compiled.MatchString(path)
}

func dedupeLongest(matches []routeMatch) []routeMatch {
	type key struct {
		gateway, routeID string
	}
	best := map[key]routeMatch{}
	for _, match := range matches {
		k := key{match.Gateway, match.RouteID}
		if existing, ok := best[k]; !ok || match.length > existing.length {
			best[k] = match
		}
	}
	out := make([]routeMatch, 0, len(best))
	for _, match := range best {
		out = append(out, match)
	}
	sort.Slice(out, func(i, j int) bool {
		if out[i].Gateway != out[j].Gateway {
			return out[i].Gateway < out[j].Gateway
		}
		return out[i].RouteID < out[j].RouteID
	})
	return out
}