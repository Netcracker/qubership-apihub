package com.netcracker.qubership.apihub.javataskconsumer.packaging;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import org.junit.jupiter.api.Test;

class ResultPackagerTest {

    @Test
    void zipContainsReportJson() throws Exception {
        byte[] json = "{\"mode\":\"api-report\"}".getBytes(StandardCharsets.UTF_8);
        byte[] zip = ResultPackager.zipReport(json);

        try (ZipInputStream zis = new ZipInputStream(new ByteArrayInputStream(zip))) {
            ZipEntry entry = zis.getNextEntry();
            assertThat(entry.getName()).isEqualTo("report.json");
            assertThat(zis.readAllBytes()).isEqualTo(json);
            assertThat(zis.getNextEntry()).isNull();
        }
    }

    @Test
    void zipWritesEveryEntryInOrder() throws Exception {
        byte[] report = "{\"mode\":\"api-report\"}".getBytes(StandardCharsets.UTF_8);
        byte[] diff = "{\"mode\":\"api-diff\"}".getBytes(StandardCharsets.UTF_8);
        Map<String, byte[]> entries = new LinkedHashMap<>();
        entries.put(ResultPackager.REPORT_ENTRY, report);
        entries.put(ResultPackager.DIFF_ENTRY, diff);

        byte[] zip = ResultPackager.zip(entries);

        try (ZipInputStream zis = new ZipInputStream(new ByteArrayInputStream(zip))) {
            assertThat(zis.getNextEntry().getName()).isEqualTo("report.json");
            assertThat(zis.readAllBytes()).isEqualTo(report);
            assertThat(zis.getNextEntry().getName()).isEqualTo("diff.json");
            assertThat(zis.readAllBytes()).isEqualTo(diff);
            assertThat(zis.getNextEntry()).isNull();
        }
    }
}
