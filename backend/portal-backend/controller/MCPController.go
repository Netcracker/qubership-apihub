package controller

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"mime"
	"net/http"
	"time"

	"github.com/Netcracker/qubership-apihub/backend/commons-go/logging"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/secctx"
	"github.com/Netcracker/qubership-apihub/backend/portal-backend/service"
	mcpserver "github.com/mark3labs/mcp-go/server"
	log "github.com/sirupsen/logrus"
)

// mcpSkillsMaxRequestBytes bounds the JSON-RPC body buffered while checking
// whether an incoming POST targets the SEP-2640 skills extension methods.
const mcpSkillsMaxRequestBytes = 1 << 20

type MCPController interface {
	MakeMCPServer() http.Handler
}

type mcpControllerImpl struct {
	mcpService service.MCPService
}

func (m mcpControllerImpl) MakeMCPServer() http.Handler {
	baseHandler := mcpserver.NewStreamableHTTPServer(
		m.mcpService.MakeMCPServer(),
		mcpserver.WithStreamableHTTPLogger(logging.NewMCPGoLogger()),
		mcpserver.WithSessionIdleTTL(15*time.Minute),
		mcpserver.WithHTTPContextFunc(func(ctx context.Context, r *http.Request) context.Context {
			return secctx.MakeUserContextFrom(ctx, r)
		}),
	)

	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			baseHandler.ServeHTTP(w, r)
			return
		}
		mediaType, _, err := mime.ParseMediaType(r.Header.Get("Content-Type"))
		if err != nil || mediaType != "application/json" {
			baseHandler.ServeHTTP(w, r)
			return
		}

		// Buffer up to mcpSkillsMaxRequestBytes+1 bytes. Requests larger than the
		// limit cannot be small skills/list or skills/get calls, so stitch the
		// unread remainder back and delegate directly to mcp-go.
		limited, readErr := io.ReadAll(io.LimitReader(r.Body, mcpSkillsMaxRequestBytes+1))
		if readErr != nil {
			baseHandler.ServeHTTP(w, r)
			return
		}
		if len(limited) > mcpSkillsMaxRequestBytes {
			r.Body = io.NopCloser(io.MultiReader(bytes.NewReader(limited), r.Body))
			baseHandler.ServeHTTP(w, r)
			return
		}

		resp, handled := m.mcpService.HandleSkillsMessage(r.Context(), limited)
		if !handled {
			r.Body = io.NopCloser(bytes.NewReader(limited))
			baseHandler.ServeHTTP(w, r)
			return
		}
		if resp == nil {
			w.WriteHeader(http.StatusAccepted)
			return
		}

		encoded, err := json.Marshal(resp)
		if err != nil {
			log.Errorf("Failed to encode MCP skills response: %v", err)
			http.Error(w, "internal server error", http.StatusInternalServerError)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write(encoded)
	})
}

func NewMCPController(mcpService service.MCPService) MCPController {
	return &mcpControllerImpl{mcpService: mcpService}
}
