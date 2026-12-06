package metrics

import (
	"github.com/prometheus/client_golang/prometheus"
	"github.com/prometheus/client_golang/prometheus/promauto"
)

var TotalRequests = prometheus.NewCounterVec(
	prometheus.CounterOpts{
		Name: "apihub_http_requests_total",
		Help: "Number of get requests.",
	},
	[]string{"path", "code", "method"},
)

var HttpDuration = promauto.NewHistogramVec(
	prometheus.HistogramOpts{
		Name: "apihub_http_request_duration_seconds_historgram",
		Buckets: []float64{
			0.1, // 100 ms
			0.2,
			0.25,
			0.5,
			1,
			1.5,
			3,
			5,
			10,
		},
	},
	[]string{"path", "code", "method"},
)

var BuildNoneStatusQueueSize = prometheus.NewGaugeVec(
	prometheus.GaugeOpts{
		Name: "apihub_build_none_queue_size",
		Help: "Build count with status = 'none'",
	},
	[]string{},
)

var BuildRunningStatusQueueSize = prometheus.NewGaugeVec(
	prometheus.GaugeOpts{
		Name: "apihub_build_running_queue_size",
		Help: "Build count with status = 'running'",
	},
	[]string{},
)

var FailedBuildCount = prometheus.NewGaugeVec(
	prometheus.GaugeOpts{
		Name: "apihub_failed_build_count",
		Help: "Build count with status = 'error'",
	},
	[]string{},
)

var MaxBuildTime = prometheus.NewGaugeVec(
	prometheus.GaugeOpts{
		Name: "apihub_max_build_time",
		Help: "Max build time",
	},
	[]string{},
)

var AvgBuildTime = prometheus.NewGaugeVec(
	prometheus.GaugeOpts{
		Name: "apihub_avg_build_time",
		Help: "Avg build time",
	},
	[]string{},
)

var NumberOfBuildRetries = prometheus.NewGaugeVec(
	prometheus.GaugeOpts{
		Name: "apihub_build_retries_count",
		Help: "Number of build retries",
	},
	[]string{},
)

// AI chat metrics

var AiChatTurnsTotal = prometheus.NewCounterVec(
	prometheus.CounterOpts{
		Name: "apihub_ai_chat_turns_total",
		Help: "Number of AI chat turns processed, partitioned by mode (sync/stream) and status (ok/error).",
	},
	[]string{"mode", "status"},
)

var AiChatTurnDuration = prometheus.NewHistogramVec(
	prometheus.HistogramOpts{
		Name:    "apihub_ai_chat_turn_duration_seconds",
		Help:    "End-to-end duration of an AI chat turn (LLM + tool calls + persistence).",
		Buckets: []float64{0.5, 1, 2, 3, 5, 8, 13, 20, 30, 60, 120},
	},
	[]string{"mode", "status"},
)

var AiChatTurnTokens = prometheus.NewHistogramVec(
	prometheus.HistogramOpts{
		Name:    "apihub_ai_chat_turn_tokens",
		Help:    "Total tokens (prompt+completion) reported by the LLM provider per turn.",
		Buckets: []float64{500, 1000, 2000, 4000, 8000, 16000, 32000, 64000, 96000, 128000},
	},
	[]string{"mode"},
)

var AiChatToolCallsTotal = prometheus.NewCounterVec(
	prometheus.CounterOpts{
		Name: "apihub_ai_chat_tool_calls_total",
		Help: "Number of MCP tool invocations performed during AI chat turns.",
	},
	[]string{"tool", "status"},
)

var AiChatCompactionsTotal = prometheus.NewCounter(
	prometheus.CounterOpts{
		Name: "apihub_ai_chat_compactions_total",
		Help: "Number of context compactions performed.",
	},
)

var EphemeralFilesTotal = prometheus.NewCounter(
	prometheus.CounterOpts{
		Name: "apihub_ephemeral_files_total",
		Help: "Number of ephemeral files persisted.",
	},
)

var EphemeralFileBytes = prometheus.NewHistogram(
	prometheus.HistogramOpts{
		Name:    "apihub_ephemeral_file_bytes",
		Help:    "Size of ephemeral files in bytes.",
		Buckets: []float64{1024, 8 * 1024, 64 * 1024, 512 * 1024, 4 * 1024 * 1024, 32 * 1024 * 1024},
	},
)

var AiChatCleanupDeleted = prometheus.NewCounterVec(
	prometheus.CounterOpts{
		Name: "apihub_ai_chat_cleanup_deleted_total",
		Help: "Items deleted by the AI chat retention cleanup job.",
	},
	[]string{"job", "kind"},
)

var EphemeralFileCleanupDeleted = prometheus.NewCounterVec(
	prometheus.CounterOpts{
		Name: "apihub_ephemeral_file_cleanup_deleted_total",
		Help: "Items deleted by the ephemeral file cleanup job.",
	},
	[]string{"kind"},
)

const (
	LabelTool    = "tool"
	LabelClient  = "client"
	LabelApiType = "api_type"
)

var MCPToolCallsTotal = prometheus.NewCounterVec(
	prometheus.CounterOpts{
		Name: "apihub_mcp_tool_calls_total",
		Help: "Number of MCP tool invocations, partitioned by tool name, MCP client label and API type.",
	},
	[]string{LabelTool, LabelClient, LabelApiType},
)

var MCPSessionsTotal = prometheus.NewCounterVec(
	prometheus.CounterOpts{
		Name: "apihub_mcp_sessions_total",
		Help: "Number of MCP sessions initialised, partitioned by MCP client label.",
	},
	[]string{LabelClient},
)

var AiChatMessagesSentTotal = prometheus.NewCounter(
	prometheus.CounterOpts{
		Name: "apihub_ai_chat_messages_sent_total",
		Help: "Number of user messages accepted by the AI chat endpoints.",
	},
)

var AiChatsCreatedTotal = prometheus.NewCounter(
	prometheus.CounterOpts{
		Name: "apihub_ai_chats_created_total",
		Help: "Number of AI chats created.",
	},
)

var VersionEventsOpenStreams = prometheus.NewGauge(
	prometheus.GaugeOpts{
		Name: "apihub_version_events_open_streams",
		Help: "Number of open version events streams.",
	},
)

var VersionEventsSentTotal = prometheus.NewCounter(
	prometheus.CounterOpts{
		Name: "apihub_version_events_sent_total",
		Help: "Number of latest-revision events sent on version events streams.",
	},
)

var VersionEventsPublishFailuresTotal = prometheus.NewCounter(
	prometheus.CounterOpts{
		Name: "apihub_version_events_publish_failures_total",
		Help: "Number of failed publish attempts for version published notifications.",
	},
)

var VersionEventsReady = prometheus.NewGauge(
	prometheus.GaugeOpts{
		Name: "apihub_version_events_ready",
		Help: "Whether this instance is ready to hold version events streams (1 for ready, 0 for not ready).",
	},
)

func RegisterAllPrometheusApplicationMetrics() {
	prometheus.Register(TotalRequests)
	prometheus.Register(HttpDuration)
	prometheus.Register(BuildRunningStatusQueueSize)
	prometheus.Register(BuildNoneStatusQueueSize)
	prometheus.Register(FailedBuildCount)
	prometheus.Register(MaxBuildTime)
	prometheus.Register(AvgBuildTime)
	prometheus.Register(NumberOfBuildRetries)

	prometheus.Register(AiChatTurnsTotal)
	prometheus.Register(AiChatTurnDuration)
	prometheus.Register(AiChatTurnTokens)
	prometheus.Register(AiChatToolCallsTotal)
	prometheus.Register(AiChatCompactionsTotal)
	prometheus.Register(EphemeralFilesTotal)
	prometheus.Register(EphemeralFileBytes)
	prometheus.Register(AiChatCleanupDeleted)
	prometheus.Register(EphemeralFileCleanupDeleted)

	prometheus.Register(MCPToolCallsTotal)
	prometheus.Register(MCPSessionsTotal)
	prometheus.Register(AiChatMessagesSentTotal)
	prometheus.Register(AiChatsCreatedTotal)

	prometheus.Register(VersionEventsOpenStreams)
	prometheus.Register(VersionEventsSentTotal)
	prometheus.Register(VersionEventsPublishFailuresTotal)
	prometheus.Register(VersionEventsReady)
}
