package org.qubership.jdiff.pipeline;

import java.util.List;
import java.util.Map;
import org.qubership.jdiff.model.ApiChange;
import org.qubership.jdiff.model.DashboardReport.Change;

/**
 * The backend pins each dashboard revision and groups all paths to the same pair under one ID.
 * A null usage map means the service supplied no jdeps report. A null change list means a cache miss.
 */
public record DashboardRequest(String version, String previousVersion, String jdeps, List<Pair> pairs) {

    public record Pair(String id, String dashboardId, String version, String previousVersion,
                       List<Library> libraries, Map<String, List<String>> usage,
                       Map<String, List<String>> previousUsage, List<Change> changes) {
        public Pair {
            libraries = libraries == null ? List.of() : libraries;
        }
    }

    public record Library(String libraryId, String version, String previousVersion, String groupId, String artifactId,
                          List<InventoryClass> classes, List<InventoryClass> previousClasses, List<ApiChange> changes) {
        public Library {
            classes = classes == null ? List.of() : classes;
            previousClasses = previousClasses == null ? List.of() : previousClasses;
        }
    }

    public record InventoryClass(String classId, String kind) {
    }
}
