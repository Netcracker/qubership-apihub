package nifi

import (
	"context"
	"fmt"
	"sort"
	"strings"
	"time"
)

const (
	aboutAPI             = "/flow/about"
	variableRegistryAPI  = "/process-groups/root/variable-registry"
	parameterContextsAPI = "/flow/parameter-contexts"
	rootFlowAPI          = "/flow/process-groups/root"
	snapshotAPI          = "/process-groups/%s/download?includeReferencedServices=true"
	maxWalkDepth         = 32
)

// Collector performs the NiFi REST read and report build. Tests replace it.
type Collector func(ctx context.Context, settings Settings) (Artifact, error)

// Collect reads NiFi and returns the api-usage report.
func Collect(ctx context.Context, settings Settings) (Artifact, error) {
	api, err := newAPIClient(settings)
	if err != nil {
		return Artifact{}, err
	}

	filter, err := newExclusionFilter(settings)
	if err != nil {
		return Artifact{}, err
	}

	var aboutResp struct {
		About About `json:"about"`
	}
	if err := api.get(ctx, aboutAPI, &aboutResp); err != nil {
		return Artifact{}, err
	}
	about := aboutResp.About
	version := strings.TrimSpace(about.Version)

	res := newResolver()
	warnings := make([]string, 0, 8)

	if strings.HasPrefix(version, "1.") {
		var registryResp struct {
			VariableRegistry struct {
				Variables []struct {
					Variable struct {
						Name  string `json:"name"`
						Value string `json:"value"`
					} `json:"variable"`
				} `json:"variables"`
			} `json:"variableRegistry"`
		}
		if err := api.get(ctx, variableRegistryAPI, &registryResp); err != nil {
			warnings = append(warnings, fmt.Sprintf("variable registry unavailable: %v", err))
		} else {
			for _, entry := range registryResp.VariableRegistry.Variables {
				name := strings.TrimSpace(entry.Variable.Name)
				if name != "" && entry.Variable.Value != "" {
					res.rootVariables[name] = entry.Variable.Value
				}
			}
		}
	}

	var contextsResp struct {
		ParameterContexts []rawParameterContext `json:"parameterContexts"`
	}
	if err := api.get(ctx, parameterContextsAPI, &contextsResp); err != nil {
		warnings = append(warnings, fmt.Sprintf("parameter contexts unavailable: %v", err))
	} else {
		mergeContexts(res, contextsResp.ParameterContexts)
	}

	var rootResp rootFlowResponse
	if err := api.get(ctx, rootFlowAPI, &rootResp); err != nil {
		return Artifact{}, err
	}
	topLevel := rootResp.topLevelGroups()
	if len(topLevel) == 0 {
		return Artifact{
			CollectedAt: time.Now().UTC().Format(time.RFC3339),
			Source:      SourceInfo{BaseURL: api.root, Version: version},
			About:       about,
			Groups:      []ProcessGroup{},
			Warnings:    warnings,
		}, nil
	}

	groups := make([]ProcessGroup, 0, len(topLevel))
	for _, top := range topLevel {
		var snapshot downloadSnapshot
		path := fmt.Sprintf(snapshotAPI, top.ID)
		if err := api.get(ctx, path, &snapshot); err != nil {
			return Artifact{}, fmt.Errorf("download %s: %w", top.ID, err)
		}
		mergeSnapshotContexts(res, snapshot.ParameterContexts)
		pg := ProcessGroup{PgID: top.ID, PgName: top.Name, Inbound: []Entry{}, Outbound: []Entry{}}
		walker := groupWalker{
			res:      res,
			filter:   filter,
			warnings: &warnings,
			pgName:   top.Name,
			pgID:     top.ID,
		}
		walker.walkGroup(snapshot.FlowContents, nil, nil, 0, &pg)
		if len(pg.Inbound) == 0 && len(pg.Outbound) == 0 {
			warnings = append(warnings, fmt.Sprintf("No inbound or outbound APIs in %s (%s)", top.Name, top.ID))
			continue
		}
		groups = append(groups, pg)
	}
	sort.Strings(warnings)

	return Artifact{
		CollectedAt: time.Now().UTC().Format(time.RFC3339),
		Source:      SourceInfo{BaseURL: api.root, Version: version},
		About:       about,
		Groups:      groups,
		Warnings:    warnings,
	}, nil
}

type rootFlowResponse struct {
	ProcessGroupFlow struct {
		Flow struct {
			ProcessGroups []struct {
				ID        string `json:"id"`
				Component struct {
					Name string `json:"name"`
				} `json:"component"`
			} `json:"processGroups"`
		} `json:"flow"`
	} `json:"processGroupFlow"`
}

type topLevelGroup struct {
	ID   string
	Name string
}

func (r rootFlowResponse) topLevelGroups() []topLevelGroup {
	raw := r.ProcessGroupFlow.Flow.ProcessGroups
	out := make([]topLevelGroup, 0, len(raw))
	for _, group := range raw {
		id := strings.TrimSpace(group.ID)
		if id == "" {
			continue
		}
		name := strings.TrimSpace(group.Component.Name)
		out = append(out, topLevelGroup{ID: id, Name: name})
	}
	return out
}

type downloadSnapshot struct {
	FlowContents      flowGroup                      `json:"flowContents"`
	ParameterContexts map[string]rawParameterContext `json:"parameterContexts"`
}

type flowGroup struct {
	Identifier           string            `json:"identifier"`
	InstanceIdentifier   string            `json:"instanceIdentifier"`
	Name                 string            `json:"name"`
	ParameterContextName string            `json:"parameterContextName"`
	Variables            map[string]string `json:"variables"`
	Processors           []flowProcessor   `json:"processors"`
	ProcessGroups        []flowGroup       `json:"processGroups"`
}

func (g flowGroup) id() string {
	if id := strings.TrimSpace(g.InstanceIdentifier); id != "" {
		return id
	}
	return strings.TrimSpace(g.Identifier)
}

type flowProcessor struct {
	Identifier         string            `json:"identifier"`
	InstanceIdentifier string            `json:"instanceIdentifier"`
	Name               string            `json:"name"`
	Type               string            `json:"type"`
	ScheduledState     string            `json:"scheduledState"`
	Properties         map[string]string `json:"properties"`
	Config             *struct {
		Properties map[string]string `json:"properties"`
	} `json:"config"`
}

func (p flowProcessor) id() string {
	if id := strings.TrimSpace(p.InstanceIdentifier); id != "" {
		return id
	}
	return strings.TrimSpace(p.Identifier)
}

func (p flowProcessor) properties() map[string]string {
	if len(p.Properties) > 0 {
		return p.Properties
	}
	if p.Config != nil && len(p.Config.Properties) > 0 {
		return p.Config.Properties
	}
	return map[string]string{}
}

type rawParameterContext struct {
	Name       string         `json:"name"`
	Parameters []rawParameter `json:"parameters"`
	Component  *struct {
		Name       string         `json:"name"`
		Parameters []rawParameter `json:"parameters"`
	} `json:"component"`
}

type rawParameter struct {
	Name      string `json:"name"`
	Value     string `json:"value"`
	Sensitive bool   `json:"sensitive"`
	Parameter *struct {
		Name      string `json:"name"`
		Value     string `json:"value"`
		Sensitive bool   `json:"sensitive"`
	} `json:"parameter"`
}

func (p rawParameter) nameOf() string {
	if p.Parameter != nil && p.Parameter.Name != "" {
		return p.Parameter.Name
	}
	return p.Name
}

func (p rawParameter) valueOf() string {
	if p.Parameter != nil && !p.Parameter.Sensitive && p.Parameter.Value != "" {
		return p.Parameter.Value
	}
	if p.Sensitive {
		return ""
	}
	return p.Value
}

func mergeContexts(res *resolver, contexts []rawParameterContext) {
	for _, ctx := range contexts {
		name := strings.TrimSpace(ctx.Name)
		if ctx.Component != nil && ctx.Component.Name != "" {
			name = strings.TrimSpace(ctx.Component.Name)
		}
		if name == "" {
			continue
		}
		params := ctx.Parameters
		if ctx.Component != nil && len(ctx.Component.Parameters) > 0 {
			params = ctx.Component.Parameters
		}
		if res.contexts[name] == nil {
			res.contexts[name] = map[string]string{}
		}
		for _, param := range params {
			key := strings.TrimSpace(param.nameOf())
			value := strings.TrimSpace(param.valueOf())
			if key != "" && value != "" {
				res.contexts[name][key] = value
			}
		}
	}
}

func mergeSnapshotContexts(res *resolver, contexts map[string]rawParameterContext) {
	if len(contexts) == 0 {
		return
	}
	list := make([]rawParameterContext, 0, len(contexts))
	for _, ctx := range contexts {
		list = append(list, ctx)
	}
	mergeContexts(res, list)
}

type groupWalker struct {
	res      *resolver
	filter   *exclusionFilter
	warnings *[]string
	pgName   string
	pgID     string
}

func (w *groupWalker) walkGroup(group flowGroup, pathSteps []PathStep, chain []groupScope, depth int, pg *ProcessGroup) {
	if depth > maxWalkDepth {
		return
	}
	scope := groupScope{
		variables:            group.Variables,
		parameterContextName: strings.TrimSpace(group.ParameterContextName),
	}
	chain = append(chain, scope)
	for _, processor := range group.Processors {
		w.visitProcessor(processor, pathSteps, chain, pg)
	}
	for _, child := range group.ProcessGroups {
		step := PathStep{Name: strings.TrimSpace(child.Name), ID: child.id()}
		nextPath := append(append([]PathStep{}, pathSteps...), step)
		w.walkGroup(child, nextPath, chain, depth+1, pg)
	}
}

func (w *groupWalker) visitProcessor(processor flowProcessor, pathSteps []PathStep, chain []groupScope, pg *ProcessGroup) {
	spec, ok := classifyProcessor(processor.Type)
	if !ok {
		return
	}
	state := strings.ToUpper(strings.TrimSpace(processor.ScheduledState))
	if state == "DISABLED" {
		*w.warnings = append(*w.warnings, fmt.Sprintf(
			"Skipped disabled %s processor '%s' (%s) in %s (%s)",
			spec.apiType, strings.TrimSpace(processor.Name), processor.id(), w.pgName, w.pgID))
		return
	}
	simple := simpleTypeName(processor.Type)
	props := processor.properties()
	info := extractAdditionalInfo(simple, props, w.res, chain)
	entry := Entry{
		Type:           spec.apiType,
		ProcessorID:    processor.id(),
		ProcessorName:  strings.TrimSpace(processor.Name),
		ProcessorPath:  append([]PathStep{}, pathSteps...),
		AdditionalInfo: info,
	}
	if excluded, reason := w.filter.excludeREST(spec.direction, spec.apiType, entry.ProcessorName, entry.ProcessorID, entry.ProcessorPath, w.pgName, w.pgID, info); excluded {
		*w.warnings = append(*w.warnings, fmt.Sprintf(
			"Excluded %s %s processor '%s' (%s) at %s in %s (%s): %s",
			spec.direction, spec.apiType, entry.ProcessorName, entry.ProcessorID, formatPath(entry.ProcessorPath), w.pgName, w.pgID, reason))
		return
	}
	if spec.direction == dirInbound {
		pg.Inbound = append(pg.Inbound, entry)
	} else {
		pg.Outbound = append(pg.Outbound, entry)
	}
}

func formatPath(steps []PathStep) string {
	if len(steps) == 0 {
		return "/"
	}
	names := make([]string, 0, len(steps))
	for _, step := range steps {
		names = append(names, step.Name)
	}
	return strings.Join(names, "/")
}

// ValidateExcludedPathRegex compiles the pattern before any NiFi call.
func ValidateExcludedPathRegex(pattern string) error {
	_, err := newExclusionFilter(Settings{ExcludedPathRegex: pattern})
	return err
}
