package org.qubership.jdiff.japicmp;

import java.io.DataInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Path;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import java.util.jar.JarEntry;
import java.util.jar.JarFile;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Indexes enum-constant field names ({@code ACC_ENUM}) from class files inside a jar. japicmp's XML does
 * not carry the flag, so a full API inventory needs this scan to set {@code enumConstant} accurately.
 */
final class EnumConstantIndex {

    private static final Logger LOG = LoggerFactory.getLogger(EnumConstantIndex.class);

    private static final int ACC_ENUM = 0x4000;

    private final Map<String, Set<String>> constantsByClass = new HashMap<>();

    private EnumConstantIndex() {
    }

    static EnumConstantIndex fromJar(Path jar) {
        EnumConstantIndex index = new EnumConstantIndex();
        if (jar == null || !jar.toFile().isFile()) {
            return index;
        }
        try (JarFile jarFile = new JarFile(jar.toFile())) {
            var entries = jarFile.entries();
            while (entries.hasMoreElements()) {
                JarEntry entry = entries.nextElement();
                String name = entry.getName();
                if (!name.endsWith(".class") || name.contains("module-info")) {
                    continue;
                }
                try (InputStream in = jarFile.getInputStream(entry)) {
                    index.readClass(in);
                } catch (IOException | RuntimeException e) {
                    LOG.debug("Skipping class file {}: {}", name, e.getMessage());
                }
            }
        } catch (IOException e) {
            LOG.warn("Failed to index enum constants from {}: {}", jar, e.getMessage());
        }
        return index;
    }

    boolean isEnumConstant(String className, String fieldName) {
        if (className == null || fieldName == null) {
            return false;
        }
        Set<String> constants = constantsByClass.get(className);
        return constants != null && constants.contains(fieldName);
    }

    private void readClass(InputStream in) throws IOException {
        DataInputStream data = new DataInputStream(in);
        if (data.readInt() != 0xCAFEBABE) {
            return;
        }
        data.readUnsignedShort(); // minor
        data.readUnsignedShort(); // major
        int constantPoolCount = data.readUnsignedShort();
        Object[] pool = new Object[constantPoolCount];
        for (int i = 1; i < constantPoolCount; i++) {
            int tag = data.readUnsignedByte();
            switch (tag) {
                case 1 -> pool[i] = data.readUTF(); // Utf8
                case 7 -> pool[i] = data.readUnsignedShort(); // Class -> name index
                case 3, 4 -> data.readInt(); // Integer, Float
                case 5, 6 -> { // Long, Double
                    data.readLong();
                    i++;
                }
                case 8, 16, 19, 20 -> data.readUnsignedShort(); // String, MethodType, Module, Package
                case 9, 10, 11, 12, 17, 18 -> { // Fieldref, Methodref, InterfaceMethodref, NameAndType, Dynamic, InvokeDynamic
                    data.readUnsignedShort();
                    data.readUnsignedShort();
                }
                case 15 -> { // MethodHandle
                    data.readUnsignedByte();
                    data.readUnsignedShort();
                }
                default -> throw new IOException("Unsupported constant pool tag " + tag);
            }
        }
        data.readUnsignedShort(); // access_flags
        int thisClass = data.readUnsignedShort();
        String className = classNameOf(pool, thisClass);
        if (className == null) {
            return;
        }
        data.readUnsignedShort(); // super_class
        int interfacesCount = data.readUnsignedShort();
        for (int i = 0; i < interfacesCount; i++) {
            data.readUnsignedShort();
        }
        int fieldsCount = data.readUnsignedShort();
        for (int i = 0; i < fieldsCount; i++) {
            int access = data.readUnsignedShort();
            int nameIndex = data.readUnsignedShort();
            data.readUnsignedShort(); // descriptor
            int attributesCount = data.readUnsignedShort();
            for (int a = 0; a < attributesCount; a++) {
                data.readUnsignedShort(); // attribute_name
                int length = data.readInt();
                data.skipBytes(length);
            }
            if ((access & ACC_ENUM) != 0) {
                String fieldName = utf8Of(pool, nameIndex);
                if (fieldName != null) {
                    constantsByClass.computeIfAbsent(className, ignored -> new HashSet<>()).add(fieldName);
                }
            }
        }
    }

    private static String classNameOf(Object[] pool, int classIndex) {
        if (classIndex <= 0 || classIndex >= pool.length || !(pool[classIndex] instanceof Integer nameIndex)) {
            return null;
        }
        String internal = utf8Of(pool, nameIndex);
        return internal == null ? null : internal.replace('/', '.');
    }

    private static String utf8Of(Object[] pool, int index) {
        if (index <= 0 || index >= pool.length) {
            return null;
        }
        Object value = pool[index];
        return value instanceof String s ? s : null;
    }
}
