import { GraphQLSchema } from "graphql"
import { GRAPH_API_VERSION } from "../../constants"
import { GraphApiSchema } from "../../types"
import { transformBaseType } from "./atomics.transformer"
import { UsedBuiltInDirectives } from "./declarations"
import { transformDirectiveTypes2Definitions } from "./definitions.transformer"
import { transformDefinitions, transformOperations } from "./root-level.transformer"

export function buildFromSchema(schema: GraphQLSchema): GraphApiSchema {
  const usedBuiltInDirectives: UsedBuiltInDirectives = new Set()

  const qType = schema.getQueryType()
  const mType = schema.getMutationType()
  const sType = schema.getSubscriptionType()

  const schemaDefinition = transformBaseType(schema, usedBuiltInDirectives)
  const operationsDefinitions = {
    ...qType ? { queries: transformOperations(qType.getFields(), usedBuiltInDirectives) } : {},
    ...mType ? { mutations: transformOperations(mType.getFields(), usedBuiltInDirectives) } : {},
    ...sType ? { subscriptions: transformOperations(sType.getFields(), usedBuiltInDirectives) } : {},
  }

  // skip Query, Mutation and Subscription in components
  const skippedTypes = [qType, mType, sType].reduce((r: string[], i) => i ? [...r, i.name] : r, [])
  const typeDefinitions = transformDefinitions(schema.getTypeMap(), skippedTypes, usedBuiltInDirectives)
  const directiveDefinitions = transformDirectiveTypes2Definitions(schema.getDirectives(), usedBuiltInDirectives)

  const hasComponents = Object.keys(typeDefinitions).length > 0 || Object.keys(directiveDefinitions).length > 0

  return {
    graphapi: GRAPH_API_VERSION,
    ...schemaDefinition,
    ...operationsDefinitions,
    // Preserve original root type names for proper schema definition printing
    ...qType ? { queryTypeName: qType.name } : {},
    ...mType ? { mutationTypeName: mType.name } : {},
    ...sType ? { subscriptionTypeName: sType.name } : {},
    ...hasComponents ? { components: { ...typeDefinitions, ...directiveDefinitions } } : {},
  }
}
