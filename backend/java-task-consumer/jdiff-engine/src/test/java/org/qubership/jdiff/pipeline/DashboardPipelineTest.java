package org.qubership.jdiff.pipeline;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.qubership.jdiff.japicmp.JapicmpResult;
import org.qubership.jdiff.model.ApiChange;
import org.qubership.jdiff.model.DashboardReport;
import org.qubership.jdiff.model.DashboardReport.Change;
import org.qubership.jdiff.model.DashboardReport.PairResult;
import org.qubership.jdiff.model.Gav;
import org.qubership.jdiff.model.JsonSupport;
import org.qubership.jdiff.resolve.ArtifactResolutionException;

class DashboardPipelineTest {

    private static final ApiChange REMOVED = new ApiChange("pkg.Used", "METHOD", "CLASS", "void before()",
            "REMOVED", List.of("METHOD_REMOVED"), null, false, false, true, "MAJOR", null);
    private static final ApiChange ADDED = new ApiChange("pkg.Used", "METHOD", "CLASS", "void after()",
            "NEW", List.of(), null, true, true, false, "MINOR", null);
    private static final ApiChange UNRELATED = new ApiChange("pkg.Other", "ENUM", "ENUM", null,
            "NEW", List.of(), null, true, true, false, "MINOR", null);
    private static final ApiChange EMPTY = new ApiChange("pkg.Used", "CLASS", "CLASS", null,
            "MODIFIED", List.of(), null, true, true, false, "NONE", null);
    private final FakeJarComparator comparator = new FakeJarComparator(new JapicmpResult("1", "3", "MAJOR",
            List.of(REMOVED, ADDED, UNRELATED, EMPTY)));
    private final FakeArtifactResolver resolver = new FakeArtifactResolver()
            .withJar(new Gav("g", "lib", "1", null), Path.of("lib-1.jar"))
            .withJar(new Gav("g", "lib", "3", null), Path.of("lib-3.jar"));
    private final DashboardPipeline pipeline = new DashboardPipeline(new ApiDiffPipeline(resolver, comparator));

    @Test
    void firstPublicationNormalizesDirectUsageWithoutComparing() {
        DashboardReport report = publish("""
                {"version":"1@1", "jdeps":"app.jar -> lib.jar\\r\\n   B -> pkg.Used lib.jar\\n   A -> pkg.Used lib.jar\\n   A -> pkg.Used lib.jar\\n   A -> java.lang.String java.base",
                 "pairs":[{"id":"root", "dashboardId":"app", "version":"1@1",
                           "libraries":[{"libraryId":"lib", "version":"1",
                                         "classes":[{"classId":"pkg.Used","kind":"class"}]}]}]}
                """);

        assertThat(report.usage()).isEqualTo(Map.of("pkg.Used", List.of("A", "B")));
        assertThat(report.pairs()).containsExactly(new PairResult("root", List.of()));
        assertThat(report.diffs()).isEmpty();
    }

    @Test
    void usesSourceForUpgradesAndRemovalsAndTargetForAddedLibraries() {
        DashboardReport report = publish("""
                {"version":"2@1", "previousVersion":"1@3",
                 "jdeps":"   Example -> pkg.Other lib.jar\\n   Example -> pkg.New added.jar",
                 "pairs":[{"id":"root", "dashboardId":"app", "version":"2@1", "previousVersion":"1@3",
                           "previousUsage":{"pkg.Used":["Source"],"pkg.Gone":["Reader"]},
                           "libraries":[{"libraryId":"lib", "groupId":"g", "artifactId":"lib",
                                         "previousVersion":"1", "version":"3",
                                         "classes":[{"classId":"pkg.Other","kind":"enum"}]},
                                        {"libraryId":"deleted","previousVersion":"1",
                                         "previousClasses":[{"classId":"pkg.Gone","kind":"interface"},
                                                            {"classId":"pkg.Unused","kind":"record"}]},
                                        {"libraryId":"new","version":"1",
                                         "classes":[{"classId":"pkg.New","kind":"record"},
                                                    {"classId":"pkg.Unused","kind":"annotation"}]}]}]}
                """);

        List<Change> changes = report.pairs().getFirst().changes();
        assertThat(changes).hasSize(4);
        assertThat(changes.get(0)).isEqualTo(new Change("lib", REMOVED, List.of("Source")));
        assertThat(changes.get(1)).isEqualTo(new Change("lib", ADDED, List.of("Source")));
        assertThat(changes.get(2).change().classKind()).isEqualTo("INTERFACE");
        assertThat(changes.get(2).change().status()).isEqualTo("REMOVED");
        assertThat(changes.get(2).change().breaking()).isTrue();
        assertThat(changes.get(2).usedBy()).containsExactly("Reader");
        assertThat(changes.get(3).change().classKind()).isEqualTo("RECORD");
        assertThat(changes.get(3).change().status()).isEqualTo("NEW");
        assertThat(changes.get(3).usedBy()).containsExactly("Example");
        assertThat(report.diffs()).hasSize(1);
        assertThat(report.diffs().getFirst().report().artifacts().getFirst().changes())
                .containsExactly(REMOVED, ADDED, UNRELATED, EMPTY);
    }

    @Test
    void reusesExactComparisonsIncludingEmptyDiffsAndSkipsUnchangedLibraries() {
        DashboardReport report = publish("""
                {"version":"2@1","previousVersion":"1@1","pairs":[
                    {"id":"root","dashboardId":"app","version":"2@1","previousVersion":"1@1",
                     "libraries":[{"libraryId":"lib","version":"3","previousVersion":"1","changes":[
                                        {"className":"pkg.Any","elementType":"CLASS","status":"REMOVED"}]},
                                  {"libraryId":"empty","version":"2","previousVersion":"1","changes":[]},
                                  {"libraryId":"same","version":"2","previousVersion":"2"}]},
                    {"id":"child","dashboardId":"service","version":"3@2","previousVersion":"1@5",
                     "libraries":[{"libraryId":"other","version":"5","previousVersion":"4"}],
                     "changes":[{"libraryId":"other","usedBy":["Child"],
                                 "change":{"className":"pkg.X","elementType":"ENUM","status":"NEW"}}]}]}
                """);

        assertThat(report.pairs().getFirst().changes()).singleElement().satisfies(c -> {
            assertThat(c.change().className()).isEqualTo("pkg.Any");
            assertThat(c.usedBy()).isEmpty();
        });
        assertThat(report.pairs().getLast().changes()).singleElement()
                .satisfies(c -> assertThat(c.usedBy()).containsExactly("Child"));
        assertThat(report.diffs()).isEmpty();
        assertThat(comparator.callCount).isZero();
    }

    @Test
    void computesOneFullDiffAndFiltersSeparatelyForEachPinnedServicePair() {
        DashboardReport report = publish("""
                {"version":"2@1","previousVersion":"1@1","jdeps":"   Root -> other.Type not found",
                 "pairs":[
                   {"id":"root","dashboardId":"app","version":"2@1","previousVersion":"1@1",
                    "previousUsage":{},
                    "libraries":[{"libraryId":"lib","groupId":"g","artifactId":"lib","version":"3","previousVersion":"1"}]},
                   {"id":"left","dashboardId":"orders","version":"3@1","previousVersion":"1@2",
                    "paths":[["app","orders"],["app","nested","orders"]],
                    "previousUsage":{"pkg.Used":["Orders"]},
                    "libraries":[{"libraryId":"lib","groupId":"g","artifactId":"lib","version":"3","previousVersion":"1"}]},
                   {"id":"right","dashboardId":"billing","version":"4@3","previousVersion":"2@1",
                    "libraries":[{"libraryId":"lib","groupId":"g","artifactId":"lib","version":"3","previousVersion":"1"}]}]}
                """);

        assertThat(report.usage()).isEmpty();
        assertThat(report.pairs()).extracting(PairResult::id).containsExactly("root", "left", "right");
        assertThat(report.pairs().getFirst().changes()).isEmpty();
        assertThat(report.pairs().get(1).changes()).containsExactly(
                new Change("lib", REMOVED, List.of("Orders")), new Change("lib", ADDED, List.of("Orders")));
        assertThat(report.pairs().get(2).changes()).extracting(Change::change).containsExactly(REMOVED, ADDED, UNRELATED);
        assertThat(report.diffs()).hasSize(1);
        assertThat(comparator.callCount).isOne();
        assertThat(comparator.lastOldJar).isEqualTo(Path.of("lib-1.jar"));
        assertThat(comparator.lastNewJar).isEqualTo(Path.of("lib-3.jar"));
    }

    @Test
    void validJdepsWithNoLinkedClassYieldsNoAdditions() {
        DashboardReport report = publish("""
                {"version":"2@1", "previousVersion":"1@1", "jdeps":"   A -> java.lang.String java.base",
                 "pairs":[{"id":"p0","dashboardId":"app","version":"2@1","previousVersion":"1@1",
                           "libraries":[{"libraryId":"lib","version":"1",
                                         "classes":[{"classId":"pkg.Used","kind":"class"}]}]}]}
                """);

        assertThat(report.pairs()).containsExactly(new PairResult("p0", List.of()));
    }

    @Test
    void malformedJdepsAndMissingJarsFailTheBuild() {
        assertThatThrownBy(() -> publish("""
                {"version":"1@1", "jdeps":"   A -> pkg.Widget lib.jar\\nmalformed",
                 "pairs":[{"id":"p0","dashboardId":"app","version":"1@1"}]}
                """)).isInstanceOf(IllegalArgumentException.class).hasMessageContaining("jdeps");

        assertThatThrownBy(() -> publish("""
                {"version":"2@1", "previousVersion":"1@1",
                 "pairs":[{"id":"p0","dashboardId":"app","version":"2@1","previousVersion":"1@1",
                           "libraries":[{"libraryId":"lib","groupId":"g","artifactId":"lib",
                                         "version":"missing","previousVersion":"1"}]}]}
                """)).isInstanceOf(ArtifactResolutionException.class);
    }

    private DashboardReport publish(String metadata) {
        return pipeline.run("app", JsonSupport.fromJson(metadata, DashboardRequest.class));
    }
}
