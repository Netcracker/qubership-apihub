package nifi

import "testing"

func TestExclusionFilterHost(t *testing.T) {
	filter, err := newExclusionFilter(Settings{ExcludedHosts: []string{"API.Example.COM:8443"}})
	if err != nil {
		t.Fatal(err)
	}
	info := map[string]interface{}{
		"url":  "http://api.example.com:8080/path",
		"path": "/path",
	}
	blocked, _ := filter.excludeREST(dirOutbound, apiTypeREST, "p", "id", nil, "g", "gid", info)
	if !blocked {
		t.Fatal("expected host exclusion")
	}
}
