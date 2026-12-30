package com.netcracker.qubership.apihub.javataskconsumer.debug;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * In-process stand-in for libraries-backend poll + status, used by {@link DebugHarnessMain}.
 */
public final class LocalJavaBuildQueue implements AutoCloseable {

    private static final Logger log = LoggerFactory.getLogger(LocalJavaBuildQueue.class);
    private static final Pattern POLL =
            Pattern.compile("^/api/v1/java-builders/([^/]+)/tasks$");
    private static final Pattern STATUS =
            Pattern.compile("^/api/v1/java-builders/([^/]+)/status$");

    private final String apiKey;
    private final Map<String, Deque<byte[]>> queues = new ConcurrentHashMap<>();
    private final Set<String> buildIds = ConcurrentHashMap.newKeySet();
    private final Map<String, CompletableFuture<PublishResult>> waiters = new ConcurrentHashMap<>();
    private HttpServer server;

    public LocalJavaBuildQueue(String apiKey) {
        this.apiKey = Objects.requireNonNull(apiKey);
    }

    public int start(int port) throws IOException {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", port), 0);
        server.createContext("/api", this::handleApi);
        server.setExecutor(null);
        server.start();
        int bound = server.getAddress().getPort();
        log.info("Debug Java build queue listening on 127.0.0.1:{}", bound);
        return bound;
    }

    public void enqueue(String builderId, byte[] zip, String buildId) {
        buildIds.add(buildId);
        waiters.computeIfAbsent(buildId, id -> new CompletableFuture<>());
        Deque<byte[]> q = queues.computeIfAbsent(builderId, id -> new ArrayDeque<>());
        synchronized (q) {
            q.addLast(zip.clone());
        }
        log.info("Enqueued buildId={} for builderId={}", buildId, builderId);
    }

    public CompletableFuture<PublishResult> watch(String buildId) {
        return waiters.computeIfAbsent(buildId, id -> new CompletableFuture<>());
    }

    @Override
    public void close() {
        if (server != null) {
            server.stop(0);
        }
    }

    private void handleApi(HttpExchange exchange) throws IOException {
        try {
            String method = exchange.getRequestMethod();
            String key = exchange.getRequestHeaders().getFirst("api-key");
            if (!apiKey.equals(key)) {
                send(exchange, 401, new byte[0], null);
                return;
            }
            String path = exchange.getRequestURI().getPath();
            Matcher poll = POLL.matcher(path);
            if (poll.matches()) {
                if (!"GET".equalsIgnoreCase(method)) {
                    send(exchange, 405, new byte[0], null);
                    return;
                }
                String version = exchange.getRequestURI().getQuery() == null
                        ? null
                        : parseQuery(exchange.getRequestURI().getQuery()).get("version");
                if (version == null || version.isBlank()) {
                    send(exchange, 400, new byte[0], null);
                    return;
                }
                handlePoll(exchange, poll.group(1));
                return;
            }
            Matcher status = STATUS.matcher(path);
            if (status.matches()) {
                if (!"POST".equalsIgnoreCase(method)) {
                    send(exchange, 405, new byte[0], null);
                    return;
                }
                handleStatus(exchange, status.group(1));
                return;
            }
            send(exchange, 404, new byte[0], null);
        } catch (Exception e) {
            log.error("Debug queue request failed", e);
            send(exchange, 500, new byte[0], null);
        }
    }

    private void handlePoll(HttpExchange exchange, String builderId) throws IOException {
        Deque<byte[]> q = queues.get(builderId);
        byte[] zip = null;
        if (q != null) {
            synchronized (q) {
                zip = q.pollFirst();
            }
        }
        if (zip == null) {
            send(exchange, 204, new byte[0], null);
            return;
        }
        send(exchange, 200, zip, "application/zip");
    }

    private void handleStatus(HttpExchange exchange, String pathBuilderId) throws IOException {
        byte[] body = exchange.getRequestBody().readAllBytes();
        String contentType = exchange.getRequestHeaders().getFirst("Content-Type");
        MultipartForm form = MultipartForm.parse(contentType, body);
        String buildId = form.text("buildId");
        if (buildId == null || !buildIds.contains(buildId)) {
            send(exchange, 404, new byte[0], null);
            return;
        }
        String status = form.text("status");
        send(exchange, 204, new byte[0], null);
        if (status == null || "running".equals(status)) {
            return;
        }
        PublishResult result = new PublishResult(status, form.text("errors"), form.bytes("data"));
        watch(buildId).complete(result);
        log.info("Status {} for buildId={} builderId={}", status, buildId, pathBuilderId);
    }

    private static void send(HttpExchange exchange, int code, byte[] body, String contentType)
            throws IOException {
        if (contentType != null) {
            exchange.getResponseHeaders().set("Content-Type", contentType);
        }
        if (code == 204 || body.length == 0) {
            exchange.sendResponseHeaders(code, -1);
        } else {
            exchange.sendResponseHeaders(code, body.length);
            exchange.getResponseBody().write(body);
        }
        exchange.close();
    }

    public record PublishResult(String status, String errors, byte[] resultZip) {
        public boolean complete() {
            return "complete".equals(status);
        }
    }

    private static Map<String, String> parseQuery(String query) {
        Map<String, String> params = new java.util.HashMap<>();
        for (String part : query.split("&")) {
            int eq = part.indexOf('=');
            if (eq > 0) {
                params.put(part.substring(0, eq), part.substring(eq + 1));
            }
        }
        return params;
    }
}