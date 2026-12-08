import { describe, expect, test } from '@jest/globals'
import { calculateDeprecatedItems, normalize } from '@netcracker/qubership-apihub-api-unifier'
import { type GraphApiSchema, isGraphApiDirective, isGraphApiDirectives, printGraphApi } from '@netcracker/qubership-apihub-graphapi'

import {
  cropRawGraphQlDocumentToRawSingleOperationGraphQlDocument,
  GRAPHQL_DOCUMENT_TYPE,
  GRAPHQL_FILE_FORMAT,
} from '../src'
import { parseGraphQLDocument } from '../src/apitypes/graphql/graphql.document'
import { normalizeGraphQL, parseGraphQLSource } from '../src/utils/graphql-transformer'
import { ORIGINS_SYMBOL } from '../src/consts'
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
    ['an unlinked unknown directive', 'type Query { product: String @unknown }', '@unknown'],
    ['an unlinked federation directive', 'type Query @shareable { product: String }', '@shareable'],
    ['a directive missing from the imports', `${FEDERATION_SCHEMA}\ntype Other @unknown { id: ID }`, '@unknown'],
    ['an import without a link URL', 'extend schema @link(import: ["@shareable"])\ntype Query @shareable { product: String }', '@shareable'],
    ['an import outside the schema', 'type Query @link(url: "https://specs.apollo.dev/federation/v2.3", import: ["@shareable"]) @shareable { product: String }', '@shareable'],
    ['the original name of an aliased import', 'extend schema @link(url: "https://specs.apollo.dev/federation/v2.3", import: [{ name: "@shareable", as: "@shared" }])\ntype Query @shareable { product: String }', '@shareable'],
    ['an invalid import alias', 'extend schema @link(url: "https://specs.apollo.dev/federation/v2.3", import: [{ name: "@shareable", as: { name: "@shared" } }])\ntype Query @shared { product: String }', '@shared'],
    ['the default namespace after aliasing', 'extend schema @link(url: "https://specs.apollo.dev/federation/v2.9", as: "fed")\ntype Query @federation__shareable { product: String }', '@federation__shareable'],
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
    ['an unimported namespaced type', 'type Query { product: federation__Missing }', 'Unknown type "federation__Missing".'],
    ['an invalid built-in directive location', 'type Query @deprecated { product: String }', 'Directive "@deprecated" may not be used on OBJECT.'],
    ['an invalid local directive location', 'directive @local on FIELD_DEFINITION\ntype Query @local { product: String }', 'Directive "@local" may not be used on OBJECT.'],
    ['@link used outside schema definitions', 'type Query @link(url: "https://specs.apollo.dev/federation/v2.3") { product: String }', 'Directive "@link" may not be used on OBJECT.'],
    ['duplicate arguments on an external directive', 'type Query @external(value: 1, value: 2) { product: String }', 'There can be only one argument named "value".'],
  ])('should reject %s even with external directives', (_, source, message) => {
    expect(() => parseGraphQLSource(`extend schema @link(url: "https://specs.apollo.dev/federation/v2.3", import: ["@external"])\n${source}`))
      .toThrow(message)
  })

  test('should resolve linked definitions for deprecated fields and viewer directive metadata', async () => {
    const source = `
      extend schema @link(url: "https://specs.apollo.dev/federation/v2.9", import: ["@shareable", "@key"])
      type Query { product: Product }
      type Product @key(fields: "id") {
        id: ID!
        name: String @shareable @deprecated(reason: "Use title")
      }
    `
    const result = await buildPackageFromContent('graphql/federation-deprecated-field', 'schema.graphql', source)
    expect(errorNotificationsOf(result.notifications)).toEqual([])
    const schema = normalize(documentOf(result, 'schema.graphql').data, { originsFlag: ORIGINS_SYMBOL }) as GraphApiSchema
    const product = schema.components?.objects?.Product
    const field = product?.type.methods?.name
    expect(isGraphApiDirectives(field?.directives)).toBe(true)
    expect(field?.directives?.deprecated.meta?.reason).toBe('Use title')
    expect(isGraphApiDirective(product?.directives?.key)).toBe(true)
    expect(product?.directives?.key.meta?.fields).toBe('id')
    expect(schema.components?.directives?.key.args?.fields).toBeDefined()
    expect(calculateDeprecatedItems(schema, ORIGINS_SYMBOL)).toEqual([
      expect.objectContaining({ deprecatedReason: 'Use title' }),
    ])
    const printed = printGraphApi(parseGraphQLSource(source))
    expect(printed).not.toContain('directive @shareable')
    expect(printed).not.toContain('directive @key')
    expect(printed).not.toContain('directive @link')
    expect(() => parseGraphQLSource(printed)).not.toThrow()
  })

  test('should retain multiple links through printing, normalization, and operation cropping', () => {
    const source = `
      extend schema
        @link(url: "https://specs.apollo.dev/federation/v2.9", import: ["@shareable"])
        @link(url: "https://example.com/custom/v1.0", import: ["@custom"])
      type Query { product: Product other: String }
      type Product @custom { name: String @shareable }
    `
    const schema = parseGraphQLSource(source)
    expect(Object.values(schema.directives ?? {}).map(directive => directive.meta?.url)).toEqual([
      'https://specs.apollo.dev/federation/v2.9', 'https://example.com/custom/v1.0',
    ])
    const normalized = normalizeGraphQL(schema)
    expect(isGraphApiDirectives(normalized.directives)).toBe(true)
    for (const printed of [
      printGraphApi(schema),
      cropRawGraphQlDocumentToRawSingleOperationGraphQlDocument(source, 'queries', 'product'),
    ]) {
      const roundTripped = parseGraphQLSource(printed)
      expect(Object.values(roundTripped.directives ?? {}).map(directive => directive.meta?.url))
        .toEqual(Object.values(schema.directives ?? {}).map(directive => directive.meta?.url))
    }
  })

  test.each([
    ['', 'federation', '"FieldSet"', 'FieldSet'],
    [', as: "fed"', 'fed', '{ name: "FieldSet", as: "MyFieldSet" }', 'MyFieldSet'],
  ])('should accept namespace directives and imported types with link options %s', (alias, namespace, importedType, typeName) => {
    const source = `
      extend schema @link(url: "https://specs.apollo.dev/federation/v2.9"${alias}, import: [${importedType}])
      type Query { product(fields: ${typeName}): Product }
      type Product @${namespace}__key(fields: "id") { id: ID! name: String @${namespace}__shareable }
    `
    const schema = parseGraphQLSource(source)
    expect(schema.components?.objects?.Product.directives?.[`${namespace}__key`]).toBeDefined()
    expect(() => parseGraphQLSource(printGraphApi(schema))).not.toThrow()
    expect(() => parseGraphQLSource(cropRawGraphQlDocumentToRawSingleOperationGraphQlDocument(source, 'queries', 'product'))).not.toThrow()
    expect(printGraphApi(schema)).not.toContain(`scalar ${typeName}`)
    expect(() => parseGraphQLSource(`extend schema @link(url: "https://specs.apollo.dev/federation/v2.9"${alias})
      type Query { product: String @${namespace}__shareable }`)).not.toThrow()
  })
})
