import { GraphQLDeprecatedDirective } from 'graphql'
import {
  buildChangelogPackage,
  buildGqlChangelogPackage,
  changelogEditor,
  documentOf,
  expectChangeCounts,
  loadFileAsStringFromRegistry,
  LocalRegistry,
  operationChangesMatcher,
  VERSIONS_PATH,
} from './helpers'
import {
  BREAKING_CHANGE_TYPE,
  BUILD_TYPE,
  GRAPHQL_API_TYPE,
  GRAPHQL_DOCUMENT_TYPE,
  GRAPHQL_FILE_FORMAT,
  NON_BREAKING_CHANGE_TYPE,
  VERSION_STATUS,
} from '../src'
import { parseGraphQLDocument } from '../src/apitypes/graphql/graphql.document'
import { registryFs, registryPath } from './helpers/registry/fs'

describe('Graphql changes test', () => {
  describe('Added/removed/changed operations handling', () => {
    test('Add operation', async () => {
      const result = await buildGqlChangelogPackage('graphql-changes/add-operation')
      expectChangeCounts(result, {
        changes: { [NON_BREAKING_CHANGE_TYPE]: 1 },
        impacted: { [NON_BREAKING_CHANGE_TYPE]: 1 },
      }, GRAPHQL_API_TYPE)
    })

    test('Remove operation', async () => {
      const result = await buildGqlChangelogPackage('graphql-changes/remove-operation')
      expectChangeCounts(result, {
        changes: { [BREAKING_CHANGE_TYPE]: 1 },
        impacted: { [BREAKING_CHANGE_TYPE]: 1 },
      }, GRAPHQL_API_TYPE)
    })

    test('Change operation content', async () => {
      const result = await buildGqlChangelogPackage('graphql-changes/change-inside-operation')
      expectChangeCounts(result, {
        changes: { [BREAKING_CHANGE_TYPE]: 1 },
        impacted: { [BREAKING_CHANGE_TYPE]: 1 },
      }, GRAPHQL_API_TYPE)
    })
  })

  // Both versions are published by the current builder, so their documents describe the artifact and are
  // read back as SDL. The introspection and graphapi read paths are covered in `graphql-transformer.test.ts`.
  test('should parse the previous document published from introspection to build a diff', async () => {
    const result = await buildChangelogPackage(
      'graphql-changes/introspection',
      [{ fileId: 'before.json' }],
      [{ fileId: 'after.json' }],
    )

    expect(result.notifications).toEqual([])
    // after.json adds Query.author to before.json
    expectChangeCounts(result, {
      changes: { [NON_BREAKING_CHANGE_TYPE]: 1 },
      impacted: { [NON_BREAKING_CHANGE_TYPE]: 1 },
    }, GRAPHQL_API_TYPE)
  })

  test.each([
    ['an introspection response', 'graphql-changes/introspection', 'before.json'],
    ['a GraphAPI document', 'graphql-changes/graphapi', 'source.json'],
    ['SDL', 'graphql-changes/add-operation', 'before.gql'],
  ])('should describe a document published from %s as the SDL it is stored as', async (_, project, fileId) => {
    const registry = new LocalRegistry(project)

    const result = await registry.publish(project, {
      packageId: 'graphql-artifact-metadata',
      version: 'v1',
      files: [{ fileId: fileId, publish: true }],
    })

    const [document] = Array.from(result.documents.values())
    expect(document).toEqual(expect.objectContaining({
      type: GRAPHQL_DOCUMENT_TYPE.SCHEMA,
      format: GRAPHQL_FILE_FORMAT.GRAPHQL,
      filename: `${document.slug}.${GRAPHQL_FILE_FORMAT.GRAPHQL}`,
    }))
  })

  test('Operation changes fields are correct', async () => {
    const result = await buildGqlChangelogPackage('graphql-changes/operation-changes-fields')

    expect(result).toEqual(operationChangesMatcher([
      expect.objectContaining({
        previousOperationId: 'query-fruits',
        operationId: 'query-fruits',
        previousMetadata: {
          'title': 'Fruits',
          'tags': ['queries'],
          'method': 'fruits',
          'type': 'query',
        },
        metadata: {
          'title': 'Fruits',
          'tags': ['queries'],
          'method': 'fruits',
          'type': 'query',
        },
        // rest of the fields are covered by dedicated tests
      }),
    ]))
  })

  test('should report no changes when republishing an explicit built-in directive', async () => {
    const packageId = 'graphql-changes/explicit-deprecated'
    const registry = new LocalRegistry(packageId)
    const fileId = 'schema.graphql'
    const schema = `
      "Marks a legacy field."
      directive @deprecated("Suggest a replacement." reason: String = "No longer supported")
        on ${GraphQLDeprecatedDirective.locations.join(' | ')}
      type Query { legacy: String @deprecated }
    `
    const config = {
      packageId,
      buildType: BUILD_TYPE.BUILD,
      status: VERSION_STATUS.RELEASE,
      files: [{ fileId, publish: true }],
    }
    const v1 = await registry.publishFromContent({ [fileId]: schema }, { ...config, version: 'v1' })

    // Simulate raw SDL from a release built before explicit declarations were dropped.
    await registryFs.writeFile(
      registryPath(VERSIONS_PATH, `${packageId}/v1/documents`, documentOf(v1, fileId).filename),
      schema,
    )

    const v2 = await registry.publishFromContent({ [fileId]: schema }, {
      ...config,
      version: 'v2',
      previousVersion: 'v1',
      previousVersionPackageId: packageId,
    })

    expect(v2.notifications).toEqual([])
    expectChangeCounts(v2, { changes: {}, impacted: {} }, GRAPHQL_API_TYPE)
  })

  describe('Overridden built-in directive across multiple documents', () => {
    const OVERRIDDEN_DEPRECATED_SCHEMA = `
directive @deprecated(reason: String = "No longer supported")
  on OBJECT | INPUT_OBJECT | FIELD_DEFINITION | INPUT_FIELD_DEFINITION | ARGUMENT_DEFINITION | UNION | ENUM_VALUE

type Query {
  legacy(input: LegacyInput): LegacyUnion @deprecated(reason: "Use replacement.")
}

type LegacyObject @deprecated(reason: "Use CurrentObject.") { id: String }
input LegacyInput @deprecated(reason: "Use CurrentInput.") { id: String }
union LegacyUnion @deprecated(reason: "Use CurrentUnion.") = LegacyObject
`
    const PLAIN_SCHEMA = 'type Query { greeting: String }'

    test.each([
      ['overridden before plain', ['deprecated.graphql', 'plain.graphql']],
      ['plain before overridden', ['plain.graphql', 'deprecated.graphql']],
    ])('should publish v2 with changelog and standalone changelog when %s', async (orderLabel, fileIds) => {
      const packageId = `graphql-changes/overridden-deprecated-${orderLabel.replace(/\s+/g, '-')}`
      const registry = new LocalRegistry(packageId)
      const contents: Record<string, string> = {
        'deprecated.graphql': OVERRIDDEN_DEPRECATED_SCHEMA,
        'plain.graphql': PLAIN_SCHEMA,
      }

      await registry.publishFromContent(
        { 'deprecated.graphql': OVERRIDDEN_DEPRECATED_SCHEMA },
        {
          packageId,
          version: 'v1',
          buildType: BUILD_TYPE.BUILD,
          status: VERSION_STATUS.RELEASE,
          files: [{ fileId: 'deprecated.graphql', publish: true }],
        },
      )

      const v2Result = await registry.publishFromContent(
        contents,
        {
          packageId,
          version: 'v2',
          previousVersion: 'v1',
          previousVersionPackageId: packageId,
          buildType: BUILD_TYPE.BUILD,
          status: VERSION_STATUS.RELEASE,
          files: fileIds.map(fileId => ({ fileId, publish: true })),
        },
      )

      expect(v2Result.notifications).toEqual([])
      expectChangeCounts(v2Result, {
        changes: { [NON_BREAKING_CHANGE_TYPE]: 1 },
        impacted: { [NON_BREAKING_CHANGE_TYPE]: 1 },
      }, GRAPHQL_API_TYPE)

      const document = documentOf(v2Result, 'deprecated.graphql')
      const publishedRaw = await loadFileAsStringFromRegistry(
        VERSIONS_PATH,
        `${packageId}/v2/documents`,
        document.filename,
      )
      expect(publishedRaw).toContain('directive @deprecated')

      const reparsed = parseGraphQLDocument(publishedRaw!, GRAPHQL_DOCUMENT_TYPE.SCHEMA, GRAPHQL_FILE_FORMAT.GRAPHQL)
      expect(reparsed.components?.objects?.LegacyObject.directives?.deprecated.meta).toEqual({ reason: 'Use CurrentObject.' })
      expect(reparsed.components?.inputObjects?.LegacyInput.directives?.deprecated.meta).toEqual({ reason: 'Use CurrentInput.' })
      expect(reparsed.components?.unions?.LegacyUnion.directives?.deprecated.meta).toEqual({ reason: 'Use CurrentUnion.' })

      const changelogResult = await changelogEditor(packageId, registry).run()
      expect(changelogResult.notifications).toEqual([])
      expectChangeCounts(changelogResult, {
        changes: { [NON_BREAKING_CHANGE_TYPE]: 1 },
        impacted: { [NON_BREAKING_CHANGE_TYPE]: 1 },
      }, GRAPHQL_API_TYPE)
    })
  })
})
