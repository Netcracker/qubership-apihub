package org.qubership.jdiff.japicmp;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import javax.xml.XMLConstants;
import javax.xml.parsers.DocumentBuilder;
import javax.xml.parsers.DocumentBuilderFactory;
import javax.xml.parsers.ParserConfigurationException;
import org.qubership.jdiff.model.ApiChange;
import org.qubership.jdiff.tools.ToolExecutionException;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.Node;
import org.xml.sax.SAXException;

/**
 * Parses a japicmp XML report into the unified {@link ApiChange} model.
 */
public final class JapicmpXmlParser {

    private static final String NOT_APPLICABLE = "n.a.";

    private JapicmpXmlParser() {
    }

    /**
     * Parses the japicmp XML report at {@code xmlFile}.
     *
     * @param xmlFile          path to the japicmp XML report
     * @param includeUnchanged whether to emit entries for elements whose {@code changeStatus} is
     *                         {@code UNCHANGED} and that carry no compatibility changes of their own
     * @return the parsed result
     */
    public static JapicmpResult parse(Path xmlFile, boolean includeUnchanged) {
        return parse(xmlFile, includeUnchanged, null);
    }

    /**
     * Parses the japicmp XML report and, when {@code newJar} is set, fills {@code enumConstant} from
     * {@code ACC_ENUM} in that jar's class files.
     */
    public static JapicmpResult parse(Path xmlFile, boolean includeUnchanged, Path newJar) {
        Document document = loadDocument(xmlFile);
        Element root = document.getDocumentElement();

        String oldVersion = attr(root, "oldVersion");
        String newVersion = attr(root, "newVersion");
        String semverVerdict = mapSemver(attr(root, "semanticVersioning"));

        List<ApiChange> changes = new ArrayList<>();
        java.util.Set<String> nonApiClasses = new java.util.HashSet<>();
        if (newJar != null) {
            nonApiClasses.addAll(NonApiClassIndex.fromJar(newJar));
        }
        Element classesEl = firstChild(root, "classes");
        if (classesEl != null) {
            for (Element classEl : childElements(classesEl, "class")) {
                processClass(classEl, includeUnchanged, changes);
            }
        }
        if (newJar != null) {
            EnumConstantIndex enumConstants = EnumConstantIndex.fromJar(newJar);
            for (int i = 0; i < changes.size(); i++) {
                ApiChange change = changes.get(i);
                if (!"FIELD".equals(change.elementType()) || change.name() == null) {
                    continue;
                }
                changes.set(i, change.withEnumConstant(enumConstants.isEnumConstant(change.className(), change.name())));
            }
        }
        changes.removeIf(change -> nonApiClasses.contains(change.className()));
        return new JapicmpResult(oldVersion, newVersion, semverVerdict, changes);
    }

    /** Parses a comparison report and filters local/anonymous classes found in either jar. */
    public static JapicmpResult parse(Path xmlFile, boolean includeUnchanged, Path oldJar, Path newJar) {
        JapicmpResult result = parse(xmlFile, includeUnchanged, newJar);
        if (oldJar == null) {
            return result;
        }
        java.util.Set<String> nonApiClasses = new java.util.HashSet<>(NonApiClassIndex.fromJar(oldJar));
        nonApiClasses.addAll(NonApiClassIndex.fromJar(newJar));
        return new JapicmpResult(result.oldVersion(), result.newVersion(), result.semverVerdict(),
                result.changes().stream().filter(change -> !nonApiClasses.contains(change.className())).toList());
    }

    private static void processClass(Element classEl, boolean includeUnchanged, List<ApiChange> changes) {
        String className = attr(classEl, "fullyQualifiedName");
        String status = attr(classEl, "changeStatus");
        Boolean binaryCompatible = parseBool(attr(classEl, "binaryCompatible"));
        Boolean sourceCompatible = parseBool(attr(classEl, "sourceCompatible"));
        String classKind = classElementType(classEl);
        List<String> changeTypes = readCompatibilityChanges(classEl);

        if (shouldEmit(status, changeTypes, includeUnchanged)) {
            String details = JapicmpDetailsExtractor.extractClassDetails(classEl);
            List<String> modifiers = readModifiers(classEl, classKind, true);
            Boolean deprecated = hasDeprecatedAnnotation(classEl);
            String superclass = readSuperclass(classEl, classKind);
            List<String> interfaces = readInterfaces(classEl);
            changes.add(buildChange(className, classKind, classKind, null, status, changeTypes, details,
                    binaryCompatible, sourceCompatible, modifiers, deprecated, superclass, interfaces, null, null,
                    null));
        }

        for (Node child = classEl.getFirstChild(); child != null; child = child.getNextSibling()) {
            if (!(child instanceof Element childEl)) {
                continue;
            }
            switch (childEl.getTagName()) {
                case "constructors" -> processMembers(childEl, "constructor", className, classKind, "CONSTRUCTOR",
                        includeUnchanged, changes);
                case "fields" -> processMembers(childEl, "field", className, classKind, "FIELD", includeUnchanged,
                        changes);
                case "methods" -> processMembers(childEl, "method", className, classKind, "METHOD", includeUnchanged,
                        changes);
                default -> {
                    // other class children (annotations, attributes, classType, ...) are not member containers
                }
            }
        }
    }

    private static void processMembers(Element containerEl, String tag, String className, String classKind,
            String elementType, boolean includeUnchanged, List<ApiChange> changes) {
        for (Element memberEl : childElements(containerEl, tag)) {
            String status = attr(memberEl, "changeStatus");
            List<String> changeTypes = readCompatibilityChanges(memberEl);
            if (!shouldEmit(status, changeTypes, includeUnchanged)) {
                continue;
            }
            Boolean binaryCompatible = parseBool(attr(memberEl, "binaryCompatible"));
            Boolean sourceCompatible = parseBool(attr(memberEl, "sourceCompatible"));
            String member = buildMemberSignature(memberEl, tag);
            String details = JapicmpDetailsExtractor.extractMemberDetails(memberEl, tag);
            String name = attr(memberEl, "name");
            String type = "field".equals(tag) ? newOrOld(firstChild(memberEl, "type")) : null;
            List<String> modifiers = readModifiers(memberEl, classKind, false);
            Boolean deprecated = hasDeprecatedAnnotation(memberEl);
            Boolean enumConstant = "field".equals(tag) ? Boolean.FALSE : null;
            changes.add(buildChange(className, elementType, classKind, member, status, changeTypes, details,
                    binaryCompatible, sourceCompatible, modifiers, deprecated, null, null, name, type, enumConstant));
        }
    }

    private static boolean shouldEmit(String status, List<String> changeTypes, boolean includeUnchanged) {
        return !"UNCHANGED".equals(status) || !changeTypes.isEmpty() || includeUnchanged;
    }

    private static ApiChange buildChange(String className, String elementType, String classKind, String member,
            String status, List<String> changeTypes, String details, Boolean binaryCompatible,
            Boolean sourceCompatible, List<String> modifiers, Boolean deprecated, String superclass,
            List<String> interfaces, String name, String type, Boolean enumConstant) {
        boolean breaking = !(Boolean.TRUE.equals(binaryCompatible) && Boolean.TRUE.equals(sourceCompatible));
        String semver;
        if (breaking) {
            semver = "MAJOR";
        } else if ("NEW".equals(status)) {
            semver = "MINOR";
        } else if ("UNCHANGED".equals(status) && changeTypes.isEmpty()) {
            semver = "NONE";
        } else {
            semver = "PATCH";
        }
        return new ApiChange(className, elementType, classKind, member, status, changeTypes, details,
                binaryCompatible, sourceCompatible, breaking, semver, null, modifiers, deprecated, superclass,
                interfaces, name, type, enumConstant);
    }

    private static List<String> readModifiers(Element el, String classKind, boolean classLevel) {
        Element modifiersEl = firstChild(el, "modifiers");
        if (modifiersEl == null) {
            return List.of();
        }
        boolean isPublic = false;
        boolean isProtected = false;
        boolean isAbstract = false;
        boolean isStatic = false;
        boolean isFinal = false;
        boolean isSynchronized = false;
        boolean isTransient = false;
        boolean isVolatile = false;
        for (Element modifier : childElements(modifiersEl, "modifier")) {
            String value = newOrOldModifier(modifier);
            if (value == null) {
                continue;
            }
            switch (value) {
                case "PUBLIC" -> isPublic = true;
                case "PROTECTED" -> isProtected = true;
                case "ABSTRACT" -> isAbstract = true;
                case "STATIC" -> isStatic = true;
                case "FINAL" -> isFinal = true;
                case "SYNCHRONIZED" -> isSynchronized = true;
                case "TRANSIENT" -> isTransient = true;
                case "VOLATILE" -> isVolatile = true;
                default -> {
                    // NON_* and other japicmp flags are not part of the public API surface
                }
            }
        }
        List<String> modifiers = new ArrayList<>();
        if (isPublic) {
            modifiers.add("public");
        } else if (isProtected) {
            modifiers.add("protected");
        }
        if (isAbstract) {
            modifiers.add("abstract");
        }
        if (isStatic) {
            modifiers.add("static");
        }
        if (isFinal) {
            modifiers.add("final");
        }
        if (!classLevel && "INTERFACE".equals(classKind) && !isAbstract && !isStatic) {
            modifiers.add("default");
        }
        if (isSynchronized) {
            modifiers.add("synchronized");
        }
        if (isTransient) {
            modifiers.add("transient");
        }
        if (isVolatile) {
            modifiers.add("volatile");
        }
        return List.copyOf(modifiers);
    }

    private static String newOrOldModifier(Element modifier) {
        String newValue = attr(modifier, "newValue");
        if (isPresent(newValue)) {
            return newValue.toUpperCase(Locale.ROOT);
        }
        String oldValue = attr(modifier, "oldValue");
        return isPresent(oldValue) ? oldValue.toUpperCase(Locale.ROOT) : null;
    }

    private static Boolean hasDeprecatedAnnotation(Element el) {
        Element annotations = firstChild(el, "annotations");
        if (annotations == null) {
            return false;
        }
        for (Element annotation : childElements(annotations, "annotation")) {
            String fqn = attr(annotation, "fullyQualifiedName");
            if (!"java.lang.Deprecated".equals(fqn)) {
                continue;
            }
            String status = attr(annotation, "changeStatus");
            if (!"REMOVED".equals(status)) {
                return true;
            }
        }
        return false;
    }

    private static String readSuperclass(Element classEl, String classKind) {
        if ("INTERFACE".equals(classKind) || "ANNOTATION".equals(classKind)) {
            return null;
        }
        Element superclass = firstChild(classEl, "superclass");
        if (superclass == null) {
            return null;
        }
        String name = attr(superclass, "superclassNew");
        if (!isPresent(name)) {
            name = attr(superclass, "superclassOld");
        }
        if (!isPresent(name) || "java.lang.Object".equals(name)) {
            return null;
        }
        return name;
    }

    private static List<String> readInterfaces(Element classEl) {
        Element interfacesEl = firstChild(classEl, "interfaces");
        if (interfacesEl == null) {
            return List.of();
        }
        List<String> interfaces = new ArrayList<>();
        for (Element iface : childElements(interfacesEl, "interface")) {
            if ("REMOVED".equals(attr(iface, "changeStatus"))) {
                continue;
            }
            String name = attr(iface, "fullyQualifiedName");
            if (isPresent(name)) {
                interfaces.add(name);
            }
        }
        return List.copyOf(interfaces);
    }

    private static String classElementType(Element classEl) {
        Element classType = firstChild(classEl, "classType");
        if (classType == null) {
            return null;
        }
        String newType = attr(classType, "newType");
        if (isPresent(newType)) {
            return newType;
        }
        return attr(classType, "oldType");
    }

    private static List<String> readCompatibilityChanges(Element el) {
        Element container = firstChild(el, "compatibilityChanges");
        if (container == null) {
            return List.of();
        }
        List<String> types = new ArrayList<>();
        for (Element change : childElements(container, "compatibilityChange")) {
            types.add(attr(change, "type"));
        }
        return types;
    }

    private static String buildMemberSignature(Element memberEl, String tag) {
        String name = attr(memberEl, "name");
        return switch (tag) {
            case "method" -> newOrOld(firstChild(memberEl, "returnType")) + " " + name
                    + "(" + String.join(", ", paramTypes(memberEl)) + ")";
            case "constructor" -> name + "(" + String.join(", ", paramTypes(memberEl)) + ")";
            case "field" -> newOrOld(firstChild(memberEl, "type")) + " " + name;
            default -> name;
        };
    }

    private static List<String> paramTypes(Element memberEl) {
        Element parameters = firstChild(memberEl, "parameters");
        if (parameters == null) {
            return List.of();
        }
        List<String> types = new ArrayList<>();
        for (Element parameter : childElements(parameters, "parameter")) {
            types.add(attr(parameter, "type"));
        }
        return types;
    }

    private static String newOrOld(Element el) {
        if (el == null) {
            return null;
        }
        String newValue = attr(el, "newValue");
        if (isPresent(newValue)) {
            return newValue;
        }
        return attr(el, "oldValue");
    }

    private static boolean isPresent(String value) {
        return value != null && !value.isBlank() && !NOT_APPLICABLE.equals(value);
    }

    private static String mapSemver(String semanticVersioning) {
        if (semanticVersioning == null) {
            return null;
        }
        return switch (semanticVersioning) {
            case "1.0.0" -> "MAJOR";
            case "0.1.0" -> "MINOR";
            case "0.0.1" -> "PATCH";
            default -> null;
        };
    }

    private static Boolean parseBool(String value) {
        return value == null ? null : Boolean.valueOf(value);
    }

    private static String attr(Element el, String name) {
        return el.hasAttribute(name) ? el.getAttribute(name) : null;
    }

    private static Element firstChild(Element parent, String tagName) {
        for (Node n = parent.getFirstChild(); n != null; n = n.getNextSibling()) {
            if (n instanceof Element el && el.getTagName().equals(tagName)) {
                return el;
            }
        }
        return null;
    }

    private static List<Element> childElements(Element parent, String tagName) {
        List<Element> result = new ArrayList<>();
        for (Node n = parent.getFirstChild(); n != null; n = n.getNextSibling()) {
            if (n instanceof Element el && el.getTagName().equals(tagName)) {
                result.add(el);
            }
        }
        return result;
    }

    private static Document loadDocument(Path xmlFile) {
        try {
            DocumentBuilderFactory factory = DocumentBuilderFactory.newInstance();
            factory.setFeature(XMLConstants.FEATURE_SECURE_PROCESSING, true);
            factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
            factory.setXIncludeAware(false);
            factory.setExpandEntityReferences(false);
            DocumentBuilder builder = factory.newDocumentBuilder();
            try (InputStream in = Files.newInputStream(xmlFile)) {
                Document document = builder.parse(in);
                document.getDocumentElement().normalize();
                return document;
            }
        } catch (ParserConfigurationException | SAXException | IOException e) {
            throw new ToolExecutionException("Failed to parse japicmp XML report: " + xmlFile, e);
        }
    }
}
