import {
  GRAPH_API_NODE_KIND_OBJECT,
  GRAPH_QL_DEFAULT_ROOT_TYPE_NAMES,
  GRAPH_QL_MUTATION_TYPE_NAME_DEFAULT,
  GRAPH_QL_QUERY_TYPE_NAME_DEFAULT,
  GRAPH_QL_SUBSCRIPTION_TYPE_NAME_DEFAULT
} from "../constants"
import { GraphApiSchema, GraphApiObjectDefinition, GraphApiObjectKind, GraphApiComponents } from "../types"
import { printDescription, printBlock, typePrinter } from "./atomics.printer"
import { GRAPH_API_COMPONENT_KINDS, NAMED_TYPE_COMPONENT_KINDS, Maybe } from "./declarations"
import { printUsedDirectives } from "./definition-parts.printer"
import { printObject } from "./definitions.printer"

export function printSchemaDefinition(schema: GraphApiSchema): Maybe<string> {
  const queriesCount = Object.keys(schema.queries || {}).length
  const mutationionsCount = Object.keys(schema.mutations || {}).length
  const subscriptionsCount = Object.keys(schema.subscriptions || {}).length

  if (!queriesCount && !mutationionsCount && !subscriptionsCount) {
    // GraphQL SDL requires at least one root operation type in a `schema` block, so emit `extend schema` to keep schema directives.
    return Object.keys(schema.directives ?? {}).length > 0
      ? `extend schema${printUsedDirectives(schema.directives, schema.components)}`
      : undefined
  }

  // Use the original root type names if available, otherwise fall back to standard names
  const queryTypeName = schema.queryTypeName || GRAPH_QL_QUERY_TYPE_NAME_DEFAULT
  const mutationTypeName = schema.mutationTypeName || GRAPH_QL_MUTATION_TYPE_NAME_DEFAULT
  const subscriptionTypeName = schema.subscriptionTypeName || GRAPH_QL_SUBSCRIPTION_TYPE_NAME_DEFAULT

  const hasCustomRootTypes = (queriesCount && queryTypeName !== GRAPH_QL_QUERY_TYPE_NAME_DEFAULT) ||
                             (mutationionsCount && mutationTypeName !== GRAPH_QL_MUTATION_TYPE_NAME_DEFAULT) ||
                             (subscriptionsCount && subscriptionTypeName !== GRAPH_QL_SUBSCRIPTION_TYPE_NAME_DEFAULT)

  // Emit an explicit schema definition if any of:
  // 1. there's a description, or
  // 2. non-standard root type names are used (not Query/Mutation/Subscription), or
  // 3. a non-root type is named like a default root (see hasNamedTypeUsingDefaultRootName), or
  // 4. schema directives must be retained.
  if (schema.description || hasCustomRootTypes || hasNamedTypeUsingDefaultRootName(schema.components) || Object.keys(schema.directives ?? {}).length > 0) {
    const block = []
    queriesCount && block.push(`  query: ${queryTypeName}`)
    mutationionsCount && block.push(`  mutation: ${mutationTypeName}`)
    subscriptionsCount && block.push(`  subscription: ${subscriptionTypeName}`)
    return (
      printDescription(schema.description) +
      'schema' +
      printUsedDirectives(schema.directives, schema.components) +
      printBlock(block)
    )
  }
}

// Returns true if any component named type uses a default root name (Query/Mutation/Subscription) —
// such a type forces an explicit schema block to stay lossless. Root operation types are stored
// separately (queries/mutations/subscriptions), never in components, so a match here is always a
// NON-root type that would otherwise be promoted to a root on re-parse.
function hasNamedTypeUsingDefaultRootName(components: GraphApiComponents = {}): boolean {
  for (const kind of NAMED_TYPE_COMPONENT_KINDS) {
    const definitions = components[kind]
    if (!definitions) {
      continue
    }
    for (const rootName of GRAPH_QL_DEFAULT_ROOT_TYPE_NAMES) {
      if (rootName in definitions) {
        return true
      }
    }
  }
  return false
}

export function printOperations(
  name: string,
  operations?: GraphApiObjectDefinition<GraphApiObjectKind>['type']['methods'],
  components: GraphApiComponents = {}
): string {
  if (!operations) { return "" }
  return printObject(name, {
    title: name,
    type: {
      kind: GRAPH_API_NODE_KIND_OBJECT,
      methods: operations,
    },
  }, components)
}

export function printTypeDefinitions(components: GraphApiComponents = {}): string[] {
  const printedTypes: string[] = []

  for (const kind of GRAPH_API_COMPONENT_KINDS) {
    const printType = typePrinter(kind)!
    const definitions = components[kind]

    if (!definitions) { continue }

    for (const [name, definition] of Object.entries(definitions)) {
      // Resolve `$ref`s when printing default values and directive arguments.
      const printed = printType(name, definition, components)
      if (printed) {
        printedTypes.push(printed)
      }
    }
  }

  return printedTypes
}
