package cip

import (
	"bytes"
	"encoding/json"
	"fmt"
	"sort"
	"strings"
)

type rawRecord struct {
	ChainID          string        `json:"chainId"`
	ChainName        string        `json:"chainName"`
	ElementID        string        `json:"elementId"`
	ElementName      string        `json:"elementName"`
	DeploymentStatus []string      `json:"deploymentStatus"`
	UnsavedChanges   bool          `json:"unsavedChanges"`
	Properties       rawProperties `json:"properties"`
	ModifiedWhen     int64         `json:"modifiedWhen"`
}

type rawProperties struct {
	ExternalRoute              *bool    `json:"externalRoute"`
	PrivateRoute               *bool    `json:"privateRoute"`
	AccessControlType          string   `json:"accessControlType"`
	ContextPath                string   `json:"contextPath"`
	IntegrationOperationPath   string   `json:"integrationOperationPath"`
	IntegrationSpecificationID string   `json:"integrationSpecificationId"`
	AbacResource               string   `json:"abacResource"`
	AbacParameters             *Abac    `json:"abacParameters"`
	Roles                      []string `json:"roles"`
}

type rawChain struct {
	ID             string         `json:"id"`
	Name           string         `json:"name"`
	NavigationPath navigationPath `json:"navigationPath"`
	Elements       []rawElement   `json:"elements"`
}

type rawElement struct {
	ID         string               `json:"id"`
	Name       string               `json:"name"`
	Type       string               `json:"type"`
	Properties rawElementProperties `json:"properties"`
	Children   []rawElement         `json:"children"`
}

type rawElementProperties struct {
	HTTPMethodRestrict string `json:"httpMethodRestrict"`
	ContextPath        string `json:"contextPath"`
	AbacParameters     *Abac  `json:"abacParameters"`
}

type navigationStep struct {
	ID   string
	Name string
}

// navigationPath keeps the object key order CIP sends: the chain first, then folders
// from the deepest parent to the root.
type navigationPath []navigationStep

func (p *navigationPath) UnmarshalJSON(data []byte) error {
	decoder := json.NewDecoder(bytes.NewReader(data))
	token, err := decoder.Token()
	if err != nil {
		return err
	}
	if delim, ok := token.(json.Delim); !ok || delim != '{' {
		return fmt.Errorf("navigationPath: expected an object, got %v", token)
	}
	steps := navigationPath{}
	for decoder.More() {
		keyToken, err := decoder.Token()
		if err != nil {
			return err
		}
		key, ok := keyToken.(string)
		if !ok {
			return fmt.Errorf("navigationPath: non-string key %v", keyToken)
		}
		var name string
		if err := decoder.Decode(&name); err != nil {
			return err
		}
		steps = append(steps, navigationStep{ID: key, Name: name})
	}
	if _, err := decoder.Token(); err != nil {
		return err
	}
	*p = steps
	return nil
}

func buildTriggers(records []rawRecord, details map[string]rawChain) []Trigger {
	triggers := make([]Trigger, 0, len(records))
	for _, record := range records {
		chain, hasChain := details[record.ChainID]
		if !hasChain {
			triggers = append(triggers, triggerFromRecord(record, nil, rawElement{}))
			continue
		}
		element, _ := findElement(chain.Elements, record.ElementID)
		triggers = append(triggers, triggerFromRecord(record, &chain, element))
	}
	sort.SliceStable(triggers, func(i, j int) bool {
		if triggers[i].ChainName != triggers[j].ChainName {
			return triggers[i].ChainName < triggers[j].ChainName
		}
		return triggers[i].ElementID < triggers[j].ElementID
	})
	return triggers
}

func triggerFromRecord(record rawRecord, chain *rawChain, element rawElement) Trigger {
	path := firstNonEmpty(
		record.Properties.ContextPath,
		element.Properties.ContextPath,
		record.Properties.IntegrationOperationPath,
	)
	externalRoute := boolValue(record.Properties.ExternalRoute)
	parameters := record.Properties.AbacParameters
	if parameters == nil {
		parameters = element.Properties.AbacParameters
	}
	trigger := Trigger{
		ChainID:                    record.ChainID,
		ChainName:                  record.ChainName,
		ElementID:                  record.ElementID,
		ElementName:                record.ElementName,
		Path:                       routePrefixedPath(path, externalRoute),
		Methods:                    EnsureHTTPMethods(splitMethods(element.Properties.HTTPMethodRestrict)),
		AccessControl:              normalizeAccessControl(record.Properties.AccessControlType),
		AbacResource:               optionalString(abacResourceOf(parameters, record.Properties.AbacResource)),
		Roles:                      normalizeList(record.Properties.Roles),
		IntegrationOperationPath:   optionalString(record.Properties.IntegrationOperationPath),
		IntegrationSpecificationID: optionalString(record.Properties.IntegrationSpecificationID),
		ExternalRoute:              externalRoute,
		PrivateRoute:               boolValue(record.Properties.PrivateRoute),
		UnsavedChanges:             record.UnsavedChanges,
		Deployed:                   deployed(record.DeploymentStatus),
		DeploymentStatus:           normalizeList(record.DeploymentStatus),
		ModifiedWhen:               record.ModifiedWhen,
	}
	if chain != nil {
		trigger.Folder = folderOf(chain.NavigationPath, record.ChainID)
	}
	trigger.Abac = abacOf(trigger, parameters)
	return trigger
}

// abacResourceOf names the resource an ABAC trigger checks: the resourceString of its ABAC
// parameters, or the legacy top-level abacResource when the parameters do not carry one.
func abacResourceOf(parameters *Abac, legacy string) string {
	if parameters != nil && strings.TrimSpace(parameters.ResourceString) != "" {
		return parameters.ResourceString
	}
	return legacy
}

func findElement(elements []rawElement, id string) (rawElement, bool) {
	var fallback rawElement
	hasFallback := false
	var walk func([]rawElement) (rawElement, bool)
	walk = func(items []rawElement) (rawElement, bool) {
		for _, item := range items {
			if !hasFallback && item.Type == "http-trigger" {
				fallback, hasFallback = item, true
			}
			if id != "" && item.ID == id {
				return item, true
			}
			if found, ok := walk(item.Children); ok {
				return found, true
			}
		}
		return rawElement{}, false
	}
	if element, ok := walk(elements); ok {
		return element, true
	}
	return fallback, hasFallback
}

func folderOf(path navigationPath, chainID string) string {
	names := make([]string, 0, len(path))
	for _, step := range path {
		if step.ID == chainID {
			continue
		}
		if name := strings.TrimSpace(step.Name); name != "" {
			names = append(names, name)
		}
	}
	for left, right := 0, len(names)-1; left < right; left, right = left+1, right-1 {
		names[left], names[right] = names[right], names[left]
	}
	return strings.Join(names, " / ")
}

const (
	externalRoutePrefix = "/cip-routes"
	internalRoutePrefix = "/routes"
)

// NormalizePath gives the context path a leading slash and drops empty segments.
func NormalizePath(path string) string {
	trimmed := strings.Trim(strings.TrimSpace(path), "/")
	if trimmed == "" {
		return ""
	}
	for strings.Contains(trimmed, "//") {
		trimmed = strings.ReplaceAll(trimmed, "//", "/")
	}
	return "/" + trimmed
}

// routePrefixedPath normalizes the context path and prefixes it from externalRoute:
// /cip-routes when true, /routes when false. Empty context paths stay empty.
func routePrefixedPath(path string, externalRoute bool) string {
	normalized := NormalizePath(path)
	if normalized == "" {
		return ""
	}
	if externalRoute {
		return externalRoutePrefix + normalized
	}
	return internalRoutePrefix + normalized
}

// DefaultHTTPMethods is every HTTP method CIP offers when httpMethodRestrict is unset.
var DefaultHTTPMethods = []string{"DELETE", "GET", "HEAD", "PATCH", "POST", "PUT"}

// EnsureHTTPMethods returns methods when CIP set httpMethodRestrict; otherwise DefaultHTTPMethods.
func EnsureHTTPMethods(methods []string) []string {
	if len(methods) > 0 {
		return methods
	}
	out := make([]string, len(DefaultHTTPMethods))
	copy(out, DefaultHTTPMethods)
	return out
}

func splitMethods(restrict string) []string {
	methods := make([]string, 0, 3)
	seen := map[string]bool{}
	for _, method := range strings.Split(restrict, ",") {
		method = strings.ToUpper(strings.TrimSpace(method))
		if method == "" || seen[method] {
			continue
		}
		seen[method] = true
		methods = append(methods, method)
	}
	sort.Strings(methods)
	return methods
}

func normalizeAccessControl(value string) string {
	normalized := strings.ToUpper(strings.TrimSpace(value))
	if normalized == "" {
		return "NONE"
	}
	return normalized
}

func deployed(status []string) bool {
	if len(status) == 0 {
		return false
	}
	for _, value := range status {
		if !strings.EqualFold(strings.TrimSpace(value), "DEPLOYED") {
			return false
		}
	}
	return true
}

const (
	abacResourceType = "CIP-CHAIN"
	abacOperationAll = "ALL"
)

func abacOf(trigger Trigger, parameters *Abac) *Abac {
	if trigger.AccessControl != "ABAC" {
		return nil
	}
	abac := Abac{}
	if parameters != nil {
		abac = *parameters
	}
	if abac.ResourceType == "" {
		abac.ResourceType = abacResourceType
	}
	if abac.Operation == "" {
		abac.Operation = abacOperationAll
	}
	if abac.ResourceString == "" && trigger.Path != "" {
		abac.ResourceString = trigger.Path
	}
	copied := abac
	return &copied
}

func normalizeList(values []string) []string {
	list := make([]string, 0, len(values))
	for _, value := range values {
		if trimmed := strings.TrimSpace(value); trimmed != "" {
			list = append(list, trimmed)
		}
	}
	return list
}

func firstNonEmpty(values ...string) string {
	for _, value := range values {
		if trimmed := strings.TrimSpace(value); trimmed != "" {
			return trimmed
		}
	}
	return ""
}

func optionalString(value string) *string {
	if trimmed := strings.TrimSpace(value); trimmed != "" {
		copied := trimmed
		return &copied
	}
	return nil
}

func boolValue(value *bool) bool {
	return value != nil && *value
}

func totalsOf(artifact Artifact) map[string]int {
	totals := map[string]int{
		"triggers":       len(artifact.Triggers),
		"warnings":       len(artifact.Warnings),
		"withoutPath":    0,
		"withMethods":    0,
		"unsavedChanges": 0,
		"undeployed":     0,
		"rbac":           0,
		"abac":           0,
		"none":           0,
	}
	chains := map[string]bool{}
	for _, trigger := range artifact.Triggers {
		if trigger.ChainID != "" {
			chains[trigger.ChainID] = true
		}
		if trigger.Path == "" {
			totals["withoutPath"]++
		}
		if len(trigger.Methods) > 0 {
			totals["withMethods"]++
		}
		if trigger.UnsavedChanges {
			totals["unsavedChanges"]++
		}
		if !trigger.Deployed {
			totals["undeployed"]++
		}
		switch strings.ToUpper(trigger.AccessControl) {
		case "RBAC":
			totals["rbac"]++
		case "ABAC":
			totals["abac"]++
		case "NONE":
			totals["none"]++
		}
	}
	totals["chains"] = len(chains)
	return totals
}
