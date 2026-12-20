package controlplane

import (
	"context"
	"fmt"
	"sort"
	"strings"

	"github.com/Netcracker/qubership-apihub/backend/api-management-agent/cip"
)

const (
	StatePublished      = "published"
	StatePartial        = "partial"
	StateUnpublished    = "unpublished"
	StateBlocked        = "blocked"
	StateNotApplicable  = "not-applicable"
	StateUnknown        = "unknown"

	ReasonPathNotRouted            = "path-not-routed"
	ReasonBlockedOnGateway         = "blocked-on-gateway"
	ReasonInternalRoute            = "internal-route"
	ReasonControlPlaneUnavailable  = "control-plane-unavailable"
)

// EnrichTriggers loads route-configs when configured and sets gatewayExposure on each trigger.
func EnrichTriggers(ctx context.Context, triggers *[]cip.Trigger, settings Settings) (warnings []string, totals map[string]int) {
	totals = map[string]int{
		"gatewayPublished":     0,
		"gatewayUnpublished":   0,
		"gatewayPartial":       0,
		"gatewayBlocked":       0,
		"gatewayNotApplicable": 0,
		"gatewayUnknown":       0,
	}
	if triggers == nil || len(*triggers) == 0 {
		return nil, totals
	}
	if !settings.Configured() {
		return nil, totals
	}

	raw, err := FetchRouteConfigs(ctx, settings)
	if err != nil {
		applyUnavailableExposure(triggers, totals)
		return []string{fmt.Sprintf("control plane: %v", err)}, totals
	}
	parsed, err := ParseRouteConfigs(raw)
	if err != nil {
		applyUnavailableExposure(triggers, totals)
		return []string{fmt.Sprintf("control plane: %v", err)}, totals
	}

	m := newMatcher(parsed)
	baseURL := settings.baseURL()
	for i := range *triggers {
		(*triggers)[i].GatewayExposure = matchTrigger(m, (*triggers)[i], baseURL)
		bumpTotal(totals, (*triggers)[i].GatewayExposure.State)
	}
	return warnings, totals
}

func matchTrigger(m *matcher, trigger cip.Trigger, baseURL string) cip.GatewayExposure {
	path := strings.TrimSpace(trigger.Path)
	if path == "" {
		return cip.GatewayExposure{State: StateNotApplicable, Reason: ReasonInternalRoute}
	}
	if isInternalConsumerPath(path) || !trigger.ExternalRoute || !isExternalConsumerPath(path) {
		return cip.GatewayExposure{State: StateNotApplicable, Reason: ReasonInternalRoute}
	}

	target := NormalizeConsumerPath(path)
	methods := cip.EnsureHTTPMethods(append([]string(nil), trigger.Methods...))
	allMatches := make([]cip.GatewayExposureMatch, 0, 4)
	publishedMethods := 0
	blockedAny := false

	for _, method := range methods {
		allowed, blocked := m.matchMethod(strings.ToUpper(method), target)
		if len(blocked) > 0 {
			blockedAny = true
		}
		if len(allowed) > 0 {
			publishedMethods++
			for _, match := range allowed {
				allMatches = append(allMatches, cip.GatewayExposureMatch{
					Gateway:   match.Gateway,
					RouteID:   match.RouteID,
					MatchKind: match.MatchKind,
					Stage:     match.Stage,
					Methods:   []string{match.Method},
				})
			}
		}
	}
	allMatches = mergeMatches(allMatches)

	exposure := cip.GatewayExposure{
		ControlPlaneBaseURL: baseURL,
		Matches:             allMatches,
	}
	switch {
	case publishedMethods == len(methods) && len(methods) > 0:
		exposure.State = StatePublished
	case publishedMethods > 0:
		exposure.State = StatePartial
	case blockedAny:
		exposure.State = StateBlocked
		exposure.Reason = ReasonBlockedOnGateway
	default:
		exposure.State = StateUnpublished
		exposure.Reason = ReasonPathNotRouted
	}
	return exposure
}

func mergeMatches(matches []cip.GatewayExposureMatch) []cip.GatewayExposureMatch {
	type key struct {
		gateway, routeID string
	}
	merged := map[key]*cip.GatewayExposureMatch{}
	for _, match := range matches {
		k := key{match.Gateway, match.RouteID}
		existing, ok := merged[k]
		if !ok {
			copied := match
			merged[k] = &copied
			continue
		}
		existing.Methods = appendMethod(existing.Methods, match.Methods)
	}
	out := make([]cip.GatewayExposureMatch, 0, len(merged))
	for _, match := range merged {
		out = append(out, *match)
	}
	sortMatches(out)
	return out
}

func appendMethod(methods, add []string) []string {
	seen := map[string]bool{}
	for _, method := range methods {
		seen[method] = true
	}
	for _, method := range add {
		if !seen[method] {
			methods = append(methods, method)
			seen[method] = true
		}
	}
	return methods
}

func sortMatches(matches []cip.GatewayExposureMatch) {
	sort.Slice(matches, func(i, j int) bool {
		if matches[i].Gateway != matches[j].Gateway {
			return matches[i].Gateway < matches[j].Gateway
		}
		return matches[i].RouteID < matches[j].RouteID
	})
}

func exposureUnknown(reason string) cip.GatewayExposure {
	return cip.GatewayExposure{State: StateUnknown, Reason: reason}
}

func applyUnavailableExposure(triggers *[]cip.Trigger, totals map[string]int) {
	for i := range *triggers {
		(*triggers)[i].GatewayExposure = exposureForUnavailable((*triggers)[i])
		bumpTotal(totals, (*triggers)[i].GatewayExposure.State)
	}
}

func exposureForUnavailable(trigger cip.Trigger) cip.GatewayExposure {
	path := strings.TrimSpace(trigger.Path)
	if path == "" {
		return cip.GatewayExposure{State: StateNotApplicable, Reason: ReasonInternalRoute}
	}
	if isInternalConsumerPath(path) || !trigger.ExternalRoute || !isExternalConsumerPath(path) {
		return cip.GatewayExposure{State: StateNotApplicable, Reason: ReasonInternalRoute}
	}
	return exposureUnknown(ReasonControlPlaneUnavailable)
}

func bumpTotal(totals map[string]int, state string) {
	switch state {
	case StatePublished:
		totals["gatewayPublished"]++
	case StatePartial:
		totals["gatewayPartial"]++
	case StateUnpublished:
		totals["gatewayUnpublished"]++
	case StateBlocked:
		totals["gatewayBlocked"]++
	case StateNotApplicable:
		totals["gatewayNotApplicable"]++
	case StateUnknown:
		totals["gatewayUnknown"]++
	}
}