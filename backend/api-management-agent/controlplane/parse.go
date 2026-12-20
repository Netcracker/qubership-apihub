package controlplane

import (
	"encoding/json"
	"fmt"
	"strconv"
)

// Route is one gateway route relevant to CIP matching.
type Route struct {
	ID             string
	Gateway        string
	Prefix         string
	Pattern        string
	MatchType      string
	Method         *string
	Rewrite        *string
	Stage          *string
	DirectResponse bool
	Blocked        bool
}

type rawConfig struct {
	NodeGroup    string `json:"nodeGroup"`
	VirtualHosts []struct {
		Routes []rawRoute `json:"routes"`
	} `json:"virtualHosts"`
}

type rawRoute struct {
	ID      int64  `json:"id"`
	UUID    string `json:"uuid"`
	Matcher struct {
		Prefix  string `json:"prefix"`
		RegExp  string `json:"regExp"`
		Path    string `json:"path"`
		Headers []struct {
			Name       string `json:"name"`
			ExactMatch string `json:"exactMatch"`
		} `json:"headers"`
	} `json:"matcher"`
	Action *struct {
		PrefixRewrite *string `json:"prefixRewrite"`
		PathRewrite   *string `json:"pathRewrite"`
		RegexpRewrite *string `json:"regexpRewrite"`
		Allowed       *bool   `json:"allowed"`
		Deny          *bool   `json:"deny"`
	} `json:"action"`
	Allowed              *bool           `json:"allowed"`
	Deny                 *bool           `json:"deny"`
	DirectResponseAction json.RawMessage `json:"directResponseAction"`
	DeploymentVersion    *struct {
		Stage string `json:"stage"`
	} `json:"deploymentVersion"`
}

// ParseRouteConfigs turns the Control Plane answer into CIP-relevant routes only.
func ParseRouteConfigs(raw []byte) ([]Route, error) {
	var configs []rawConfig
	if err := json.Unmarshal(raw, &configs); err != nil {
		return nil, fmt.Errorf("parse route-configs: %w", err)
	}
	routes := make([]Route, 0, 64)
	for _, config := range configs {
		gateway := config.NodeGroup
		for _, virtualHost := range config.VirtualHosts {
			for _, item := range virtualHost.Routes {
				route := buildRoute(gateway, item)
				if route == nil {
					continue
				}
				routes = append(routes, *route)
			}
		}
	}
	return routes, nil
}

func buildRoute(gateway string, raw rawRoute) *Route {
	route := Route{
		ID:        raw.UUID,
		Gateway:   gateway,
		Prefix:    raw.Matcher.Prefix,
		MatchType: "prefix",
	}
	if route.ID == "" && raw.ID != 0 {
		route.ID = strconv.FormatInt(raw.ID, 10)
	}
	switch {
	case raw.Matcher.Path != "":
		route.MatchType = "path"
		if route.Prefix == "" {
			route.Prefix = raw.Matcher.Path
		}
	case raw.Matcher.RegExp != "":
		route.MatchType = "regex"
		route.Pattern = raw.Matcher.RegExp
	}
	for _, header := range raw.Matcher.Headers {
		if equalsFold(header.Name, ":method") && header.ExactMatch != "" {
			method := header.ExactMatch
			route.Method = &method
		}
	}
	if raw.Action != nil {
		route.Rewrite = firstNonNil(raw.Action.PrefixRewrite, raw.Action.PathRewrite, raw.Action.RegexpRewrite)
	}
	route.Blocked = routeBlocked(raw.Allowed, raw.Deny)
	if !route.Blocked && raw.Action != nil {
		route.Blocked = routeBlocked(raw.Action.Allowed, raw.Action.Deny)
	}
	if action := string(raw.DirectResponseAction); action != "" && action != "null" {
		route.DirectResponse = true
	}
	if raw.DeploymentVersion != nil && raw.DeploymentVersion.Stage != "" {
		stage := raw.DeploymentVersion.Stage
		route.Stage = &stage
	}
	if route.DirectResponse {
		return nil
	}
	if !isCIPRoute(route) {
		return nil
	}
	return &route
}

func routeBlocked(allowed, deny *bool) bool {
	if deny != nil && *deny {
		return true
	}
	if allowed != nil && !*allowed {
		return true
	}
	return false
}

func firstNonNil(values ...*string) *string {
	for _, value := range values {
		if value != nil && *value != "" {
			return value
		}
	}
	return nil
}

func equalsFold(left, right string) bool {
	return len(left) == len(right) && (left == right || equalASCII(lower(left), lower(right)))
}

func lower(s string) string {
	b := []byte(s)
	for i := range b {
		if b[i] >= 'A' && b[i] <= 'Z' {
			b[i] += 'a' - 'A'
		}
	}
	return string(b)
}

func equalASCII(a, b string) bool {
	if len(a) != len(b) {
		return false
	}
	for i := range a {
		if a[i] != b[i] {
			return false
		}
	}
	return true
}