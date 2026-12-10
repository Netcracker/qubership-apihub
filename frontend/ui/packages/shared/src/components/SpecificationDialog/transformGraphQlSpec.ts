import { buildClientSchema, getIntrospectionQuery, graphqlSync, printSchema } from 'graphql'

import { buildGraphQLSchema } from '@netcracker/qubership-apihub-api-processor'

import type { Spec } from '../../entities/specs'
import type { FileExtension } from '../../utils/files'
import { findGraphQlSpecType, GRAPHQL_FILE_EXTENSION, JSON_FILE_EXTENSION } from '../../utils/files'
import { GRAPHQL_INTROSPECTION_SPEC_TYPE, GRAPHQL_SCHEMA_SPEC_TYPE } from '../../utils/specs'
import { INTROSPECTION_SPEC_VIEW_MODE, SCHEMA_SPEC_VIEW_MODE, type SpecViewMode } from '../SpecViewToggler'

type TransformedGraphQlSpec = {
  value: string
  extension: FileExtension
  error?: string
}

export function transformGraphQlSpec(value: string, extension: Spec['extension'], view: SpecViewMode): TransformedGraphQlSpec {
  try {
    const specType = findGraphQlSpecType(extension, value)
    if (view === SCHEMA_SPEC_VIEW_MODE && specType === GRAPHQL_INTROSPECTION_SPEC_TYPE) {
      const schema = buildClientSchema(JSON.parse(value).data)
      return { value: printSchema(schema), extension: GRAPHQL_FILE_EXTENSION }
    }
    if (view === INTROSPECTION_SPEC_VIEW_MODE && specType === GRAPHQL_SCHEMA_SPEC_TYPE) {
      const result = graphqlSync({ schema: buildGraphQLSchema(value), source: getIntrospectionQuery() })
      if (result.errors?.length) {
        throw new Error(result.errors.map(error => error.message).join('\n'))
      }
      return { value: JSON.stringify(result.data, null, 2), extension: JSON_FILE_EXTENSION }
    }
    return { value, extension }
  } catch (error) {
    return { value: value, extension: extension, error: `Cannot display GraphQL specification: ${String(error)}` }
  }
}
