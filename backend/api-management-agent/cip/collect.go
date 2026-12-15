package cip

import (
	"context"
	"encoding/json"
	"fmt"
	"net/url"
	"sort"
	"sync"
	"time"
)

// Collect reads every http-trigger from the roles catalog, then each chain by id.
// ABAC triggers take their roles from Access Control; a failure there is a warning, not a failed run.
func Collect(ctx context.Context, settings Settings) (Artifact, error) {
	api, err := NewAPI(ctx, settings)
	if err != nil {
		return Artifact{}, err
	}
	return collectWith(ctx, api, settings.workers(), newAccessControlResolver(settings))
}

func collectWith(ctx context.Context, api jsonAPI, workers int, roles abacRoleResolver) (Artifact, error) {
	records, err := fetchRoleRecords(ctx, api)
	if err != nil {
		return Artifact{}, err
	}
	details, warnings := fetchDetails(ctx, api, records, workers)

	triggers := buildTriggers(records, details)
	abacWarnings, abacCounts := resolveAbacRoles(ctx, triggers, roles)
	warnings = append(warnings, abacWarnings...)
	sort.Strings(warnings)

	artifact := Artifact{
		CollectedAt: time.Now().UTC().Format(time.RFC3339),
		Source:      api.Source(),
		Triggers:    triggers,
		Warnings:    warnings,
	}
	artifact.Totals = totalsOf(artifact)
	for key, value := range abacCounts {
		artifact.Totals[key] = value
	}
	return artifact, nil
}

// resolveAbacRoles replaces the roles of every ABAC trigger with the roles of the Access Control
// rules that evaluate its resource. RBAC and NONE triggers keep the roles CIP returned.
func resolveAbacRoles(ctx context.Context, triggers []Trigger, roles abacRoleResolver) ([]string, map[string]int) {
	counts := map[string]int{
		"abacRolesResolved":   0,
		"abacRuleNotFound":    0,
		"accessControlErrors": 0,
	}
	warnings := make([]string, 0)
	accessControlWarned := false
	for i := range triggers {
		trigger := &triggers[i]
		if trigger.AccessControl != "ABAC" {
			continue
		}
		trigger.Roles = []string{}
		resource := ""
		if trigger.AbacResource != nil {
			resource = *trigger.AbacResource
		}
		if resource == "" {
			counts["abacRuleNotFound"]++
			warnings = append(warnings, fmt.Sprintf("chain %s: ABAC trigger %s names no resource", trigger.ChainID, trigger.ElementID))
			continue
		}
		resolved, found, err := roles.RolesFor(ctx, trigger.Abac.ResourceType, trigger.Abac.Operation, resource)
		if err != nil {
			counts["accessControlErrors"]++
			if !accessControlWarned {
				warnings = append(warnings, fmt.Sprintf("access control: %v", err))
				accessControlWarned = true
			}
			continue
		}
		if !found {
			counts["abacRuleNotFound"]++
			warnings = append(warnings, fmt.Sprintf("chain %s: no ABAC rule for resource %s", trigger.ChainID, resource))
			continue
		}
		trigger.Roles = resolved
		if len(resolved) > 0 {
			counts["abacRolesResolved"]++
		}
	}
	return warnings, counts
}

func fetchRoleRecords(ctx context.Context, api jsonAPI) ([]rawRecord, error) {
	records := make([]rawRecord, 0, pageLimit)
	offset := 0
	for page := 0; page < maxPages; page++ {
		payload := map[string]int{"limit": pageLimit, "offset": offset}
		body, err := api.PostJSON(ctx, rolesAPI, payload)
		if err != nil {
			return nil, err
		}
		var response struct {
			Offset int         `json:"offset"`
			Roles  []rawRecord `json:"roles"`
		}
		if err := json.Unmarshal(body, &response); err != nil {
			return nil, fmt.Errorf("parse %s: %w", rolesAPI, err)
		}
		if len(response.Roles) == 0 {
			return records, nil
		}
		records = append(records, response.Roles...)
		if response.Offset <= offset {
			return records, nil
		}
		offset = response.Offset
	}
	return nil, fmt.Errorf("%s: more than %d pages, pagination looks broken", rolesAPI, maxPages)
}

func fetchDetails(ctx context.Context, api jsonAPI, records []rawRecord, workers int) (map[string]rawChain, []string) {
	ids := make([]string, 0, len(records))
	seen := map[string]bool{}
	for _, record := range records {
		if record.ChainID == "" || seen[record.ChainID] {
			continue
		}
		seen[record.ChainID] = true
		ids = append(ids, record.ChainID)
	}
	sort.Strings(ids)

	if workers < 1 {
		workers = defaultWorkers
	}

	var (
		mu       sync.Mutex
		wg       sync.WaitGroup
		details  = make(map[string]rawChain, len(ids))
		warnings = make([]string, 0)
		queue    = make(chan string)
	)
	for worker := 0; worker < workers; worker++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for id := range queue {
				chain, err := fetchChain(ctx, api, id)
				mu.Lock()
				if err != nil {
					warnings = append(warnings, fmt.Sprintf("chain %s: %v", id, err))
				} else {
					details[id] = chain
				}
				mu.Unlock()
			}
		}()
	}
	for _, id := range ids {
		queue <- id
	}
	close(queue)
	wg.Wait()
	sort.Strings(warnings)
	return details, warnings
}

func fetchChain(ctx context.Context, api jsonAPI, id string) (rawChain, error) {
	body, err := api.GetJSON(ctx, chainAPI+url.PathEscape(id))
	if err != nil {
		return rawChain{}, err
	}
	var chain rawChain
	if err := json.Unmarshal(body, &chain); err != nil {
		return rawChain{}, fmt.Errorf("parse chain: %w", err)
	}
	return chain, nil
}
