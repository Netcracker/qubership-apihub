package com.netcracker.qubership.apihub.javataskconsumer.pact;

/**
 * Shared names for the JTC ↔ libraries-backend Pact. Provider verification must use the same
 * consumer/provider names and provider-state strings.
 */
public final class LibrariesBackendPact {

    public static final String CONSUMER = "java-task-consumer";
    public static final String PROVIDER = "libraries-backend";

    public static final String API_KEY = "test-api-key";
    public static final String BUILDER_ID = "builder-test-1";
    public static final String LIBRARY_ID = "demo-lib";
    public static final String BUILD_ID = "pub-99";

    public static final String STATE_NO_TASKS = "no java build tasks are available";
    public static final String STATE_TASK_QUEUED =
            "an import task is queued for builder builder-test-1";
    public static final String STATE_BUILD_EXISTS =
            "java build pub-99 exists for builder builder-test-1";

    public static final String TASK_CONFIG_JSON = """
            {
              "buildId": "pub-99",
              "libraryId": "demo-lib",
              "buildType": "import",
              "metadata": {
                "groupId": "com.example",
                "artifactId": "lib",
                "version": "2.0.0",
                "previousVersion": "1.0.0"
              }
            }
            """;

    public static final String STATE_DASHBOARD_QUEUED =
            "a dashboard publication is queued for builder builder-test-1";
    public static final String STATE_DASHBOARD_RUNNING =
            "dashboard publication pub-99 is running on builder builder-test-1";

    public static final String DASHBOARD_CONFIG_JSON = """
            {
              "buildId": "pub-99",
              "dashboardId": "demo-service",
              "buildType": "publish-dashboard",
              "metadata": {
                "version": "1.0@1",
                "status": "release",
                "references": [{"libraryId":"demo-lib","version":"2.0.0"}],
                "jdeps": "   demo.Owner -> demo.Widget lib-2.0.0.jar",
                "pairs": [{
                  "id": "p0",
                  "dashboardId": "demo-service",
                  "version": "1.0@1",
                  "paths": [["demo-service"]],
                  "libraries": [{
                    "libraryId": "demo-lib",
                    "groupId": "com.example",
                    "artifactId": "lib",
                    "version": "2.0.0",
                    "classes": [{"classId":"demo.Widget","kind":"class"}]
                  }]
                }]
              }
            }
            """;

    public static final String DASHBOARD_REPORT = """
            {
              "usage": {"demo.Widget": ["demo.Owner"]},
              "pairs": [{"id":"p0","changes":[]}],
              "diffs": []
            }
            """;

    public static final String WORKER_VERSION = "0.1.0-SNAPSHOT";
    public static final String POLL_QUERY = "version=" + WORKER_VERSION + "&capabilities=publish-dashboard";
    public static final String POLL_PATH = "/api/v1/java-builders/" + BUILDER_ID + "/tasks";
    public static final String STATUS_PATH = "/api/v1/java-builders/" + BUILDER_ID + "/status";

    /** Matches JTC's {@code multipart/form-data; boundary=...} header, any boundary value. */
    public static final String MULTIPART_CONTENT_TYPE_REGEX =
            "multipart/form-data;\\s*boundary=.+";

    private LibrariesBackendPact() {
    }
}