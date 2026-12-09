package org.qubership.jdiff.model;

import java.util.List;

/**
 * A single API-level change detected between two versions of an artifact.
 *
 * @param className         fully-qualified class name the change belongs to
 * @param elementType       one of {@code CLASS|INTERFACE|ENUM|ANNOTATION|METHOD|CONSTRUCTOR|FIELD}
 *                          (plain string, not an enum — the japicmp vocabulary may grow)
 * @param classKind         kind of the class the change belongs to, one of
 *                          {@code CLASS|INTERFACE|ENUM|ANNOTATION}; set on member entries as well as on
 *                          class-level ones, and {@code null} when the report does not define it
 * @param member            member signature, {@code null} for class-level entries
 * @param status            one of {@code NEW|REMOVED|MODIFIED|UNCHANGED}
 * @param changeTypes       japicmp compatibility-change codes, e.g. {@code METHOD_REMOVED}
 * @param details           human-readable summary of non-compatibility changes (e.g. class file format),
 *                          {@code null} when there is nothing extra to report
 * @param binaryCompatible  whether the change is binary compatible, may be {@code null}
 * @param sourceCompatible  whether the change is source compatible, may be {@code null}
 * @param breaking          whether the change is considered breaking
 * @param semver            one of {@code MAJOR|MINOR|PATCH|NONE}
 * @param usedBy            consumers of the changed element; {@code null}/empty except in upgrade-impact mode
 * @param modifiers         effective modifiers as {@code javap} would print them ({@code public}, {@code static},
 *                          …); {@code null} when the report did not carry them
 * @param deprecated        whether {@code @Deprecated} is present on the element; {@code null} when unknown
 * @param superclass        fully-qualified superclass name for class-level entries; {@code null} when absent
 * @param interfaces        fully-qualified interface names the class implements (or an interface extends);
 *                          {@code null} when unknown
 * @param name              simple name of a field, method, or constructor; {@code null} for class-level entries
 * @param type              fully-qualified erased field type; {@code null} except on field entries
 * @param enumConstant      whether a field is an enum constant ({@code ACC_ENUM}); {@code null} except on fields
 */
public record ApiChange(String className, String elementType, String classKind, String member, String status,
                        List<String> changeTypes, String details, Boolean binaryCompatible, Boolean sourceCompatible,
                        boolean breaking, String semver, List<UsageRef> usedBy, List<String> modifiers,
                        Boolean deprecated, String superclass, List<String> interfaces, String name, String type,
                        Boolean enumConstant) {

    /**
     * Builds an {@link ApiChange} without inventory metadata (modifiers, hierarchy, field details).
     */
    public ApiChange(String className, String elementType, String classKind, String member, String status,
            List<String> changeTypes, String details, Boolean binaryCompatible, Boolean sourceCompatible,
            boolean breaking, String semver, List<UsageRef> usedBy) {
        this(className, elementType, classKind, member, status, changeTypes, details, binaryCompatible,
                sourceCompatible, breaking, semver, usedBy, null, null, null, null, null, null, null);
    }

    /**
     * Returns a copy with {@code usedBy} replaced; other fields stay the same.
     */
    public ApiChange withUsedBy(List<UsageRef> usedBy) {
        return new ApiChange(className, elementType, classKind, member, status, changeTypes, details,
                binaryCompatible, sourceCompatible, breaking, semver, usedBy, modifiers, deprecated, superclass,
                interfaces, name, type, enumConstant);
    }

    /**
     * Returns a copy with {@code enumConstant} set; used after a jar scan fills ACC_ENUM.
     */
    public ApiChange withEnumConstant(boolean enumConstant) {
        return new ApiChange(className, elementType, classKind, member, status, changeTypes, details,
                binaryCompatible, sourceCompatible, breaking, semver, usedBy, modifiers, deprecated, superclass,
                interfaces, name, type, enumConstant);
    }
}
