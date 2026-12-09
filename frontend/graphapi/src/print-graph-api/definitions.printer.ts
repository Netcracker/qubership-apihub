import { GRAPH_API_NODE_KIND_OBJECT, GRAPH_API_NODE_KIND_INTERFACE, BUILT_IN_DIRECTIVES_SET } from "../constants"
import { GraphApiComponents, GraphApiDirectiveDefinition, GraphApiScalarDefinition, GraphApiObjectDefinition, GraphApiUnionDefinition, GraphApiEnumDefinition, GraphApiInputObjectDefinition } from "../types"
import { printDescription, typeName, printBlock } from "./atomics.printer"
import { BUILT_IN_SCALARS, GRAPH_API_DEFAULT_INDENT } from "./declarations"
import { printArgsDefinition, printUsedDirectives, printImplementedInterfaces, printFields, printInputFields } from "./definition-parts.printer"
import { OVERRIDDEN_BUILT_IN_DIRECTIVES } from "../build-graph-api/of-schema/declarations"

export function printDirectiveDefinition(
  name: string,
  directive: GraphApiDirectiveDefinition,
  components: GraphApiComponents = {}
): string {
  // Don't print built-in directives unless they're overridden
  if (directive.synthetic || (BUILT_IN_DIRECTIVES_SET.has(name) && !OVERRIDDEN_BUILT_IN_DIRECTIVES.has(name))) {
    return ""
  }

  return (
    printDescription(directive.description) +
    'directive @' +
    name +
    printArgsDefinition(directive.args, '', components) +
    (directive.repeatable ? ' repeatable' : '') +
    ' on ' +
    directive.locations.join(' | ')
  )
}

export function printScalar(name: string, type: GraphApiScalarDefinition, components: GraphApiComponents = {}): string {
  if (type.synthetic) { return "" }
  if (BUILT_IN_SCALARS.some(builtInScalarName => builtInScalarName === name)) { return "" }

  return (
    printDescription(type.description) +
    `scalar ${name}` +
    printUsedDirectives(type.directives, components)
  )
}

export function printObject(
  name: string,
  type: GraphApiObjectDefinition<typeof GRAPH_API_NODE_KIND_OBJECT>,
  components: GraphApiComponents = {}
): string {
  return (
    printDescription(type.description) +
    `type ${name}` +
    printUsedDirectives(type.directives, components) +
    printImplementedInterfaces(type.type.interfaces) +
    printFields(type, components)
  )
}

export function printInterface(
  name: string,
  type: GraphApiObjectDefinition<typeof GRAPH_API_NODE_KIND_INTERFACE>,
  components: GraphApiComponents = {}
): string {
  return (
    printDescription(type.description) +
    `interface ${name}` +
    printUsedDirectives(type.directives, components) +
    printImplementedInterfaces(type.type.interfaces) +
    printFields(type, components)
  )
}

export function printUnion(name: string, type: GraphApiUnionDefinition, components: GraphApiComponents = {}): string {
  const types = type.type.oneOf.map((item) => typeName(item))
  if (types.length === 0) { return '' }
  return (
    printDescription(type.description) +
    `union ${name}` +
    printUsedDirectives(type.directives, components) +
    ' = ' + types.join(' | ')
  )
}

export function printEnum(name: string, type: GraphApiEnumDefinition, components: GraphApiComponents = {}): string {
  if (type.synthetic) { return "" }
  const values = Object.entries(type.type.values ?? {}).map(([key, value], i) => {
    return (
      printDescription(value.description, GRAPH_API_DEFAULT_INDENT, i === 0) +
      GRAPH_API_DEFAULT_INDENT +
      key +
      printUsedDirectives(value.directives, components)
    )
  })

  return (
    printDescription(type.description) +
    `enum ${name}` +
    printUsedDirectives(type.directives, components) +
    printBlock(values)
  )
}

export function printInputObject(
  name: string,
  type: GraphApiInputObjectDefinition,
  components: GraphApiComponents = {}
): string {
  return (
    printDescription(type.description) +
    `input ${name}` +
    printUsedDirectives(type.directives, components) +
    printInputFields(type, components)
  )
}
