package midldleware

import (
	"net/http"
	"regexp"
	"strings"
	"time"
)

const (
	mcpPath                    = "/api/v1/mcp"
	mcpPathPrefix              = mcpPath + "/"
	aiChatChatsPathPrefix      = "/api/v1/ai-chat/chats/"
	aiChatMessagesStreamSuffix = "/messages/stream"
	aiChatMessagesSuffix       = "/messages"
)

var packageEventsPathRegexp = regexp.MustCompile(`^/api/v1/packages/[^/]+/events$`)

// StreamingResponseWriteDeadline is the write deadline for SSE streams (AI chat, package events).
// MCP uses no per-write deadline (see WriteDeadlineMiddleware).
const StreamingResponseWriteDeadline = 30 * time.Minute

func isMCPPath(path string) bool {
	return path == mcpPath || strings.HasPrefix(path, mcpPathPrefix)
}

func isAiChatSSEPath(path string) bool {
	return strings.HasPrefix(path, aiChatChatsPathPrefix) && strings.HasSuffix(path, aiChatMessagesStreamSuffix)
}

func isAiChatTurnPath(path string) bool {
	if !strings.HasPrefix(path, aiChatChatsPathPrefix) {
		return false
	}
	return strings.HasSuffix(path, aiChatMessagesSuffix) || strings.HasSuffix(path, aiChatMessagesStreamSuffix)
}

func isPackageEventsRequest(r *http.Request) bool {
	return r.Method == http.MethodGet && packageEventsPathRegexp.MatchString(r.URL.EscapedPath())
}

// SkipResponseCompression is true for routes that must not use handlers.CompressHandler, to avoid
// buffering and broken flush semantics on long-lived streams.
func SkipResponseCompression(path string) bool {
	return isMCPPath(path) || isAiChatSSEPath(path)
}

// NewSelectiveCompressionHandler serves the router through compression except for long-lived
// streaming endpoints (MCP, AI chat SSE, package events SSE), which use corsOnly to skip CompressHandler.
func NewSelectiveCompressionHandler(corsOnly, corsWithCompression http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if SkipResponseCompression(r.URL.Path) || isPackageEventsRequest(r) {
			corsOnly.ServeHTTP(w, r)
			return
		}
		corsWithCompression.ServeHTTP(w, r)
	})
}
