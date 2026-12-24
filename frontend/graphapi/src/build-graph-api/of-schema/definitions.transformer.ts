import { GraphQLDirective, GraphQLEnumType, GraphQLInputObjectType, GraphQLInterfaceType, GraphQLObjectType, GraphQLScalarType, GraphQLUnionType, Kind } from 'graphql';
import { isStandardBuiltInDirectiveDefinition } from '../../built-in-directives';
import { BUILT_IN_DIRECTIVES_SET, GRAPH_API_NODE_KIND_ENUM, GRAPH_API_NODE_KIND_INPUT_OBJECT, GRAPH_API_NODE_KIND_INTERFACE, GRAPH_API_NODE_KIND_OBJECT, GRAPH_API_NODE_KIND_UNION } from '../../constants';
import { getScalarType } from "../utils";
import { GraphApiAnyDefinition, GraphApiAnyUsage, GraphApiArgument, GraphApiDirectiveDefinition, GraphApiEnumDefinition, GraphApiInputObjectDefinition, GraphApiInputUsage, GraphApiObjectDefinition, GraphApiObjectKind, GraphApiOperation, GraphApiScalarDefinition, GraphApiUnionDefinition, GraphEnumValue } from '../../types';
import { transformBaseType, transformNamedType } from './atomics.transformer';
import { UsedBuiltInDirectives } from './declarations';
import { transformArgs, transformType2Definition, transformType2Usage, transformUsedDirectives } from './definition-parts.transformer';
import { createRef } from './utils';

export function transformDirectiveType2Definition(
  directive: GraphQLDirective,
  usedBuiltInDirectives: UsedBuiltInDirectives
): GraphApiDirectiveDefinition {
  return {
    title: directive.name,
    ...directive.extensions.synthetic ? { synthetic: true } : {},
    ...directive.description ? { description: directive.description } : {},
    locations: [...directive.locations],
    ...directive.args.length ? { args: transformArgs(directive.args, usedBuiltInDirectives) } : {},
    ...directive.isRepeatable ? { repeatable: true } : {},
  }
}

export function directiveType2DefinitionReducer(
  result: Record<string, GraphApiDirectiveDefinition>,
  directive: GraphQLDirective,
  usedBuiltInDirectives: UsedBuiltInDirectives
) {
  const transformed = transformDirectiveType2Definition(directive, usedBuiltInDirectives)
  const isBuiltIn = BUILT_IN_DIRECTIVES_SET.has(directive.name)
  const isStandardBuiltIn = isBuiltIn && isStandardBuiltInDirectiveDefinition(directive.name, transformed)
  if (isStandardBuiltIn && directive.astNode) {
    transformed.explicitBuiltIn = true
  }
  if (!isStandardBuiltIn || transformed.explicitBuiltIn || usedBuiltInDirectives.has(directive.name)) {
    result[directive.name] = transformed
  }
  return result
}

export function transformDirectiveTypes2Definitions(
  directives: ReadonlyArray<GraphQLDirective>,
  usedBuiltInDirectives: UsedBuiltInDirectives
) {
  const directiveDefinitions = directives.reduce<Record<string, GraphApiDirectiveDefinition>>(
    (result, directive) => directiveType2DefinitionReducer(result, directive, usedBuiltInDirectives),
    {}
  )
  return Object.keys(directiveDefinitions).length ? { directives: directiveDefinitions } : {}
}

export function transformScalarType2Definition(
  scalarType: GraphQLScalarType,
  usedBuiltInDirectives: UsedBuiltInDirectives
): GraphApiScalarDefinition {
  return {
    ...transformNamedType(scalarType, usedBuiltInDirectives),
    ...scalarType.extensions.synthetic ? { synthetic: true } : {},
    type: getScalarType(scalarType),
  }
}

export function isGraphQLInterfaceType(
  objectType: GraphQLObjectType | GraphQLInterfaceType
): objectType is GraphQLInterfaceType {
  return objectType.astNode?.kind === Kind.INTERFACE_TYPE_DEFINITION
}

export function transformObjectType2Definition(
  objectType: GraphQLObjectType | GraphQLInterfaceType,
  usedBuiltInDirectives: UsedBuiltInDirectives
): GraphApiObjectDefinition<GraphApiObjectKind> {
  const methods: Record<string, GraphApiOperation> = {}
  const fields = objectType.getFields()
  const interfaces = objectType
    .getInterfaces()
    .map((item) => ({
      $ref: createRef(item.astNode!.kind, item.name)
    }))

  for (const [name, field] of Object.entries(fields)) {
    methods[name] = {
      ...transformBaseType(field, usedBuiltInDirectives),
      ...field.args.length ? { args: transformArgs(field.args, usedBuiltInDirectives) } : {},
      output: transformType2Usage(field.type) as GraphApiAnyUsage
    }
  }

  return {
    ...transformNamedType(objectType, usedBuiltInDirectives),
    type: {
      kind: isGraphQLInterfaceType(objectType)
        ? GRAPH_API_NODE_KIND_INTERFACE
        : GRAPH_API_NODE_KIND_OBJECT,
      ...Object.keys(methods).length ? { methods: methods } : {},
      ...interfaces.length ? { interfaces } : {},
    },
  }
}

export function transformInputObjectType2Definition(
  inputObjectType: GraphQLInputObjectType,
  usedBuiltInDirectives: UsedBuiltInDirectives
): GraphApiInputObjectDefinition {
  const properties: Record<string, GraphApiArgument> = {}
  const fields = inputObjectType.getFields()

  for (const [name, field] of Object.entries(fields)) {
    properties[name] = {
      ...transformBaseType(field, usedBuiltInDirectives),
      ...transformType2Usage(field.type, false, field.defaultValue),
    } as GraphApiInputUsage
  }

  return {
    ...transformBaseType(inputObjectType, usedBuiltInDirectives),
    title: inputObjectType.name,
    type: {
      kind: GRAPH_API_NODE_KIND_INPUT_OBJECT,
      ...Object.keys(properties).length ? { properties } : {},
    },
  }
}

export function transformUnionType2Definition(
  unionType: GraphQLUnionType,
  usedBuiltInDirectives: UsedBuiltInDirectives
): GraphApiUnionDefinition {
  return {
    ...transformNamedType(unionType, usedBuiltInDirectives),
    type: {
      kind: GRAPH_API_NODE_KIND_UNION,
      oneOf: unionType
        .getTypes()
        .map(item => transformType2Definition(item) as GraphApiAnyDefinition)
    }
  }
}

export function transformEnumType2Definition(
  enumType: GraphQLEnumType,
  usedBuiltInDirectives: UsedBuiltInDirectives
): GraphApiEnumDefinition {
  const enumValues = enumType.getValues().reduce((res, { description, value, astNode }) => {
    res[value] = {
      ...transformUsedDirectives(astNode, usedBuiltInDirectives),
      ...description ? { description } : {},
    }
    return res
  }, {} as Record<string, GraphEnumValue>)

  return {
    ...transformNamedType(enumType, usedBuiltInDirectives),
    ...enumType.extensions.synthetic ? { synthetic: true } : {},
    type: {
      kind: GRAPH_API_NODE_KIND_ENUM,
      ...Object.keys(enumValues).length ? { values: enumValues } : {}
    },
  }
}
