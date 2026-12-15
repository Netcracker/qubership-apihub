package cip

import (
	"context"
	"fmt"
	"testing"
)

type fakeAPI struct {
	pages  map[int]string
	chains map[string]string
}

func (f fakeAPI) Source() SourceInfo {
	return SourceInfo{BaseURL: "https://cip.example", Realm: "cloud-common"}
}

func (f fakeAPI) PostJSON(_ context.Context, path string, payload any) ([]byte, error) {
	if path != rolesAPI {
		return nil, fmt.Errorf("unexpected path %s", path)
	}
	body, ok := payload.(map[string]int)
	if !ok {
		return nil, fmt.Errorf("unexpected payload %T", payload)
	}
	page, ok := f.pages[body["offset"]]
	if !ok {
		page = `{"offset":0,"roles":[]}`
	}
	return []byte(page), nil
}

func (f fakeAPI) GetJSON(_ context.Context, path string) ([]byte, error) {
	id := path[len(chainAPI):]
	chain, ok := f.chains[id]
	if !ok {
		return nil, fmt.Errorf("call %s: HTTP 404: missing", path)
	}
	return []byte(chain), nil
}

func TestCollectStopsOnEmptyPageAndKeepsChainWarning(t *testing.T) {
	api := fakeAPI{
		pages: map[int]string{
			0: `{"offset":2,"roles":[
				{"chainId":"a","chainName":"A","elementId":"e1","elementName":"in","properties":{"contextPath":"/a","accessControlType":"NONE"}},
				{"chainId":"b","chainName":"B","elementId":"e2","elementName":"in","properties":{"contextPath":"/b","accessControlType":"NONE"}}
			]}`,
			2: `{"offset":2,"roles":[]}`,
		},
		chains: map[string]string{
			"a": `{"id":"a","name":"A","elements":[{"id":"e1","type":"http-trigger","properties":{"httpMethodRestrict":"GET"}}]}`,
		},
	}

	artifact, err := collectWith(context.Background(), api, 2, newAccessControlResolver(Settings{}))
	if err != nil {
		t.Fatalf("collect: %v", err)
	}
	if len(artifact.Triggers) != 2 {
		t.Fatalf("triggers = %d", len(artifact.Triggers))
	}
	if artifact.Totals["chains"] != 2 || artifact.Totals["warnings"] != 1 {
		t.Fatalf("totals = %#v", artifact.Totals)
	}
	if len(artifact.Warnings) != 1 {
		t.Fatalf("warnings = %#v", artifact.Warnings)
	}
	var withMethods int
	for _, trigger := range artifact.Triggers {
		if trigger.ChainID == "a" && len(trigger.Methods) == 1 && trigger.Methods[0] == "GET" {
			withMethods++
		}
	}
	if withMethods != 1 {
		t.Fatalf("expected chain a to keep GET, triggers=%#v", artifact.Triggers)
	}
}

func TestFetchRoleRecordsStopsWhenOffsetDoesNotAdvance(t *testing.T) {
	api := fakeAPI{
		pages: map[int]string{
			0: `{"offset":0,"roles":[{"chainId":"a","chainName":"A","elementId":"e","properties":{"contextPath":"/a"}}]}`,
		},
	}
	records, err := fetchRoleRecords(context.Background(), api)
	if err != nil {
		t.Fatalf("fetch: %v", err)
	}
	if len(records) != 1 {
		t.Fatalf("records = %d", len(records))
	}
}
