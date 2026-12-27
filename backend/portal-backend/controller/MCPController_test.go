package controller

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"testing"

	"github.com/Netcracker/qubership-apihub/backend/portal-backend/config"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/service"
	"github.com/shaj13/go-guardian/v2/auth"
	"github.com/stretchr/testify/require"
)

type mcpControllerSystemInfoStub struct {
	service.SystemInfoService
}

func (mcpControllerSystemInfoStub) GetAiMCPConfig() config.MCPConfig {
	return config.MCPConfig{}
}

type mcpControllerMonitoringStub struct {
	service.MonitoringService
}

func (mcpControllerMonitoringStub) IncreaseBusinessMetricCounter(_ string, _, _ string) {}

func TestMCPControllerSkillsExtensionAndToolsOverHTTP(t *testing.T) {
	// NewMCPService loads static/templates/resources/mcp relative to cwd.
	// Switch to portal-backend root for the duration of this test.
	origWD, err := os.Getwd()
	require.NoError(t, err)
	require.NoError(t, os.Chdir(".."))
	t.Cleanup(func() {
		_ = os.Chdir(origWD)
	})

	mcpSvc := service.NewMCPService(
		mcpControllerSystemInfoStub{},
		nil,
		nil,
		nil,
		mcpControllerMonitoringStub{},
		nil,
		nil,
		nil,
	)
	ctrl := NewMCPController(mcpSvc)
	mcpHandler := ctrl.MakeMCPServer()
	ts := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		user := auth.NewDefaultUser("test-user", "test-user", nil, nil)
		mcpHandler.ServeHTTP(w, auth.RequestWithUser(user, r))
	}))
	defer ts.Close()

	postJSON := func(body string, sessionID string) (*http.Response, []byte) {
		t.Helper()
		req, err := http.NewRequest(http.MethodPost, ts.URL, bytes.NewBufferString(body))
		require.NoError(t, err)
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("Accept", "application/json, text/event-stream")
		if sessionID != "" {
			req.Header.Set("Mcp-Session-Id", sessionID)
		}
		resp, err := http.DefaultClient.Do(req)
		require.NoError(t, err)
		defer resp.Body.Close()
		raw, err := io.ReadAll(resp.Body)
		require.NoError(t, err)
		return resp, raw
	}

	// 1. Initialize handshake advertises io.modelcontextprotocol/skills.
	initHTTP, initRaw := postJSON(`{
		"jsonrpc": "2.0",
		"id": 1,
		"method": "initialize",
		"params": {
			"protocolVersion": "2025-11-25",
			"capabilities": {},
			"clientInfo": {"name": "http-test", "version": "1.0.0"}
		}
	}`, "")
	require.Equal(t, http.StatusOK, initHTTP.StatusCode)
	sessionID := initHTTP.Header.Get("Mcp-Session-Id")

	var initResp struct {
		Result struct {
			Capabilities struct {
				Extensions map[string]any `json:"extensions"`
			} `json:"capabilities"`
		} `json:"result"`
	}
	require.NoError(t, json.Unmarshal(initRaw, &initResp))
	require.Contains(t, initResp.Result.Capabilities.Extensions, "io.modelcontextprotocol/skills")

	// 2. Native SEP-2640 skills/list over Streamable HTTP.
	listHTTP, listRaw := postJSON(`{"jsonrpc":"2.0","id":2,"method":"skills/list"}`, sessionID)
	require.Equal(t, http.StatusOK, listHTTP.StatusCode)
	require.Equal(t, "application/json", listHTTP.Header.Get("Content-Type"))

	var listResp struct {
		Result service.ListSkillsResult `json:"result"`
	}
	require.NoError(t, json.Unmarshal(listRaw, &listResp))
	require.Equal(t, "complete", listResp.Result.ResultType)
	require.Len(t, listResp.Result.Skills, 2)

	// 3. Native SEP-2640 skills/get + resources/read digest verification.
	getHTTP, getRaw := postJSON(`{"jsonrpc":"2.0","id":3,"method":"skills/get","params":{"uri":"skill://apihub-create-package/SKILL.md"}}`, sessionID)
	require.Equal(t, http.StatusOK, getHTTP.StatusCode)

	var getResp struct {
		Result service.GetSkillResult `json:"result"`
	}
	require.NoError(t, json.Unmarshal(getRaw, &getResp))
	require.Equal(t, "skill://apihub-create-package/SKILL.md", getResp.Result.Skill.URI)

	var entryManifest service.SkillFileManifest
	for _, f := range getResp.Result.Skill.Resources {
		if f.URI == getResp.Result.Skill.URI {
			entryManifest = f
			break
		}
	}
	require.NotEmpty(t, entryManifest.Digest)

	readHTTP, readRaw := postJSON(`{"jsonrpc":"2.0","id":4,"method":"resources/read","params":{"uri":"skill://apihub-create-package/SKILL.md"}}`, sessionID)
	require.Equal(t, http.StatusOK, readHTTP.StatusCode)

	var readResp struct {
		Result struct {
			Contents []struct {
				URI  string `json:"uri"`
				Text string `json:"text"`
			} `json:"contents"`
		} `json:"result"`
	}
	require.NoError(t, json.Unmarshal(readRaw, &readResp))
	require.Len(t, readResp.Result.Contents, 1)
	sum := sha256.Sum256([]byte(readResp.Result.Contents[0].Text))
	require.Equal(t, entryManifest.Digest, "sha256:"+hex.EncodeToString(sum[:]))
	require.Equal(t, entryManifest.Size, int64(len(readResp.Result.Contents[0].Text)))

	// 4. Universal tool wrapper call over Streamable HTTP.
	toolHTTP, toolRaw := postJSON(`{
		"jsonrpc": "2.0",
		"id": 5,
		"method": "tools/call",
		"params": {
			"name": "get_skill",
			"arguments": {
				"name": "apihub-publish-version",
				"path": "reference.md"
			}
		}
	}`, sessionID)
	require.Equal(t, http.StatusOK, toolHTTP.StatusCode)

	var toolResp struct {
		Result struct {
			IsError           bool           `json:"isError"`
			StructuredContent map[string]any `json:"structuredContent"`
		} `json:"result"`
	}
	require.NoError(t, json.Unmarshal(toolRaw, &toolResp))
	require.False(t, toolResp.Result.IsError)
	require.Equal(t, "apihub-publish-version", toolResp.Result.StructuredContent["name"])
	require.Equal(t, "reference.md", toolResp.Result.StructuredContent["path"])
	require.NotEmpty(t, toolResp.Result.StructuredContent["content"])
}
