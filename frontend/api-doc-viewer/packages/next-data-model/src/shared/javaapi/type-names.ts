class JavaTypeNames {
  // `org.example.Outer$Inner[]` -> `org.example.Outer$Inner`
  public static toJavaBaseTypeName(type: string): string {
    return type.replace(/(\[\]|\.\.\.)+$/, '')
  }

  // `org.example.Outer$Inner[]` -> `org.example.Outer.Inner[]`; a `$` that starts a name is part of it, as in
  // generated classes such as `org.example.$Gson$Types` -> `org.example.$Gson.Types`
  public static toJavaCanonicalTypeName(type: string): string {
    return type.replace(/(?<=[^.$])\$/g, '.')
  }

  // `org.example.Outer$Inner[]` -> `Outer.Inner[]`
  public static toJavaSimpleTypeName(type: string): string {
    const base = JavaTypeNames.toJavaBaseTypeName(type)
    return JavaTypeNames.toJavaCanonicalTypeName(base.slice(base.lastIndexOf('.') + 1)) + type.slice(base.length)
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
    const separator = className.lastIndexOf('$')
    return separator > 0 && className[separator - 1] !== '.' ? className.slice(0, separator) : undefined
  }
}

export const {
  toJavaBaseTypeName,
  toJavaCanonicalTypeName,
  toJavaSimpleTypeName,
  toJavaPackageName,
  toJavaDisplayName,
  toJavaEnclosingClassName,
} = JavaTypeNames
