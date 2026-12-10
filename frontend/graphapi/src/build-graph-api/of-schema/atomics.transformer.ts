import { GraphQLEnumValue, GraphQLField, GraphQLInputField, GraphQLNamedType, GraphQLSchema } from "graphql"
import { GraphApiDefinition, GraphApiNamedDefinition } from "../../types"
import { UsedBuiltInDirectives } from "./declarations"
import { transformUsedDirectives } from "./definition-parts.transformer"

export function transformBaseType(
  baseType:
    GraphQLSchema
    | GraphQLNamedType
    | GraphQLEnumValue
    | GraphQLField<any, any>
    | GraphQLInputField,
  usedBuiltInDirectives?: UsedBuiltInDirectives
): GraphApiDefinition {
  return {
    ...baseType.description ? { description: baseType.description } : {},
    ...transformUsedDirectives({
      directives: [
        ...baseType.astNode?.directives ?? [],
        ...'extensionASTNodes' in baseType ? baseType.extensionASTNodes.flatMap(node => node.directives ?? []) : [],
      ],
    }, usedBuiltInDirectives),
  }
}

export function transformNamedType(
  baseType:
    GraphQLNamedType
    | GraphQLEnumValue
    | GraphQLField<any, any>
    | GraphQLInputField,
  usedBuiltInDirectives?: UsedBuiltInDirectives
): GraphApiNamedDefinition {
  return {
    title: baseType.name,
    ...transformBaseType(baseType, usedBuiltInDirectives)
  }
}
