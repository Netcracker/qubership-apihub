export type JavaFieldSignature = {
  readonly type: string
  readonly name: string
}

export type JavaExecutableSignature = {
  readonly returnType?: string
  readonly name: string
  readonly parameterTypes: string[]
}

export class JavaMemberSignatures {
  // `java.lang.String API_PATH` -> { type: 'java.lang.String', name: 'API_PATH' }
  public static parseJavaFieldSignature(signature: string): JavaFieldSignature {
    const [type, name] = JavaMemberSignatures.splitAtLastSpace(signature.trim())
    return { type, name }
  }

  // `java.util.List getValues(java.lang.String, boolean)`
  //   -> { returnType: 'java.util.List', name: 'getValues', parameterTypes: ['java.lang.String', 'boolean'] }
  // `Order()` -> { returnType: undefined, name: 'Order', parameterTypes: [] }
  // jdiff normally writes erased types. Depth tracking also accepts enriched signatures with generic types.
  public static parseJavaExecutableSignature(signature: string): JavaExecutableSignature {
    const { declaration, rawParameters } = JavaMemberSignatures.splitExecutableSignature(signature)
    const [returnType, name] = JavaMemberSignatures.splitAtLastSpace(declaration.trim())
    return {
      returnType: returnType || undefined,
      name,
      parameterTypes: JavaMemberSignatures.parseParameterTypes(rawParameters),
    }
  }

  private static splitExecutableSignature(signature: string): { declaration: string, rawParameters: string } {
    const openParen = signature.indexOf('(')
    const closeParen = signature.lastIndexOf(')')
    const declaration = openParen < 0 ? signature : signature.slice(0, openParen)
    const rawParameters = openParen < 0
      ? ''
      : signature.slice(openParen + 1, closeParen > openParen ? closeParen : undefined)
    return { declaration, rawParameters }
  }

  private static parseParameterTypes(rawParameters: string): string[] {
    const parameters = rawParameters.trim()
    if (!parameters) {
      return []
    }
    const types: string[] = []
    let depth = 0
    let start = 0
    for (let index = 0; index < parameters.length; index++) {
      const character = parameters[index]
      if (character === '<') {
        depth++
      } else if (character === '>' && depth > 0) {
        depth--
      } else if (character === ',' && depth === 0) {
        types.push(parameters.slice(start, index).trim())
        start = index + 1
      }
    }
    types.push(parameters.slice(start).trim())
    return types
  }

  // `java.lang.String NAME` -> [`java.lang.String`, `NAME`]; `NAME` -> [``, `NAME`]
  private static splitAtLastSpace(text: string): [before: string, after: string] {
    const trimmed = text.trim()
    const separator = trimmed.lastIndexOf(' ')
    if (separator < 0) {
      return ['', trimmed]
    }
    return [trimmed.slice(0, separator).trim(), trimmed.slice(separator + 1).trim()]
  }
}
