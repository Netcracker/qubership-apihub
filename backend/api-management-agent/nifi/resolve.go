package nifi

import (
	"regexp"
	"strings"
)

var (
	bareParamRef   = regexp.MustCompile(`#\{(?:'([a-zA-Z0-9_.-]+)'|([a-zA-Z0-9_.-]+))\}`)
	bareVarRef     = regexp.MustCompile(`\$\{([a-zA-Z0-9_.-]+)\}`)
	elFunctionMark = regexp.MustCompile(`\$?\{[^}]*:[^}]*\}`)
)

type groupScope struct {
	variables            map[string]string
	parameterContextName string
}

type resolver struct {
	rootVariables map[string]string
	contexts      map[string]map[string]string
}

func newResolver() *resolver {
	return &resolver{
		rootVariables: map[string]string{},
		contexts:      map[string]map[string]string{},
	}
}

func (r *resolver) resolve(value string, chain []groupScope) string {
	if value == "" || elFunctionMark.MatchString(value) {
		return value
	}
	escaped := strings.ReplaceAll(value, "##{", "\x00")
	resolved := r.resolveParams(escaped, chain)
	resolved = r.resolveVars(resolved, chain)
	return strings.ReplaceAll(resolved, "\x00", "##{")
}

func (r *resolver) resolveParams(value string, chain []groupScope) string {
	return bareParamRef.ReplaceAllStringFunc(value, func(match string) string {
		parts := bareParamRef.FindStringSubmatch(match)
		if len(parts) < 3 {
			return match
		}
		name := parts[1]
		if name == "" {
			name = parts[2]
		}
		for i := len(chain) - 1; i >= 0; i-- {
			ctxName := strings.TrimSpace(chain[i].parameterContextName)
			if ctxName == "" {
				continue
			}
			if params, ok := r.contexts[ctxName]; ok {
				if v, found := params[name]; found && v != "" {
					return v
				}
			}
		}
		return match
	})
}

func (r *resolver) resolveVars(value string, chain []groupScope) string {
	return bareVarRef.ReplaceAllStringFunc(value, func(match string) string {
		parts := bareVarRef.FindStringSubmatch(match)
		if len(parts) < 2 {
			return match
		}
		name := parts[1]
		for i := len(chain) - 1; i >= 0; i-- {
			if vars := chain[i].variables; vars != nil {
				if v, ok := vars[name]; ok && v != "" {
					return v
				}
			}
		}
		if v, ok := r.rootVariables[name]; ok && v != "" {
			return v
		}
		return match
	})
}
