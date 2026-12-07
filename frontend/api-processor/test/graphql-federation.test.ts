import { describe, expect, test } from '@jest/globals'

import {
  cropRawGraphQlDocumentToRawSingleOperationGraphQlDocument,
  GRAPHQL_DOCUMENT_TYPE,
  GRAPHQL_FILE_FORMAT,
} from '../src'
import { parseGraphQLDocument } from '../src/apitypes/graphql/graphql.document'
import { parseGraphQLSource } from '../src/utils/graphql-transformer'
import { buildPackageFromContent, documentOf, errorNotificationsOf } from './helpers'

const FEDERATION_SCHEMA = `
  extend schema
    @link(url: "https://specs.apollo.dev/federation/v2.3", import: ["@shareable"])

  type Query {
    product: Product
  }

  type Product @shareable {
    id: ID!
    name: String @shareable
  }
`

describe('GraphQL federation SDL', () => {
  test('should publish a release with @link and @shareable without local directive definitions', async () => {
    const result = await buildPackageFromContent('graphql/federation-release', 'schema.graphql', FEDERATION_SCHEMA)

    expect(errorNotificationsOf(result.notifications)).toEqual([])
    expect([...result.operations.values()].map(({ operationId }) => operationId)).toEqual(['query-product'])
    expect(documentOf(result, 'schema.graphql').data).toMatchObject({
      directives: {
        link: { meta: { url: 'https://specs.apollo.dev/federation/v2.3', import: ['@shareable'] } },
      },
      components: { objects: { Product: { directives: { shareable: expect.anything() } } } },
    })
  })

  test('should parse a stored federation document', () => {
    const schema = parseGraphQLDocument(FEDERATION_SCHEMA, GRAPHQL_DOCUMENT_TYPE.SCHEMA, GRAPHQL_FILE_FORMAT.GRAPHQL)

    expect(Object.keys(schema.queries ?? {})).toEqual(['product'])
    expect(schema.components?.objects?.Product.directives?.shareable).toBeDefined()
    expect(schema.directives?.link.meta).toEqual({
      url: 'https://specs.apollo.dev/federation/v2.3',
      import: ['@shareable'],
    })
  })

  test('should crop a federation document to one operation', () => {
    const result = cropRawGraphQlDocumentToRawSingleOperationGraphQlDocument(FEDERATION_SCHEMA, 'queries', 'product')
    const schema = parseGraphQLSource(result)

    expect(Object.keys(schema.queries ?? {})).toEqual(['product'])
    expect(schema.components?.objects?.Product.directives?.shareable).toBeDefined()
    expect(schema.directives?.link.meta).toEqual({
      url: 'https://specs.apollo.dev/federation/v2.3',
      import: ['@shareable'],
    })
  })

  test.each([
    ['an unlinked unknown directive', 'type Query { product: String @depricated }', '@depricated'],
    ['an unlinked federation directive', 'type Query @shareable { product: String }', '@shareable'],
    ['a directive missing from the imports', `${FEDERATION_SCHEMA}\ntype Other @depricated { id: ID }`, '@depricated'],
    ['an import without a link URL', 'extend schema @link(import: ["@shareable"])\ntype Query @shareable { product: String }', '@shareable'],
    ['an import outside the schema', 'type Query @link(url: "https://specs.apollo.dev/federation/v2.3", import: ["@shareable"]) @shareable { product: String }', '@shareable'],
    ['the original name of an aliased import', 'extend schema @link(url: "https://specs.apollo.dev/federation/v2.3", import: [{ name: "@shareable", as: "@shared" }])\ntype Query @shareable { product: String }', '@shareable'],
    ['an invalid import alias', 'extend schema @link(url: "https://specs.apollo.dev/federation/v2.3", import: [{ name: "@shareable", as: { name: "@shared" } }])\ntype Query @shared { product: String }', '@shared'],
  ])('should reject %s', (_, source, directive) => {
    expect(() => parseGraphQLSource(source)).toThrow(`Unknown directive "${directive}".`)
  })

  test('should retain an aliased directive imported on a schema definition', () => {
    const schema = parseGraphQLSource(`
      schema @link(url: "https://specs.apollo.dev/federation/v2.3", import: [{ name: "@shareable", as: "@shared" }]) {
        query: Query
      }
      type Query { product: Product }
      type Product @shared { id: ID }
    `)

    expect(schema.components?.objects?.Product.directives?.shared).toBeDefined()
    expect(schema.directives?.link.meta?.import).toEqual([{ name: '@shareable', as: '@shared' }])
  })

  test.each([
    ['an unclosed type', 'type Query { product: String', 'Syntax Error'],
    ['duplicate fields', 'type Query { product: String product: String }', 'Field "Query.product" can only be defined once.'],
    ['an undefined type', 'type Query { product: Missing }', 'Unknown type "Missing".'],
    ['an invalid built-in directive location', 'type Query @deprecated { product: String }', 'Directive "@deprecated" may not be used on OBJECT.'],
    ['an invalid local directive location', 'directive @local on FIELD_DEFINITION\ntype Query @local { product: String }', 'Directive "@local" may not be used on OBJECT.'],
    ['duplicate arguments on an external directive', 'type Query @external(value: 1, value: 2) { product: String }', 'There can be only one argument named "value".'],
  ])('should reject %s even with external directives', (_, source, message) => {
    expect(() => parseGraphQLSource(`extend schema @link(url: "https://specs.apollo.dev/federation/v2.3", import: ["@external"])\n${source}`))
      .toThrow(message)
  })
})
