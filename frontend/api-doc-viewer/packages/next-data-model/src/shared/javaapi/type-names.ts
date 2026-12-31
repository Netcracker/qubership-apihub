const QUALIFIED_JAVA_NAME = /[$_\p{ID_Start}][$_\p{ID_Continue}]*(?:\.[$_\p{ID_Start}][$_\p{ID_Continue}]*)*/gu

export class JavaTypeNames {
  // `org.example.Outer$Inner[]` -> `org.example.Outer$Inner`
  public static toJavaBaseTypeName(type: string): string {
    return type.replace(/(\[\]|\.\.\.)+$/, '')
  }

  // `org.example.Outer$Inner[]` -> `org.example.Outer.Inner[]`; a `$` that starts a name is part of it, as in
  // generated classes such as `org.example.$Gson$Types` -> `org.example.$Gson.Types`
  public static toJavaCanonicalTypeName(type: string): string {
    return type.replace(QUALIFIED_JAVA_NAME, name => {
      // Signatures can contain several qualified names, each with its own package boundary.
      const simpleNameStart = name.lastIndexOf('.') + 1
      return name.slice(0, simpleNameStart) + name.slice(simpleNameStart).replace(/(?<=[^$])\$(?=.)/g, '.')
    })
  }

  // `org.example.Outer$Inner[]` -> `Outer.Inner[]`
  public static toJavaSimpleTypeName(type: string): string {
    return type.replace(QUALIFIED_JAVA_NAME, name =>
      JavaTypeNames.toJavaCanonicalTypeName(name.slice(name.lastIndexOf('.') + 1)))
  }

  // `org.example.Outer$Inner` -> `org.example`
  public static toJavaPackageName(className: string): string {
    return className.slice(0, Math.max(className.lastIndexOf('.'), 0))
  }

  // `org.example.Outer$Inner` -> `Outer.Inner`
  public static toJavaDisplayName(className: string): string {
    const packageName = JavaTypeNames.toJavaPackageName(className)
    return JavaTypeNames.toJavaCanonicalTypeName(className.slice(packageName ? packageName.length + 1 : 0))
  }

  // `org.example.Outer$Inner` -> `org.example.Outer`
  public static toJavaEnclosingClassName(className: string): string | undefined {
    const simpleNameStart = className.lastIndexOf('.') + 1
    if (className.length < 2) {
      return undefined
    }
    const separator = className.lastIndexOf('$', className.length - 2)
    return separator > simpleNameStart ? className.slice(0, separator) : undefined
  }
}
