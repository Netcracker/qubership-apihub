package org.qubership.jdiff.pipeline;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.TreeMap;
import java.util.TreeSet;
import org.qubership.jdiff.jdeps.ClassUsage;
import org.qubership.jdiff.jdeps.JdepsOutputParser;
import org.qubership.jdiff.model.ApiChange;
import org.qubership.jdiff.model.DashboardReport;
import org.qubership.jdiff.model.DashboardReport.Change;
import org.qubership.jdiff.model.DashboardReport.LibraryDiff;
import org.qubership.jdiff.model.DashboardReport.PairResult;
import org.qubership.jdiff.model.DiffReport;
import org.qubership.jdiff.pipeline.DashboardRequest.InventoryClass;
import org.qubership.jdiff.pipeline.DashboardRequest.Library;
import org.qubership.jdiff.pipeline.DashboardRequest.Pair;

/** Compares each service's direct dependencies using the usage recorded for that service. */
public final class DashboardPipeline {

    private record LibraryPair(String libraryId, String version, String previousVersion) {
    }

    private final ApiDiffPipeline apiDiff;

    public DashboardPipeline(ApiDiffPipeline apiDiff) {
        this.apiDiff = apiDiff;
    }

    public DashboardReport run(String dashboardId, DashboardRequest request) {
        if (missing(dashboardId) || missing(request.version()) || request.pairs() == null) {
            throw new IllegalArgumentException("Dashboard publication requires dashboardId, version, and pairs");
        }
        Pair root = request.pairs().stream()
                .filter(p -> dashboardId.equals(p.dashboardId()) && request.version().equals(p.version()))
                .findFirst()
                .orElseThrow(() -> new IllegalArgumentException("Missing root pair for " + dashboardId));

        Map<String, List<String>> usage = missing(request.jdeps()) ? null : usageOf(root, request.jdeps());
        Map<LibraryPair, LibraryDiff> diffs = new LinkedHashMap<>();
        List<PairResult> results = new ArrayList<>();
        Set<String> ids = new HashSet<>();
        for (Pair pair : request.pairs()) {
            if (missing(pair.id()) || !ids.add(pair.id())) {
                throw new IllegalArgumentException("Missing or duplicate dashboard pair ID: " + pair.id());
            }
            List<Change> changes = missing(request.previousVersion())
                    ? List.of()
                    : compare(pair, pair == root ? usage : pair.usage(), diffs);
            results.add(new PairResult(pair.id(), changes));
        }
        return new DashboardReport(usage == null ? Map.of() : usage, results, List.copyOf(diffs.values()));
    }

    private static Map<String, List<String>> usageOf(Pair root, String jdeps) {
        Set<String> linkedClasses = new HashSet<>();
        for (Library library : root.libraries()) {
            for (InventoryClass entry : library.classes()) {
                linkedClasses.add(entry.classId());
            }
        }
        Map<String, Set<String>> owners = new TreeMap<>();
        for (ClassUsage edge : JdepsOutputParser.parseReport(jdeps)) {
            if (linkedClasses.contains(edge.usedClass())) {
                owners.computeIfAbsent(edge.usedClass(), key -> new TreeSet<>()).add(edge.ownerClass());
            }
        }
        Map<String, List<String>> normalized = new LinkedHashMap<>();
        owners.forEach((name, consumers) -> normalized.put(name, List.copyOf(consumers)));
        return normalized;
    }

    private List<Change> compare(Pair pair, Map<String, List<String>> targetUsage,
                                 Map<LibraryPair, LibraryDiff> diffs) {
        if (pair.changes() != null) {
            return pair.changes();
        }
        List<Change> changes = new ArrayList<>();
        for (Library library : pair.libraries()) {
            if (Objects.equals(library.version(), library.previousVersion())) {
                continue;
            }
            if (missing(library.previousVersion())) {
                inventoryChanges(library.libraryId(), library.classes(), true, targetUsage, changes);
            } else if (missing(library.version())) {
                inventoryChanges(library.libraryId(), library.previousClasses(), false, pair.previousUsage(), changes);
            } else {
                for (ApiChange change : fullChanges(library, diffs)) {
                    if (reportable(change)) {
                        addIfUsed(library.libraryId(), change, pair.previousUsage(), changes);
                    }
                }
            }
        }
        return changes;
    }

    private List<ApiChange> fullChanges(Library library, Map<LibraryPair, LibraryDiff> diffs) {
        if (library.changes() != null) {
            return library.changes();
        }
        LibraryPair key = new LibraryPair(library.libraryId(), library.version(), library.previousVersion());
        LibraryDiff diff = diffs.computeIfAbsent(key, k -> {
            DiffReport report = apiDiff.run(library.groupId(), library.artifactId(), k.previousVersion(), k.version());
            return new LibraryDiff(k.libraryId(), k.version(), k.previousVersion(), report);
        });
        return diff.report().artifacts().getFirst().changes();
    }

    private static void inventoryChanges(String libraryId, List<InventoryClass> classes, boolean added,
                                         Map<String, List<String>> usage, List<Change> changes) {
        for (InventoryClass entry : classes) {
            String kind = entry.kind().toUpperCase(Locale.ROOT);
            ApiChange change = new ApiChange(entry.classId(), kind, kind, null,
                    added ? "NEW" : "REMOVED", List.of(), null, added, added, !added, added ? "MINOR" : "MAJOR", null);
            addIfUsed(libraryId, change, usage, changes);
        }
    }

    private static void addIfUsed(String libraryId, ApiChange change,
                                  Map<String, List<String>> usage, List<Change> changes) {
        if (usage == null) {
            changes.add(new Change(libraryId, change, List.of()));
            return;
        }
        List<String> consumers = usage.get(change.className());
        if (consumers != null && !consumers.isEmpty()) {
            changes.add(new Change(libraryId, change, consumers));
        }
    }

    // Keep this in sync with isReportableChange in libraries-backend's report_ingest.go.
    private static boolean reportable(ApiChange change) {
        return "NEW".equals(change.status()) || "REMOVED".equals(change.status())
                || (change.changeTypes() != null && !change.changeTypes().isEmpty())
                || !missing(change.details());
    }

    private static boolean missing(String value) {
        return value == null || value.isEmpty();
    }
}
