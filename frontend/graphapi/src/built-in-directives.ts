import { isNonNullType, isScalarType, specifiedDirectives } from 'graphql'
import type { DirectiveLocation } from 'graphql'

import { getScalarType } from './build-graph-api/utils'
import { isGraphApiRef, isGraphApiScalarDefinition } from './guards'
import type { GraphApiArgs, GraphApiArgument, GraphApiDirectiveDefinition, GraphApiScalarType } from './types'

type StandardBuiltInDirectiveArg = {
  kind: GraphApiScalarType | undefined
  nullable: boolean
  default: unknown
}

// Compare against the GraphQL runtime's signatures, not its descriptions.
const STANDARD_BUILT_IN_DIRECTIVES = new Map(specifiedDirectives.map(directive => [
  directive.name,
  {
    locations: directive.locations,
    repeatable: directive.isRepeatable,
    args: Object.fromEntries(directive.args.map(arg => {
      const { type: argType } = arg
      const nonNull = isNonNullType(argType)
      const type = nonNull ? argType.ofType : argType
      return [arg.name, {
        kind: isScalarType(type) ? getScalarType(type).kind : undefined,
        nullable: !nonNull,
        default: arg.defaultValue,
      }]
    })),
  },
]))

export function isStandardBuiltInDirectiveDefinition(name: string, directive: GraphApiDirectiveDefinition): boolean {
  const expected = STANDARD_BUILT_IN_DIRECTIVES.get(name)
  return expected !== undefined
    && (directive.repeatable ?? false) === expected.repeatable
    && hasMatchingLocations(directive.locations, expected.locations)
    && hasMatchingArgs(directive.args, expected.args)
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
