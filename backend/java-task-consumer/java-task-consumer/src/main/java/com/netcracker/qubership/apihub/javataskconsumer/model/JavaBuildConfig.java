package com.netcracker.qubership.apihub.javataskconsumer.model;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.databind.JsonNode;

/**
 * The {@code config.json} at the root of a task ZIP.
 *
 * <p>The catalog ID is {@code dashboardId} for dashboard publications and {@code libraryId} for imports.
 */
@JsonIgnoreProperties(ignoreUnknown = true)
public record JavaBuildConfig(
        String buildId,
        String libraryId,
        String dashboardId,
        BuildType buildType,
        JsonNode metadata
) {
}
