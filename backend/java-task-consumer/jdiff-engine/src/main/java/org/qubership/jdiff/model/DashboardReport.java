package org.qubership.jdiff.model;

import java.util.List;
import java.util.Map;

/**
 * Results for one publication. Each pair ID links the filtered changes to all paths through the dashboard graph.
 * The diffs contain only newly computed, unfiltered library comparisons.
 */
public record DashboardReport(Map<String, List<String>> usage, List<PairResult> pairs, List<LibraryDiff> diffs) {

    public record PairResult(String id, List<Change> changes) {
    }

    public record Change(String libraryId, ApiChange change, List<String> usedBy) {
    }

    public record LibraryDiff(String libraryId, String version, String previousVersion, DiffReport report) {
    }
}
