package com.netcracker.qubership.apihub.javataskconsumer.model;

import java.nio.file.Path;

public record BuildTask(JavaBuildConfig config, Path sourcesZip) {

    public String buildId() {
        return config.buildId();
    }

    public String libraryId() {
        return config.libraryId();
    }
}
