import { DirectiveLocation } from 'graphql'

import {
  BUILT_IN_DIRECTIVE_DEPRECATED,
  BUILT_IN_DIRECTIVE_INCLUDE,
  BUILT_IN_DIRECTIVE_ONE_OF,
  BUILT_IN_DIRECTIVE_SKIP,
  BUILT_IN_DIRECTIVE_SPECIFIED_BY,
  BUILT_IN_DIRECTIVES,
  BUILT_IN_DIRECTIVES_SET,
  GRAPH_API_DIRECTIVE_DEPRECATED_DEFAULT_REASON,
  GRAPH_API_NODE_KIND_BOOLEAN,
  GRAPH_API_NODE_KIND_STRING,
} from './constants'
import { isGraphApiRef, isGraphApiScalarDefinition } from './guards'
import type { GraphApiArgs, GraphApiArgument, GraphApiDirectiveDefinition, GraphApiScalarType } from './types'

type BuiltInDirectiveName = (typeof BUILT_IN_DIRECTIVES)[number]

type StandardBuiltInDirectiveArg = {
  kind: GraphApiScalarType
  nullable: boolean
  default?: string
}

type StandardBuiltInDirectiveSpec = {
  locations: readonly DirectiveLocation[]
  args: Record<string, StandardBuiltInDirectiveArg>
}

// Structural definitions of the five GraphQL built-in directives, used to distinguish
// standard built-ins from overridden ones without importing `specifiedDirectives` at runtime.
// Descriptions are omitted because they vary across GraphQL implementations and do not affect SDL validity.
const STANDARD_BUILT_IN_DIRECTIVES: Record<BuiltInDirectiveName, StandardBuiltInDirectiveSpec> = {
  [BUILT_IN_DIRECTIVE_INCLUDE]: {
    locations: [DirectiveLocation.FIELD, DirectiveLocation.FRAGMENT_SPREAD, DirectiveLocation.INLINE_FRAGMENT],
    args: { if: { kind: GRAPH_API_NODE_KIND_BOOLEAN, nullable: false } },
  },
  [BUILT_IN_DIRECTIVE_SKIP]: {
    locations: [DirectiveLocation.FIELD, DirectiveLocation.FRAGMENT_SPREAD, DirectiveLocation.INLINE_FRAGMENT],
    args: { if: { kind: GRAPH_API_NODE_KIND_BOOLEAN, nullable: false } },
  },
  [BUILT_IN_DIRECTIVE_DEPRECATED]: {
    locations: [
      DirectiveLocation.FIELD_DEFINITION,
      DirectiveLocation.ARGUMENT_DEFINITION,
      DirectiveLocation.INPUT_FIELD_DEFINITION,
      DirectiveLocation.ENUM_VALUE,
    ],
    args: {
      reason: {
        kind: GRAPH_API_NODE_KIND_STRING,
        nullable: true,
        default: GRAPH_API_DIRECTIVE_DEPRECATED_DEFAULT_REASON,
      },
    },
  },
  [BUILT_IN_DIRECTIVE_SPECIFIED_BY]: {
    locations: [DirectiveLocation.SCALAR],
    args: { url: { kind: GRAPH_API_NODE_KIND_STRING, nullable: false } },
  },
  [BUILT_IN_DIRECTIVE_ONE_OF]: {
    locations: [DirectiveLocation.INPUT_OBJECT],
    args: {},
  },
}

export function isStandardBuiltInDirectiveDefinition(name: string, directive: GraphApiDirectiveDefinition): boolean {
  if (!isBuiltInDirectiveName(name) || directive.repeatable) {
    return false
  }

  const expected = STANDARD_BUILT_IN_DIRECTIVES[name]
  return hasMatchingLocations(directive.locations, expected.locations)
    && hasMatchingArgs(directive.args, expected.args)
}

function isBuiltInDirectiveName(name: string): name is BuiltInDirectiveName {
  return BUILT_IN_DIRECTIVES_SET.has(name)
}

function hasMatchingLocations(
  actual: readonly DirectiveLocation[],
  expected: readonly DirectiveLocation[],
): boolean {
  const uniqueActual = new Set(actual)
  return uniqueActual.size === expected.length
    && expected.every(location => uniqueActual.has(location))
}

function hasMatchingArgs(
  actualArgs: GraphApiArgs | undefined,
  expectedArgs: Record<string, StandardBuiltInDirectiveArg>,
): boolean {
  const actualEntries = Object.entries(actualArgs ?? {})
  if (actualEntries.length !== Object.keys(expectedArgs).length) {
    return false
  }

  return actualEntries.every(([argName, actualArg]) => {
    if (!Object.prototype.hasOwnProperty.call(expectedArgs, argName)) {
      return false
    }
    return isMatchingArg(actualArg, expectedArgs[argName])
  })
}

function isMatchingArg(
  actual: GraphApiArgument,
  expected: StandardBuiltInDirectiveArg,
): boolean {
  const hasCustomDirectives = Object.keys(actual.directives ?? {}).length > 0
  if (hasCustomDirectives) {
    return false
  }

  const isNullable = actual.nullable ?? true
  if (isNullable !== expected.nullable || actual.default !== expected.default) {
    return false
  }

  return !isGraphApiRef(actual.typeDef)
    && isGraphApiScalarDefinition(actual.typeDef)
    && actual.typeDef.type.kind === expected.kind
}
