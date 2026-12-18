package com.netcracker.qubership.apihub.javataskconsumer.worker;

import static com.netcracker.qubership.apihub.javataskconsumer.pact.LibrariesBackendPact.DASHBOARD_CONFIG_JSON;
import static com.netcracker.qubership.apihub.javataskconsumer.pact.LibrariesBackendPact.DASHBOARD_REPORT;
import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.netcracker.qubership.apihub.javataskconsumer.config.WorkerConfig;
import com.netcracker.qubership.apihub.javataskconsumer.model.BuildTask;
import com.netcracker.qubership.apihub.javataskconsumer.model.JavaBuildConfig;
import com.netcracker.qubership.apihub.javataskconsumer.packaging.ResultPackager;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

class DashboardBuildTest {

    @Test
    void workerProducesTheDashboardReportRecordedInThePact(@TempDir Path workDir) throws Exception {
        Path jar = Files.createFile(workDir.resolve("unused-japicmp.jar"));
        WorkerConfig config = new WorkerConfig("localhost", "test", "builder", "test", 1000, 1000, 3000,
                workDir, jar, 1, null, List.of());
        ObjectMapper mapper = new ObjectMapper();
        BuildTask task = new BuildTask(mapper.readValue(DASHBOARD_CONFIG_JSON, JavaBuildConfig.class));

        Map<String, byte[]> entries = new BuildExecutor(config).execute(task);

        assertThat(entries).containsOnlyKeys(ResultPackager.REPORT_ENTRY);
        assertThat(mapper.readTree(entries.get(ResultPackager.REPORT_ENTRY))).isEqualTo(mapper.readTree(DASHBOARD_REPORT));
    }
}
