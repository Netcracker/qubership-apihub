package org.qubership.jdiff.jdeps;

import java.util.LinkedHashSet;
import java.util.Set;

/**
 * Parses the output of {@code jdeps -verbose:class}.
 */
public final class JdepsOutputParser {

    private JdepsOutputParser() {
    }

    /**
     * Parses {@code jdeps -verbose:class} stdout, keeping only class-level dependency edges whose
     * provider is one of {@code dependencyJarFileNames}.
     *
     * <p>Jdeps output format:
     * <ul>
     *   <li>non-indented lines are jar-level headers, e.g.
     *       {@code "checkstyle-13.9.0.jar -> C:\...\picocli-4.7.7.jar"} - ignored;</li>
     *   <li>indented lines are class-level edges, e.g. {@code "   owner -> used   providerToken"},
     *       where {@code providerToken} is a jar file name, a JDK module name (e.g. {@code java.base}),
     *       or {@code "not found"}.</li>
     * </ul>
     */
    public static Set<ClassUsage> parse(String jdepsStdout, Set<String> dependencyJarFileNames) {
        Set<ClassUsage> usages = new LinkedHashSet<>();
        if (jdepsStdout == null || jdepsStdout.isEmpty()) {
            return usages;
        }
        jdepsStdout.lines().filter(line -> !line.isBlank() && Character.isWhitespace(line.charAt(0)))
                .map(JdepsOutputParser::edge)
                .filter(edge -> edge != null && dependencyJarFileNames.contains(edge.providerJar()))
                .forEach(usages::add);
        return usages;
    }

    /**
     * Parses a submitted class report. The backend links classes by qualified name, so even an
     * unresolved provider ("not found") can identify a class in the inventory.
     */
    public static Set<ClassUsage> parseReport(String report) {
        Set<ClassUsage> usages = new LinkedHashSet<>();
        var lines = report.lines().iterator();
        int number = 0;
        while (lines.hasNext()) {
            String line = lines.next();
            number++;
            if (line.isBlank()) {
                continue;
            }
            if (!Character.isWhitespace(line.charAt(0)) && line.indexOf(" -> ") > 0) {
                continue;
            }
            ClassUsage edge = edge(line);
            if (edge == null) {
                throw new IllegalArgumentException("Invalid jdeps class dependency at line " + number);
            }
            usages.add(edge);
        }
        if (usages.isEmpty()) {
            throw new IllegalArgumentException("Expected class dependencies from jdeps -verbose:class");
        }
        return usages;
    }

    private static ClassUsage edge(String rawLine) {
        String line = rawLine.trim();
        int arrow = line.indexOf("->");
        if (arrow < 1) {
            return null;
        }
        String owner = line.substring(0, arrow).trim();
        String[] parts = line.substring(arrow + 2).trim().split("\\s+", 2);
        if (owner.chars().anyMatch(Character::isWhitespace) || parts.length < 2) {
            return null;
        }
        return new ClassUsage(owner, parts[0], parts[1]);
    }
}
