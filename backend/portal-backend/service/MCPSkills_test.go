package service

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"os"
	"path/filepath"
	"testing"

	"github.com/Netcracker/qubership-apihub/backend/portal-backend/metrics"
	"github.com/mark3labs/mcp-go/mcp"
	"github.com/stretchr/testify/require"
)

func bundledMCPAssetsForTest(t *testing.T) *mcpAssets {
	t.Helper()
	fallbackDirs := make([]string, len(defaultBundledSkillSourceDirs))
	for i, dir := range defaultBundledSkillSourceDirs {
		fallbackDirs[i] = filepath.Join("..", dir)
	}
	assets := loadMCPAssets(filepath.Join("..", "static", "templates", "resources", "mcp"), fallbackDirs...)
	require.NotNil(t, assets)
	return assets
}

func TestBundledSkillsLoadAndValidate(t *testing.T) {
	assets := bundledMCPAssetsForTest(t)
	skills := assets.ListSkills()
	require.Len(t, skills, 2)
	require.Equal(t, "apihub-create-package", skills[0].Name)
	require.Equal(t, "apihub-publish-version", skills[1].Name)

	for _, skill := range skills {
		require.Equal(t, "skill://"+skill.Name+"/SKILL.md", skill.URI)
		require.NotEmpty(t, skill.Description)
		require.Equal(t, skill.Name, skill.Frontmatter["name"])
		require.Equal(t, skill.Description, skill.Frontmatter["description"])
		require.NotEmpty(t, skill.Files)

		foundEntry := false
		for _, f := range skill.Files {
			require.True(t, len(f.Bytes) > 0, "file %s should not be empty", f.RelPath)
			require.Equal(t, int64(len(f.Bytes)), f.Size)
			sum := sha256.Sum256(f.Bytes)
			require.Equal(t, "sha256:"+hex.EncodeToString(sum[:]), f.Digest)
			if f.RelPath == mcpSkillEntryFile {
				foundEntry = true
			}
		}
		require.True(t, foundEntry, "skill %s manifest must include SKILL.md", skill.Name)
	}

	createPkg, ok := assets.Skill("apihub-create-package")
	require.True(t, ok)
	require.Contains(t, createPkg.filesByRelPath, "reference.md")
	require.Contains(t, createPkg.filesByRelPath, "scripts/plan_tree.py")
	require.Equal(t, "text/x-python", createPkg.filesByRelPath["scripts/plan_tree.py"].MIMEType)
	require.Equal(t, "text/x-shellscript", createPkg.filesByRelPath["scripts/create_plan.sh"].MIMEType)

	publishVer, ok := assets.Skill("apihub-publish-version")
	require.True(t, ok)
	require.Contains(t, publishVer.filesByRelPath, "reference.md")
	require.Contains(t, publishVer.filesByRelPath, "scripts/zip_sources.py")
	require.Contains(t, publishVer.filesByRelPath, "scripts/poll_build.sh")
}

func TestReadSkillsDirSkipsInvalidDirectories(t *testing.T) {
	root := t.TempDir()
	skillsDir := filepath.Join(root, mcpAssetsSkillsSubdir)
	require.NoError(t, os.MkdirAll(skillsDir, 0o755))

	writeFile := func(rel, content string) {
		full := filepath.Join(skillsDir, rel)
		require.NoError(t, os.MkdirAll(filepath.Dir(full), 0o755))
		require.NoError(t, os.WriteFile(full, []byte(content), 0o644))
	}

	// Valid skill.
	writeFile("valid-skill/SKILL.md", "---\nname: valid-skill\ndescription: A valid test skill.\n---\n# Valid\n")
	// Missing SKILL.md.
	writeFile("no-entry/reference.md", "orphan file")
	// Name does not match directory.
	writeFile("wrong-dir/SKILL.md", "---\nname: other-name\ndescription: Mismatched name.\n---\n")
	// Uppercase name violates Agent Skills naming rules.
	writeFile("BadCase/SKILL.md", "---\nname: BadCase\ndescription: Uppercase name.\n---\n")
	// Missing description.
	writeFile("no-desc/SKILL.md", "---\nname: no-desc\n---\n")
	// Missing frontmatter delimiter.
	writeFile("no-frontmatter/SKILL.md", "# Plain markdown\n")

	assets := loadMCPAssets(root)
	skills := assets.ListSkills()
	require.Len(t, skills, 1)
	require.Equal(t, "valid-skill", skills[0].Name)
}

func TestSkillsPrimaryDirOverridesFallback(t *testing.T) {
	primaryRoot := t.TempDir()
	fallbackRoot := t.TempDir()

	writeSkill := func(base, name, desc string) string {
		dir := filepath.Join(base, name)
		require.NoError(t, os.MkdirAll(dir, 0o755))
		content := "---\nname: " + name + "\ndescription: " + desc + "\n---\n# " + name + "\n"
		require.NoError(t, os.WriteFile(filepath.Join(dir, mcpSkillEntryFile), []byte(content), 0o644))
		return dir
	}

	writeSkill(filepath.Join(primaryRoot, mcpAssetsSkillsSubdir), "skill-a", "From primary override.")
	fbA := writeSkill(fallbackRoot, "skill-a", "From fallback source.")
	fbB := writeSkill(fallbackRoot, "skill-b", "Only in fallback source.")

	assets := loadMCPAssets(primaryRoot, fbA, fbB)
	skills := assets.ListSkills()
	require.Len(t, skills, 2)
	require.Equal(t, "From primary override.", skills[0].Description)
	require.Equal(t, "Only in fallback source.", skills[1].Description)
}

func TestMCPServerAdvertisesSkillsExtensionAndResources(t *testing.T) {
	m := mcpService{
		systemInfoService: mcpSearchSystemInfoStub{},
		monitoringService: &mcpSearchMonitoringStub{},
		assets:            bundledMCPAssetsForTest(t),
	}
	srv := m.MakeMCPServer()

	// Initialize must advertise capabilities.extensions["io.modelcontextprotocol/skills"]
	// and capabilities.resources, and include the bundled skills in instructions.
	initRaw := srv.HandleMessage(context.Background(), []byte(`{
		"jsonrpc": "2.0",
		"id": 1,
		"method": "initialize",
		"params": {
			"protocolVersion": "2025-11-25",
			"capabilities": {},
			"clientInfo": {"name": "test-client", "version": "1.0.0"}
		}
	}`))
	initJSON, err := json.Marshal(initRaw)
	require.NoError(t, err)

	var initResp struct {
		Result struct {
			Capabilities struct {
				Extensions map[string]any `json:"extensions"`
				Resources  map[string]any `json:"resources"`
			} `json:"capabilities"`
			Instructions string `json:"instructions"`
		} `json:"result"`
	}
	require.NoError(t, json.Unmarshal(initJSON, &initResp))
	require.Contains(t, initResp.Result.Capabilities.Extensions, mcpExtensionSkills)
	require.NotNil(t, initResp.Result.Capabilities.Resources)
	require.Contains(t, initResp.Result.Instructions, "apihub-create-package")
	require.Contains(t, initResp.Result.Instructions, "apihub-publish-version")

	// Universal tool wrappers are registered on the MCP server, but not on internal AI Chat.
	require.NotNil(t, srv.GetTool(ToolNameListSkills))
	require.NotNil(t, srv.GetTool(ToolNameGetSkill))
	for _, llmTool := range m.MakeLLMTools() {
		require.NotEqual(t, ToolNameListSkills, llmTool.Name)
		require.NotEqual(t, ToolNameGetSkill, llmTool.Name)
	}

	// Reading a skill file via standard resources/read must return exact bytes matching the digest.
	publishSkill, ok := m.assets.Skill("apihub-publish-version")
	require.True(t, ok)
	entryFile := publishSkill.filesByRelPath[mcpSkillEntryFile]

	readRaw := srv.HandleMessage(context.Background(), []byte(`{
		"jsonrpc": "2.0",
		"id": 2,
		"method": "resources/read",
		"params": {"uri": "skill://apihub-publish-version/SKILL.md"}
	}`))
	readJSON, err := json.Marshal(readRaw)
	require.NoError(t, err)

	var readResp struct {
		Result struct {
			Contents []struct {
				URI      string `json:"uri"`
				MIMEType string `json:"mimeType"`
				Text     string `json:"text"`
			} `json:"contents"`
		} `json:"result"`
	}
	require.NoError(t, json.Unmarshal(readJSON, &readResp))
	require.Len(t, readResp.Result.Contents, 1)
	require.Equal(t, entryFile.URI, readResp.Result.Contents[0].URI)
	require.Equal(t, "text/markdown", readResp.Result.Contents[0].MIMEType)
	sum := sha256.Sum256([]byte(readResp.Result.Contents[0].Text))
	require.Equal(t, entryFile.Digest, "sha256:"+hex.EncodeToString(sum[:]))
	require.Equal(t, entryFile.Size, int64(len(readResp.Result.Contents[0].Text)))
}

func TestMCPServerWithoutSkillsOmitsExtensionAndTools(t *testing.T) {
	m := mcpService{
		systemInfoService: mcpSearchSystemInfoStub{},
		monitoringService: &mcpSearchMonitoringStub{},
		assets:            loadMCPAssets(t.TempDir()),
	}
	srv := m.MakeMCPServer()

	require.Nil(t, srv.GetTool(ToolNameListSkills))
	require.Nil(t, srv.GetTool(ToolNameGetSkill))

	initRaw := srv.HandleMessage(context.Background(), []byte(`{
		"jsonrpc": "2.0",
		"id": 1,
		"method": "initialize",
		"params": {
			"protocolVersion": "2025-11-25",
			"capabilities": {},
			"clientInfo": {"name": "test-client", "version": "1.0.0"}
		}
	}`))
	initJSON, err := json.Marshal(initRaw)
	require.NoError(t, err)
	require.NotContains(t, string(initJSON), mcpExtensionSkills)

	resp, handled := m.HandleSkillsMessage(context.Background(), []byte(`{"jsonrpc":"2.0","id":1,"method":"skills/list"}`))
	require.False(t, handled)
	require.Nil(t, resp)
}

func TestHandleSkillsMessage(t *testing.T) {
	m := mcpService{
		assets: bundledMCPAssetsForTest(t),
	}

	t.Run("skills/list returns complete manifest list", func(t *testing.T) {
		resp, handled := m.HandleSkillsMessage(context.Background(), []byte(`{"jsonrpc":"2.0","id":10,"method":"skills/list"}`))
		require.True(t, handled)
		raw, err := json.Marshal(resp)
		require.NoError(t, err)

		var decoded struct {
			JSONRPC string           `json:"jsonrpc"`
			ID      int              `json:"id"`
			Result  ListSkillsResult `json:"result"`
		}
		require.NoError(t, json.Unmarshal(raw, &decoded))
		require.Equal(t, "2.0", decoded.JSONRPC)
		require.Equal(t, 10, decoded.ID)
		require.Equal(t, mcpSkillResultTypeComplete, decoded.Result.ResultType)
		require.Len(t, decoded.Result.Skills, 2)
		require.Equal(t, "skill://apihub-create-package/SKILL.md", decoded.Result.Skills[0].URI)
		require.Equal(t, "skill://apihub-publish-version/SKILL.md", decoded.Result.Skills[1].URI)
	})

	t.Run("skills/list rejects unknown cursor", func(t *testing.T) {
		resp, handled := m.HandleSkillsMessage(context.Background(), []byte(`{"jsonrpc":"2.0","id":"req-1","method":"skills/list","params":{"cursor":"bad"}}`))
		require.True(t, handled)
		errResp, ok := resp.(mcp.JSONRPCError)
		require.True(t, ok)
		require.Equal(t, mcp.INVALID_PARAMS, errResp.Error.Code)
	})

	t.Run("skills/get returns requested skill", func(t *testing.T) {
		resp, handled := m.HandleSkillsMessage(context.Background(), []byte(`{"jsonrpc":"2.0","id":11,"method":"skills/get","params":{"uri":"skill://apihub-create-package/SKILL.md"}}`))
		require.True(t, handled)
		raw, err := json.Marshal(resp)
		require.NoError(t, err)

		var decoded struct {
			Result GetSkillResult `json:"result"`
		}
		require.NoError(t, json.Unmarshal(raw, &decoded))
		require.Equal(t, mcpSkillResultTypeComplete, decoded.Result.ResultType)
		require.Equal(t, "skill://apihub-create-package/SKILL.md", decoded.Result.Skill.URI)
		require.Equal(t, "apihub-create-package", decoded.Result.Skill.Frontmatter["name"])
		require.NotEmpty(t, decoded.Result.Skill.Resources)
	})

	t.Run("skills/get returns INVALID_PARAMS for unknown uri", func(t *testing.T) {
		resp, handled := m.HandleSkillsMessage(context.Background(), []byte(`{"jsonrpc":"2.0","id":12,"method":"skills/get","params":{"uri":"skill://does-not-exist/SKILL.md"}}`))
		require.True(t, handled)
		errResp, ok := resp.(mcp.JSONRPCError)
		require.True(t, ok)
		require.Equal(t, mcp.INVALID_PARAMS, errResp.Error.Code)
	})

	t.Run("non-skill methods pass through", func(t *testing.T) {
		resp, handled := m.HandleSkillsMessage(context.Background(), []byte(`{"jsonrpc":"2.0","id":13,"method":"tools/list"}`))
		require.False(t, handled)
		require.Nil(t, resp)
	})
}

func TestSkillTools(t *testing.T) {
	monitoring := &mcpSearchMonitoringStub{}
	m := mcpService{
		monitoringService: monitoring,
		assets:            bundledMCPAssetsForTest(t),
	}

	t.Run("list_skills returns bundled skills", func(t *testing.T) {
		res, err := m.ExecuteListSkillsTool(context.Background(), mcp.CallToolRequest{})
		require.NoError(t, err)
		require.False(t, res.IsError)
		require.Equal(t, metrics.MCPListSkillsToolCalled, monitoring.metric)

		payload, ok := res.StructuredContent.(map[string]any)
		require.True(t, ok)
		skills, ok := payload["skills"].([]map[string]any)
		require.True(t, ok)
		require.Len(t, skills, 2)
		require.Equal(t, "apihub-create-package", skills[0]["name"])
		require.Equal(t, "apihub-publish-version", skills[1]["name"])
	})

	t.Run("get_skill defaults to SKILL.md", func(t *testing.T) {
		res, err := m.ExecuteGetSkillTool(context.Background(), mcp.CallToolRequest{
			Params: mcp.CallToolParams{
				Arguments: map[string]any{"name": "apihub-create-package"},
			},
		})
		require.NoError(t, err)
		require.False(t, res.IsError)
		require.Equal(t, metrics.MCPGetSkillToolCalled, monitoring.metric)
		require.Equal(t, "apihub-create-package", monitoring.key)

		payload := res.StructuredContent.(map[string]any)
		require.Equal(t, "SKILL.md", payload["path"])
		require.Equal(t, "skill://apihub-create-package/SKILL.md", payload["uri"])
		require.Contains(t, payload["content"].(string), "Creating packages and groups in APIHUB")
	})

	t.Run("get_skill fetches nested script file", func(t *testing.T) {
		res, err := m.ExecuteGetSkillTool(context.Background(), mcp.CallToolRequest{
			Params: mcp.CallToolParams{
				Arguments: map[string]any{
					"name": "apihub-publish-version",
					"path": "scripts/zip_sources.py",
				},
			},
		})
		require.NoError(t, err)
		require.False(t, res.IsError)

		payload := res.StructuredContent.(map[string]any)
		require.Equal(t, "scripts/zip_sources.py", payload["path"])
		require.Equal(t, "text/x-python", payload["mimeType"])
		require.NotEmpty(t, payload["content"].(string))
	})

	t.Run("get_skill rejects path traversal and unknown targets", func(t *testing.T) {
		for _, tc := range []struct {
			name string
			args map[string]any
			want string
		}{
			{"unknown skill", map[string]any{"name": "nope"}, "unknown skill"},
			{"unknown file", map[string]any{"name": "apihub-create-package", "path": "missing.md"}, "not found"},
			{"traversal", map[string]any{"name": "apihub-create-package", "path": "../apihub-publish-version/SKILL.md"}, "must stay inside"},
			{"absolute", map[string]any{"name": "apihub-create-package", "path": "/etc/passwd"}, "must be relative"},
		} {
			t.Run(tc.name, func(t *testing.T) {
				res, err := m.ExecuteGetSkillTool(context.Background(), mcp.CallToolRequest{
					Params: mcp.CallToolParams{Arguments: tc.args},
				})
				require.NoError(t, err)
				require.True(t, res.IsError)
				require.Contains(t, res.Content[0].(mcp.TextContent).Text, tc.want)
			})
		}
	})
}
