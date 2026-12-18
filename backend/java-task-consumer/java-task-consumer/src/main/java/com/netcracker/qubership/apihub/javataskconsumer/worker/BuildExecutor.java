package com.netcracker.qubership.apihub.javataskconsumer.worker;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.JsonNodeFactory;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.netcracker.qubership.apihub.javataskconsumer.config.WorkerConfig;
import com.netcracker.qubership.apihub.javataskconsumer.model.BuildTask;
import com.netcracker.qubership.apihub.javataskconsumer.packaging.ResultPackager;
import java.nio.file.Path;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.qubership.jdiff.config.JdiffEngineConfig;
import org.qubership.jdiff.service.JdiffBuildService;

/**
 * Dispatches build types to jdiff-engine pipelines.
 */
final class BuildExecutor implements BuildRunner {

    private final JdiffBuildService buildService;

    BuildExecutor(WorkerConfig config) {
        Path settingsXml = config.mavenSettingsXml();
        List<String> repos = config.mavenRepositories();
        JdiffEngineConfig engineConfig = new JdiffEngineConfig(
                config.workDir(),
                config.japicmpJar(),
                settingsXml,
                repos,
                config.workerThreads());
        this.buildService = new JdiffBuildService(engineConfig);
    }

    @Override
    public Map<String, byte[]> execute(BuildTask task) throws Exception {
        var metadata = task.config().metadata();
        if (metadata == null || metadata.isNull()) {
            throw new IllegalArgumentException("config.metadata is required");
        }
        return switch (task.config().buildType()) {
            case JAVA_API_REPORT -> Map.of(ResultPackager.REPORT_ENTRY, buildService.runApiReport(metadata));
            case JAVA_API_DIFF -> Map.of(ResultPackager.REPORT_ENTRY, buildService.runApiDiff(metadata));
            case JAVA_UPGRADE_IMPACT -> Map.of(ResultPackager.REPORT_ENTRY, buildService.runUpgradeImpact(metadata));
            case IMPORT -> runImport(metadata);
            case PUBLISH_DASHBOARD -> Map.of(ResultPackager.REPORT_ENTRY,
                    buildService.publishDashboard(task.config().dashboardId(), metadata));
        };
    }

    /**
     * Runs the API report of {@code groupId:artifactId:version} and, when {@code previousVersion} is set,
     * the diff from that version to this one.
     */
    private Map<String, byte[]> runImport(JsonNode metadata) {
        Map<String, byte[]> entries = new LinkedHashMap<>();
        entries.put(ResultPackager.REPORT_ENTRY, buildService.runApiReport(metadata));

        JsonNode previousVersion = metadata.get("previousVersion");
        if (previousVersion != null && !previousVersion.isNull() && !previousVersion.asText().isBlank()) {
            ObjectNode diffMetadata = JsonNodeFactory.instance.objectNode();
            diffMetadata.set("groupId", metadata.get("groupId"));
            diffMetadata.set("artifactId", metadata.get("artifactId"));
            diffMetadata.put("oldVersion", previousVersion.asText());
            diffMetadata.set("newVersion", metadata.get("version"));
            entries.put(ResultPackager.DIFF_ENTRY, buildService.runApiDiff(diffMetadata));
        }
        return entries;
    }
}
