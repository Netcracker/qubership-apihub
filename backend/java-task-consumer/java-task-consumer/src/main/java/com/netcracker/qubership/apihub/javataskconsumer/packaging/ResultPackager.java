package com.netcracker.qubership.apihub.javataskconsumer.packaging;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.Map;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

public final class ResultPackager {

    /** The API report of a build: the inventory of the version for an import build. */
    public static final String REPORT_ENTRY = "report.json";
    /** The diff of an import build against its previous version. */
    public static final String DIFF_ENTRY = "diff.json";

    private ResultPackager() {
    }

    public static byte[] zipReport(byte[] reportJson) throws IOException {
        return zip(Map.of(REPORT_ENTRY, reportJson));
    }

    public static byte[] zip(Map<String, byte[]> entries) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        try (ZipOutputStream zos = new ZipOutputStream(out)) {
            for (Map.Entry<String, byte[]> entry : entries.entrySet()) {
                zos.putNextEntry(new ZipEntry(entry.getKey()));
                zos.write(entry.getValue());
                zos.closeEntry();
            }
        }
        return out.toByteArray();
    }
}
