package com.netcracker.qubership.apihub.javataskconsumer;

/**
 * Release version of this worker image, taken from the JAR manifest when the shaded jar is built.
 */
public final class WorkerVersion {

    private static final String UNKNOWN = "unknown";

    private WorkerVersion() {
    }

    public static String current() {
        Package pkg = WorkerMain.class.getPackage();
        if (pkg != null) {
            String version = pkg.getImplementationVersion();
            if (version != null && !version.isBlank()) {
                return version;
            }
        }
        return UNKNOWN;
    }
}