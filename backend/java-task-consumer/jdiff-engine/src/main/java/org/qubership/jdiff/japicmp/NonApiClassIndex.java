package org.qubership.jdiff.japicmp;

import java.io.DataInputStream;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Path;
import java.util.HashSet;
import java.util.Set;
import java.util.jar.JarEntry;
import java.util.jar.JarFile;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/** Finds anonymous and local classes from their class-file attributes. */
final class NonApiClassIndex {

    private static final Logger LOG = LoggerFactory.getLogger(NonApiClassIndex.class);

    private NonApiClassIndex() {
    }

    static Set<String> fromJar(Path jar) {
        Set<String> result = new HashSet<>();
        if (jar == null || !jar.toFile().isFile()) {
            return result;
        }
        try (JarFile jarFile = new JarFile(jar.toFile())) {
            var entries = jarFile.entries();
            while (entries.hasMoreElements()) {
                JarEntry entry = entries.nextElement();
                if (!entry.getName().endsWith(".class") || entry.getName().endsWith("module-info.class")) {
                    continue;
                }
                try (InputStream in = jarFile.getInputStream(entry)) {
                    String className = nonApiClassName(in);
                    if (className != null) {
                        result.add(className);
                    }
                } catch (IOException | RuntimeException e) {
                    LOG.debug("Skipping class file {}: {}", entry.getName(), e.getMessage());
                }
            }
        } catch (IOException e) {
            LOG.warn("Failed to index local and anonymous classes from {}: {}", jar, e.getMessage());
        }
        return result;
    }

    private static String nonApiClassName(InputStream input) throws IOException {
        DataInputStream in = new DataInputStream(input);
        if (in.readInt() != 0xCAFEBABE) {
            return null;
        }
        in.readUnsignedShort();
        in.readUnsignedShort();
        int count = in.readUnsignedShort();
        Object[] pool = new Object[count];
        for (int i = 1; i < count; i++) {
            int tag = in.readUnsignedByte();
            switch (tag) {
                case 1 -> pool[i] = in.readUTF();
                case 7 -> pool[i] = in.readUnsignedShort();
                case 3, 4 -> in.readInt();
                case 5, 6 -> { in.readLong(); i++; }
                case 8, 16, 19, 20 -> in.readUnsignedShort();
                case 9, 10, 11, 12, 17, 18 -> { in.readUnsignedShort(); in.readUnsignedShort(); }
                case 15 -> { in.readUnsignedByte(); in.readUnsignedShort(); }
                default -> throw new IOException("Unsupported constant pool tag " + tag);
            }
        }
        in.readUnsignedShort();
        int thisClass = in.readUnsignedShort();
        in.readUnsignedShort();
        int interfaces = in.readUnsignedShort();
        for (int i = 0; i < interfaces; i++) in.readUnsignedShort();
        skipMembers(in);
        skipMembers(in);
        int attributes = in.readUnsignedShort();
        boolean enclosingMethod = false;
        boolean nonApiInnerEntry = false;
        for (int i = 0; i < attributes; i++) {
            String name = utf8(pool, in.readUnsignedShort());
            int length = in.readInt();
            byte[] attribute = in.readNBytes(length);
            if (attribute.length != length) throw new IOException("Truncated class attribute");
            if ("EnclosingMethod".equals(name)) {
                enclosingMethod = true;
            } else if ("InnerClasses".equals(name)) {
                DataInputStream inner = new DataInputStream(new ByteArrayInputStream(attribute));
                int entries = inner.readUnsignedShort();
                for (int j = 0; j < entries; j++) {
                    int innerClass = inner.readUnsignedShort();
                    int outerClass = inner.readUnsignedShort();
                    int innerName = inner.readUnsignedShort();
                    inner.readUnsignedShort();
                    if (innerClass == thisClass && (innerName == 0 || outerClass == 0)) {
                        nonApiInnerEntry = true;
                    }
                }
            }
        }
        if (!enclosingMethod || !nonApiInnerEntry) {
            return null;
        }
        Object classNameIndex = pool[thisClass];
        if (!(classNameIndex instanceof Integer index)) return null;
        String internalName = utf8(pool, index);
        return internalName == null ? null : internalName.replace('/', '.');
    }

    private static void skipMembers(DataInputStream in) throws IOException {
        int count = in.readUnsignedShort();
        for (int i = 0; i < count; i++) {
            in.readUnsignedShort();
            in.readUnsignedShort();
            in.readUnsignedShort();
            int attributes = in.readUnsignedShort();
            for (int a = 0; a < attributes; a++) {
                in.readUnsignedShort();
                in.skipNBytes(Integer.toUnsignedLong(in.readInt()));
            }
        }
    }

    private static String utf8(Object[] pool, int index) {
        return index > 0 && index < pool.length && pool[index] instanceof String value ? value : null;
    }
}
