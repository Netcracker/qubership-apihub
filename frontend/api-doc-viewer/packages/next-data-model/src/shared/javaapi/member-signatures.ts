export type JavaFieldSignature = {
  readonly type: string
  readonly name: string
}

export type JavaExecutableSignature = {
  readonly returnType?: string
  readonly name: string
  readonly parameterTypes: string[]
}

// `java.lang.String API_PATH` -> { type: 'java.lang.String', name: 'API_PATH' }
export function parseJavaFieldSignature(signature: string): JavaFieldSignature {
  const [type, name] = splitAtLastSpace(signature)
  return { type, name }
}

// `java.util.List getValues(java.lang.String, boolean)`
//   -> { returnType: 'java.util.List', name: 'getValues', parameterTypes: ['java.lang.String', 'boolean'] }
// `Order()` -> { returnType: undefined, name: 'Order', parameterTypes: [] }
// jdiff writes erased types (no `<…>`), so splitting the parameters on `,` is safe
export function parseJavaExecutableSignature(signature: string): JavaExecutableSignature {
  const { declaration, rawParameters } = splitExecutableSignature(signature)
  const [returnType, name] = splitAtLastSpace(declaration.trim())
  return {
    returnType: returnType || undefined,
    name,
    parameterTypes: parseParameterTypes(rawParameters),
  }
}

function splitExecutableSignature(signature: string): { declaration: string, rawParameters: string } {
  const openParen = signature.indexOf('(')
  const closeParen = signature.lastIndexOf(')')
  const declaration = openParen < 0 ? signature : signature.slice(0, openParen)
  const rawParameters = openParen < 0
    ? ''
    : signature.slice(openParen + 1, closeParen > openParen ? closeParen : undefined)
  return { declaration, rawParameters }
}

function parseParameterTypes(rawParameters: string): string[] {
  const parameters = rawParameters.trim()
  return parameters ? parameters.split(',').map(parameter => parameter.trim()) : []
}

// `java.lang.String NAME` -> [`java.lang.String`, `NAME`]; `NAME` -> [``, `NAME`]
function splitAtLastSpace(text: string): [before: string, after: string] {
  const separator = text.lastIndexOf(' ')
  return [text.slice(0, separator < 0 ? 0 : separator), text.slice(separator + 1)]
}
