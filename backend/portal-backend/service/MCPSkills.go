package service

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"net/url"
	"os"
	"path"
	"path/filepath"
	"sort"
	"strings"
	"unicode"
	"unicode/utf8"

	"github.com/Netcracker/qubership-apihub/backend/portal-backend/metrics"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/secctx"
	"github.com/mark3labs/mcp-go/mcp"
	log "github.com/sirupsen/logrus"
	"gopkg.in/yaml.v3"
)

const (
	mcpAssetsSkillsSubdir = "skills"
	mcpSkillEntryFile     = "SKILL.md"

	// mcpExtensionSkills is the SEP-2640 extension identifier advertised under
	// capabilities.extensions when at least one skill is loaded.
	mcpExtensionSkills = "io.modelcontextprotocol/skills"

	mcpMethodSkillsList = "skills/list"
	mcpMethodSkillsGet  = "skills/get"

	mcpSkillURIScheme          = "skill"
	mcpSkillResultTypeComplete = "complete"

	// Agent Skills frontmatter limits enforced by SEP-2640 clients.
	mcpSkillMaxNameLength        = 64
	mcpSkillMaxDescriptionLength = 1024

	ToolNameListSkills = "list_skills"
	ToolNameGetSkill   = "get_skill"
)

// defaultBundledSkillSourceDirs points at the single-source APM skill directories
// in the repository root for local runs and tests executed from backend/portal-backend/.
// In the container image, Dockerfile copies these directories into
// static/templates/resources/mcp/skills/, which takes precedence and lets downstream
// images override skills without rebuilding Go code.
var defaultBundledSkillSourceDirs = []string{
	"../../agent-packages/apihub-create-package/.apm/skills/apihub-create-package",
	"../../agent-packages/apihub-publish-version/.apm/skills/apihub-publish-version",
}

// mcpSkill is the in-memory snapshot of one validated skill directory loaded
// from static/templates/resources/mcp/skills/<name>/.
type mcpSkill struct {
	Name           string
	Description    string
	URI            string
	Frontmatter    map[string]any
	Files          []mcpSkillFile
	filesByRelPath map[string]mcpSkillFile
}

// mcpSkillFile is one file belonging to a bundled skill, together with the
// digest and byte length published in the SEP-2640 manifest.
type mcpSkillFile struct {
	RelPath  string
	URI      string
	MIMEType string
	Digest   string
	Size     int64
	Bytes    []byte
}

// SkillFileManifest is one file entry in a SEP-2640 skill manifest.
type SkillFileManifest struct {
	URI    string `json:"uri"`
	Digest string `json:"digest"`
	Size   int64  `json:"size"`
}

// SkillEntry is one entry returned by skills/list and skills/get.
type SkillEntry struct {
	URI         string              `json:"uri"`
	Frontmatter map[string]any      `json:"frontmatter"`
	Resources   []SkillFileManifest `json:"resources"`
}

// ListSkillsResult is the SEP-2640 skills/list response payload.
type ListSkillsResult struct {
	ResultType string       `json:"resultType"`
	Skills     []SkillEntry `json:"skills"`
}

// GetSkillResult is the SEP-2640 skills/get response payload.
type GetSkillResult struct {
	ResultType string     `json:"resultType"`
	Skill      SkillEntry `json:"skill"`
}

func (s mcpSkill) toSkillEntry() SkillEntry {
	resources := make([]SkillFileManifest, len(s.Files))
	for i, f := range s.Files {
		resources[i] = SkillFileManifest{
			URI:    f.URI,
			Digest: f.Digest,
			Size:   f.Size,
		}
	}
	return SkillEntry{
		URI:         s.URI,
		Frontmatter: s.Frontmatter,
		Resources:   resources,
	}
}

// readSkillsDir loads every direct subdirectory of dir that contains a valid
// SKILL.md entry file, then loads any explicit fallback skill directories whose
// skill name is not already present. Invalid skill directories are logged and
// skipped so one malformed directory does not prevent other skills from loading.
func readSkillsDir(dir string, fallbackSkillDirs ...string) (map[string]mcpSkill, map[string]mcpSkill) {
	byName := map[string]mcpSkill{}
	byURI := map[string]mcpSkill{}

	entries, err := os.ReadDir(dir)
	if err != nil {
		if !errors.Is(err, fs.ErrNotExist) {
			log.Warnf("Failed to read MCP skills directory %s: %v", dir, err)
		} else if len(fallbackSkillDirs) == 0 {
			log.Warnf("MCP skills directory not found, skipping: %s", dir)
		}
	} else {
		for _, entry := range entries {
			if !entry.IsDir() {
				continue
			}
			skillDir := filepath.Join(dir, entry.Name())
			skill, loadErr := loadSkillDirectory(skillDir, entry.Name())
			if loadErr != nil {
				log.Errorf("Skipping invalid MCP skill directory %s: %v", skillDir, loadErr)
				continue
			}
			byName[skill.Name] = skill
			byURI[skill.URI] = skill
		}
	}

	for _, fallbackDir := range fallbackSkillDirs {
		info, statErr := os.Stat(fallbackDir)
		if statErr != nil || !info.IsDir() {
			continue
		}
		dirName := filepath.Base(filepath.Clean(fallbackDir))
		if _, exists := byName[dirName]; exists {
			continue
		}
		skill, loadErr := loadSkillDirectory(fallbackDir, dirName)
		if loadErr != nil {
			log.Errorf("Skipping invalid fallback MCP skill directory %s: %v", fallbackDir, loadErr)
			continue
		}
		byName[skill.Name] = skill
		byURI[skill.URI] = skill
	}

	return byName, byURI
}

func loadSkillDirectory(skillDir, dirName string) (mcpSkill, error) {
	entryPath := filepath.Join(skillDir, mcpSkillEntryFile)
	entryBytes, err := os.ReadFile(entryPath)
	if err != nil {
		return mcpSkill{}, fmt.Errorf("read %s: %w", mcpSkillEntryFile, err)
	}

	frontmatter, err := parseSkillFrontmatter(entryBytes)
	if err != nil {
		return mcpSkill{}, fmt.Errorf("parse %s frontmatter: %w", mcpSkillEntryFile, err)
	}

	name, _ := frontmatter["name"].(string)
	if err := validateSkillName(name); err != nil {
		return mcpSkill{}, err
	}
	if name != dirName {
		return mcpSkill{}, fmt.Errorf("frontmatter name %q does not match directory name %q", name, dirName)
	}

	description, _ := frontmatter["description"].(string)
	if description == "" {
		return mcpSkill{}, errors.New("frontmatter description is missing")
	}
	if utf8.RuneCountInString(description) > mcpSkillMaxDescriptionLength {
		return mcpSkill{}, fmt.Errorf("frontmatter description exceeds %d characters", mcpSkillMaxDescriptionLength)
	}

	var files []mcpSkillFile
	filesByRelPath := map[string]mcpSkillFile{}
	err = filepath.WalkDir(skillDir, func(filePath string, d fs.DirEntry, walkErr error) error {
		if walkErr != nil {
			return walkErr
		}
		if d.IsDir() {
			return nil
		}
		if !d.Type().IsRegular() {
			return nil
		}
		relOS, err := filepath.Rel(skillDir, filePath)
		if err != nil {
			return err
		}
		relSlash := filepath.ToSlash(relOS)
		raw, err := os.ReadFile(filePath)
		if err != nil {
			return err
		}
		sum := sha256.Sum256(raw)
		sf := mcpSkillFile{
			RelPath:  relSlash,
			URI:      buildSkillFileURI(name, relSlash),
			MIMEType: mimeTypeForFilename(relSlash),
			Digest:   "sha256:" + hex.EncodeToString(sum[:]),
			Size:     int64(len(raw)),
			Bytes:    raw,
		}
		files = append(files, sf)
		filesByRelPath[relSlash] = sf
		return nil
	})
	if err != nil {
		return mcpSkill{}, fmt.Errorf("walk skill files: %w", err)
	}

	sort.Slice(files, func(i, j int) bool {
		return files[i].RelPath < files[j].RelPath
	})

	return mcpSkill{
		Name:           name,
		Description:    description,
		URI:            buildSkillFileURI(name, mcpSkillEntryFile),
		Frontmatter:    frontmatter,
		Files:          files,
		filesByRelPath: filesByRelPath,
	}, nil
}

func buildSkillFileURI(skillName, relSlash string) string {
	parts := strings.Split(relSlash, "/")
	escaped := make([]string, len(parts))
	for i, part := range parts {
		escaped[i] = url.PathEscape(part)
	}
	return mcpSkillURIScheme + "://" + url.PathEscape(skillName) + "/" + strings.Join(escaped, "/")
}

// parseSkillFrontmatter extracts the YAML frontmatter block from a SKILL.md
// file and returns it as a JSON-compatible map.
func parseSkillFrontmatter(content []byte) (map[string]any, error) {
	normalized := strings.ReplaceAll(string(content), "\r\n", "\n")
	if !strings.HasPrefix(normalized, "---\n") {
		return nil, errors.New("missing opening YAML frontmatter delimiter")
	}
	rest := normalized[len("---\n"):]
	lines := strings.Split(rest, "\n")
	endIdx := -1
	for i, line := range lines {
		if line == "---" || line == "..." {
			endIdx = i
			break
		}
	}
	if endIdx < 0 {
		return nil, errors.New("missing closing YAML frontmatter delimiter")
	}

	yamlBlock := strings.Join(lines[:endIdx], "\n")
	var parsed map[string]any
	if err := yaml.Unmarshal([]byte(yamlBlock), &parsed); err != nil {
		return nil, err
	}
	if parsed == nil {
		return nil, errors.New("frontmatter is empty")
	}
	return parsed, nil
}

// validateSkillName enforces the Agent Skills naming constraints: 1-64 Unicode
// characters using lowercase letters, numbers, or hyphens, with no leading,
// trailing, or consecutive hyphens.
func validateSkillName(name string) error {
	if name == "" {
		return errors.New("frontmatter name is missing")
	}
	if utf8.RuneCountInString(name) > mcpSkillMaxNameLength {
		return fmt.Errorf("frontmatter name %q exceeds %d characters", name, mcpSkillMaxNameLength)
	}
	if name != strings.ToLower(name) {
		return fmt.Errorf("frontmatter name %q must be lowercase", name)
	}
	if strings.HasPrefix(name, "-") || strings.HasSuffix(name, "-") {
		return fmt.Errorf("frontmatter name %q must not start or end with a hyphen", name)
	}
	if strings.Contains(name, "--") {
		return fmt.Errorf("frontmatter name %q must not contain consecutive hyphens", name)
	}
	for _, r := range name {
		if r != '-' && !unicode.IsLetter(r) && !unicode.IsNumber(r) {
			return fmt.Errorf("frontmatter name %q must contain only lowercase letters, numbers, and hyphens", name)
		}
	}
	return nil
}

// HandleSkillsMessage handles native SEP-2640 JSON-RPC requests (skills/list
// and skills/get). Messages for other methods, or any message when no skills
// are loaded, return handled=false so the underlying MCP server processes them.
func (m mcpService) HandleSkillsMessage(ctx context.Context, rawBody []byte) (mcp.JSONRPCMessage, bool) {
	if m.assets == nil || len(m.assets.ListSkills()) == 0 {
		return nil, false
	}

	var envelope struct {
		JSONRPC string          `json:"jsonrpc"`
		Method  string          `json:"method"`
		RawID   json.RawMessage `json:"id,omitempty"`
		Params  json.RawMessage `json:"params,omitempty"`
	}
	if err := json.Unmarshal(rawBody, &envelope); err != nil {
		return nil, false
	}
	if envelope.Method != mcpMethodSkillsList && envelope.Method != mcpMethodSkillsGet {
		return nil, false
	}

	var id mcp.RequestId
	hasID := len(bytes.TrimSpace(envelope.RawID)) > 0
	if hasID {
		if err := json.Unmarshal(envelope.RawID, &id); err != nil {
			return mcp.NewJSONRPCError(mcp.RequestId{}, mcp.INVALID_REQUEST, "Invalid request id", nil), true
		}
	}

	if envelope.JSONRPC != mcp.JSONRPC_VERSION {
		return mcp.NewJSONRPCError(id, mcp.INVALID_REQUEST, "Invalid JSON-RPC version", nil), true
	}

	if !hasID {
		// Notification without id requires no JSON-RPC response body.
		return nil, true
	}

	switch envelope.Method {
	case mcpMethodSkillsList:
		return m.handleSkillsList(ctx, id, envelope.Params), true
	case mcpMethodSkillsGet:
		return m.handleSkillsGet(ctx, id, envelope.Params), true
	default:
		return nil, false
	}
}

func (m mcpService) handleSkillsList(_ context.Context, id mcp.RequestId, rawParams json.RawMessage) mcp.JSONRPCMessage {
	if trimmed := bytes.TrimSpace(rawParams); len(trimmed) > 0 && !bytes.Equal(trimmed, []byte("null")) {
		var params struct {
			Cursor string `json:"cursor,omitempty"`
		}
		if err := json.Unmarshal(trimmed, &params); err != nil {
			return mcp.NewJSONRPCError(id, mcp.INVALID_PARAMS, fmt.Sprintf("Invalid skills/list params: %v", err), nil)
		}
		if params.Cursor != "" {
			return mcp.NewJSONRPCError(id, mcp.INVALID_PARAMS, fmt.Sprintf("Invalid pagination cursor: %q", params.Cursor), nil)
		}
	}

	skills := m.assets.ListSkills()
	entries := make([]SkillEntry, len(skills))
	for i, s := range skills {
		entries[i] = s.toSkillEntry()
	}

	return mcp.JSONRPCResponse{
		JSONRPC: mcp.JSONRPC_VERSION,
		ID:      id,
		Result: ListSkillsResult{
			ResultType: mcpSkillResultTypeComplete,
			Skills:     entries,
		},
	}
}

func (m mcpService) handleSkillsGet(_ context.Context, id mcp.RequestId, rawParams json.RawMessage) mcp.JSONRPCMessage {
	var params struct {
		URI string `json:"uri"`
	}
	if trimmed := bytes.TrimSpace(rawParams); len(trimmed) > 0 {
		if err := json.Unmarshal(trimmed, &params); err != nil {
			return mcp.NewJSONRPCError(id, mcp.INVALID_PARAMS, fmt.Sprintf("Invalid skills/get params: %v", err), nil)
		}
	}
	if params.URI == "" {
		return mcp.NewJSONRPCError(id, mcp.INVALID_PARAMS, "Missing required parameter: uri", nil)
	}

	skill, ok := m.assets.SkillByURI(params.URI)
	if !ok {
		return mcp.NewJSONRPCError(id, mcp.INVALID_PARAMS, fmt.Sprintf("Skill not found: %s", params.URI), nil)
	}

	return mcp.JSONRPCResponse{
		JSONRPC: mcp.JSONRPC_VERSION,
		ID:      id,
		Result: GetSkillResult{
			ResultType: mcpSkillResultTypeComplete,
			Skill:      skill.toSkillEntry(),
		},
	}
}

var (
	listSkillsSchema = json.RawMessage(`{
		"type": "object",
		"properties": {},
		"additionalProperties": false
	}`)

	getSkillSchema = json.RawMessage(`{
		"type": "object",
		"properties": {
			"name": {
				"type": "string",
				"description": "Skill name (for example, apihub-create-package or apihub-publish-version)."
			},
			"path": {
				"type": "string",
				"description": "Relative file path inside the skill directory (for example, reference.md or scripts/plan_tree.py). Defaults to SKILL.md."
			}
		},
		"required": ["name"]
	}`)
)

func buildListSkillsToolDescription(skills []mcpSkill) string {
	var b strings.Builder
	b.WriteString("List bundled APIHUB workflow skills (names, descriptions, SKILL.md URIs, and supporting files).\n\n")
	b.WriteString("Use this tool when your client does not consume the native io.modelcontextprotocol/skills extension directly. Pass a skill name (and optional relative file path) to get_skill to load its instructions or supporting files.\n")
	writeSkillCatalogSection(&b, skills)
	return b.String()
}

func buildGetSkillToolDescription(skills []mcpSkill) string {
	var b strings.Builder
	b.WriteString("Read a bundled APIHUB workflow skill's SKILL.md instructions or one of its supporting files (such as reference.md or scripts/*).\n\n")
	b.WriteString("Use this tool whenever a user's task matches one of the bundled skills below and your client did not load it via the native io.modelcontextprotocol/skills extension. Omit 'path' to read SKILL.md first, then fetch referenced files on demand.\n")
	writeSkillCatalogSection(&b, skills)
	return b.String()
}

func buildMCPInstructionsWithSkills(base string, skills []mcpSkill) string {
	if len(skills) == 0 {
		return base
	}
	var b strings.Builder
	b.WriteString(base)
	b.WriteString("\n\nBUNDLED WORKFLOW SKILLS:\n")
	b.WriteString("This server bundles Agent Skills for APIHUB workflows (including REST API workflows beyond MCP tools). Clients that support io.modelcontextprotocol/skills can discover them via skills/list, skills/get, and resources/read on skill:// URIs; any other client can use list_skills and get_skill.\n")
	for _, s := range skills {
		b.WriteString("- ")
		b.WriteString(s.Name)
		b.WriteString(": ")
		b.WriteString(s.Description)
		b.WriteString("\n")
	}
	return strings.TrimRight(b.String(), "\n")
}

func writeSkillCatalogSection(b *strings.Builder, skills []mcpSkill) {
	if len(skills) == 0 {
		return
	}
	b.WriteString("\nAVAILABLE SKILLS:\n")
	for _, s := range skills {
		b.WriteString("- ")
		b.WriteString(s.Name)
		b.WriteString(": ")
		b.WriteString(s.Description)
		b.WriteString("\n")
	}
}

// ExecuteListSkillsTool executes the list_skills MCP tool.
func (m mcpService) ExecuteListSkillsTool(ctx context.Context, _ mcp.CallToolRequest) (*mcp.CallToolResult, error) {
	if m.monitoringService != nil {
		m.monitoringService.IncreaseBusinessMetricCounter(secctx.GetUserId(ctx), metrics.MCPListSkillsToolCalled, "skills")
	}
	observeMCPToolCall(ctx, ToolNameListSkills, "")

	var skills []mcpSkill
	if m.assets != nil {
		skills = m.assets.ListSkills()
	}

	items := make([]map[string]any, len(skills))
	for i, s := range skills {
		files := make([]map[string]any, len(s.Files))
		for j, f := range s.Files {
			files[j] = map[string]any{
				"path":     f.RelPath,
				"uri":      f.URI,
				"mimeType": f.MIMEType,
				"digest":   f.Digest,
				"size":     f.Size,
			}
		}
		items[i] = map[string]any{
			"name":        s.Name,
			"description": s.Description,
			"uri":         s.URI,
			"files":       files,
		}
	}

	return mcp.NewToolResultStructuredOnly(map[string]any{"skills": items}), nil
}

// ExecuteGetSkillTool executes the get_skill MCP tool.
func (m mcpService) ExecuteGetSkillTool(ctx context.Context, req mcp.CallToolRequest) (*mcp.CallToolResult, error) {
	name, err := req.RequireString("name")
	if err != nil {
		return mcp.NewToolResultError(err.Error()), nil
	}
	relPath := req.GetString("path", mcpSkillEntryFile)
	if relPath == "" {
		relPath = mcpSkillEntryFile
	}

	if m.assets == nil {
		return mcp.NewToolResultError("no skills are bundled on this server"), nil
	}

	skill, ok := m.assets.Skill(name)
	if !ok {
		available := make([]string, 0)
		for _, s := range m.assets.ListSkills() {
			available = append(available, s.Name)
		}
		return mcp.NewToolResultError(fmt.Sprintf("unknown skill %q; available skills: %s", name, strings.Join(available, ", "))), nil
	}

	cleanRel, err := normalizeSkillRelPath(relPath)
	if err != nil {
		return mcp.NewToolResultError(err.Error()), nil
	}

	file, ok := skill.filesByRelPath[cleanRel]
	if !ok {
		availableFiles := make([]string, len(skill.Files))
		for i, f := range skill.Files {
			availableFiles[i] = f.RelPath
		}
		return mcp.NewToolResultError(fmt.Sprintf("file %q not found in skill %q; available files: %s", relPath, name, strings.Join(availableFiles, ", "))), nil
	}

	if m.monitoringService != nil {
		m.monitoringService.IncreaseBusinessMetricCounter(secctx.GetUserId(ctx), metrics.MCPGetSkillToolCalled, name)
	}
	observeMCPToolCall(ctx, ToolNameGetSkill, "")

	availableFiles := make([]string, len(skill.Files))
	for i, f := range skill.Files {
		availableFiles[i] = f.RelPath
	}

	payload := map[string]any{
		"name":     skill.Name,
		"path":     file.RelPath,
		"uri":      file.URI,
		"mimeType": file.MIMEType,
		"digest":   file.Digest,
		"size":     file.Size,
		"content":  string(file.Bytes),
		"files":    availableFiles,
	}

	return mcp.NewToolResultStructuredOnly(payload), nil
}

func normalizeSkillRelPath(relPath string) (string, error) {
	normalized := strings.ReplaceAll(strings.TrimSpace(relPath), "\\", "/")
	if strings.HasPrefix(normalized, "/") {
		return "", fmt.Errorf("invalid skill file path %q: must be relative", relPath)
	}
	cleaned := path.Clean(normalized)
	if cleaned == "." || cleaned == ".." || strings.HasPrefix(cleaned, "../") {
		return "", fmt.Errorf("invalid skill file path %q: must stay inside the skill directory", relPath)
	}
	return cleaned, nil
}
