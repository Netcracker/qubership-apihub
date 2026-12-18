package com.netcracker.qubership.apihub.javataskconsumer.model;

public record BuildTask(JavaBuildConfig config) {

    public String buildId() {
        return config.buildId();
    }

    public String libraryId() {
        return config.libraryId();
    }
}
