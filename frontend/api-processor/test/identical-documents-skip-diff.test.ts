import {
  ANNOTATION_CHANGE_TYPE,
  APIHUB_API_COMPATIBILITY_KIND_BWC,
  APIHUB_API_COMPATIBILITY_KIND_NO_BWC,
  ASYNCAPI_API_TYPE,
  BREAKING_CHANGE_TYPE,
  BUILD_TYPE,
  BuildResult,
  GRAPHQL_API_TYPE,
  OperationsApiType,
  REST_API_TYPE,
  VERSION_STATUS,
} from '../src'
import { compareDocuments as compareAsyncDocuments } from '../src/apitypes/async/async.changes'
import { compareDocuments as compareGraphqlDocuments } from '../src/apitypes/graphql/graphql.changes'
import { GRAPHQL_DOCUMENT_TYPE, GRAPHQL_FILE_FORMAT } from '../src/apitypes/graphql/graphql.consts'
import { compareDocuments as compareRestDocuments } from '../src/apitypes/rest/rest.changes'
import { CompareOperationsPairContext, ResolvedVersionDocument } from '../src/types'
import {
  AFTER_VERSION_ID,
  ANY_ASYNCAPI_CHANGE,
  ANY_ASYNCAPI_SPEC,
  ANY_GRAPHQL_CHANGE,
  ANY_REST_CHANGE,
  ANY_REST_SPEC,
  BEFORE_VERSION_ID,
  buildChangelogFromContent,
  changelogEditor,
  Editor,
  expectChangeCounts,
  LocalRegistry,
  NO_CHANGES,
  operationTypeOf,
} from './helpers'
import { apiDiff } from '@netcracker/qubership-apihub-api-diff'

jest.mock('@netcracker/qubership-apihub-api-diff', () => {
  const actual = jest.requireActual('@netcracker/qubership-apihub-api-diff')
  return {
    ...actual,
    apiDiff: jest.fn((...args: Parameters<typeof actual.apiDiff>) => actual.apiDiff(...args)),
  }
})

const apiDiffSpy = apiDiff as jest.MockedFunction<typeof apiDiff>

function expectEmptyComparison(result: BuildResult, apiType: OperationsApiType): void {
  expectChangeCounts(result, NO_CHANGES, apiType)
  expect(result.comparisons).toHaveLength(1)
  expect(result.comparisons[0].data).toBeUndefined()
  expect(result.comparisons[0].comparisonInternalDocuments).toEqual([])
  expect(operationTypeOf(result, apiType).tags).toEqual([])
}

async function publishPairWithDifferentApiKind(
  packageId: string,
  fileId: string,
  content: string,
): Promise<LocalRegistry> {
  const registry = new LocalRegistry(packageId)
  await registry.publishFromContent({ [fileId]: content }, {
    packageId,
    version: BEFORE_VERSION_ID,
    metadata: { versionLabels: [`apihub/x-api-kind: ${APIHUB_API_COMPATIBILITY_KIND_BWC}`] },
    files: [{ fileId, publish: true }],
  })
  await registry.publishFromContent({ [fileId]: content }, {
    packageId,
    version: AFTER_VERSION_ID,
    metadata: { versionLabels: [`apihub/x-api-kind: ${APIHUB_API_COMPATIBILITY_KIND_NO_BWC}`] },
    files: [{ fileId, publish: true }],
  })
  return registry
}

function createDirectCompareContext(
  apiType: OperationsApiType,
  text: string,
): CompareOperationsPairContext {
  return {
    apiType,
    notifications: [],
    rawDocumentResolver: async () => new File([text], 'doc', { type: 'text/plain' }),
    previousVersion: BEFORE_VERSION_ID,
    currentVersion: AFTER_VERSION_ID,
    previousPackageId: 'pkg',
    currentPackageId: 'pkg',
    previousGroup: '',
    currentGroup: '',
    previousGroupSlug: '',
    currentGroupSlug: '',
    normalizedSpecFragmentsHashCache: new WeakMap(),
  } as unknown as CompareOperationsPairContext
}

describe('Skip apiDiff for identical documents', () => {
  beforeEach(() => {
    apiDiffSpy.mockClear()
  })

  afterEach(() => {
    jest.restoreAllMocks()
  })

  describe('REST', () => {
    test('skips apiDiff for identical documents without groups', async () => {
      const result = await buildChangelogFromContent('identical-docs-skip-diff/rest-identical', {
        before: ANY_REST_SPEC,
        after: ANY_REST_SPEC,
      })

      expect(apiDiffSpy).not.toHaveBeenCalled()
      expectEmptyComparison(result, REST_API_TYPE)
    })

    test('returns the exact empty DocumentsCompareData shape from compareDocuments', async () => {
      const doc: ResolvedVersionDocument = {
        fileId: 'spec.json',
        slug: 'spec',
        type: 'openapi-3-0',
        format: 'json',
        title: 'spec',
        filename: 'spec.json',
      }
      const result = await compareRestDocuments(
        {},
        doc,
        doc,
        createDirectCompareContext(REST_API_TYPE, ANY_REST_SPEC),
      )

      expect(apiDiffSpy).not.toHaveBeenCalled()
      expect(result).toEqual({ operationChanges: [], tags: new Set() })
      expect(Object.keys(result).sort()).toEqual(['operationChanges', 'tags'])
    })

    test('skips apiDiff when prefix-group-filtered documents are identical across different groups', async () => {
      const packageId = 'identical-docs-skip-diff/rest-prefix-groups-identical'
      const spec = JSON.stringify({
        openapi: '3.0.0',
        info: { title: 'Prefix Groups', version: '1.0' },
        servers: [{ url: 'https://example.com' }],
        paths: {
          '/api/v1/pets': {
            get: {
              operationId: 'getPets',
              responses: { '200': { description: 'OK' } },
            },
          },
          '/api/v2/pets': {
            get: {
              operationId: 'getPets',
              responses: { '200': { description: 'OK' } },
            },
          },
        },
      }, undefined, 2)

      const registry = new LocalRegistry(packageId)
      await registry.publishFromContent({ 'spec.json': spec }, {
        packageId,
        version: BEFORE_VERSION_ID,
        files: [{ fileId: 'spec.json', publish: true }],
      })

      apiDiffSpy.mockClear()
      const editor = new Editor(packageId, {
        packageId,
        version: BEFORE_VERSION_ID,
        previousGroup: '/api/v1/',
        currentGroup: '/api/v2/',
        buildType: BUILD_TYPE.PREFIX_GROUPS_CHANGELOG,
        status: VERSION_STATUS.RELEASE,
      }, {}, registry)

      const result = await editor.run()

      expect(apiDiffSpy).not.toHaveBeenCalled()
      expectEmptyComparison(result, REST_API_TYPE)
    })

    test('skips apiDiff when changes occur only outside the compared prefix group', async () => {
      const packageId = 'identical-docs-skip-diff/rest-prefix-group-changes-outside'
      const makeSpec = (otherDescription: string): string => JSON.stringify({
        openapi: '3.0.0',
        info: { title: 'Prefix Groups', version: '1.0' },
        paths: {
          '/api/v1/pets': {
            get: {
              operationId: 'getPets',
              responses: { '200': { description: 'OK' } },
            },
          },
          '/api/v2/orders': {
            get: {
              operationId: 'getOrders',
              description: otherDescription,
              responses: { '200': { description: 'OK' } },
            },
          },
        },
      }, undefined, 2)

      const registry = new LocalRegistry(packageId)
      await registry.publishFromContent({ 'spec.json': makeSpec('before') }, {
        packageId,
        version: BEFORE_VERSION_ID,
        files: [{ fileId: 'spec.json', publish: true }],
      })
      await registry.publishFromContent({ 'spec.json': makeSpec('after') }, {
        packageId,
        version: AFTER_VERSION_ID,
        files: [{ fileId: 'spec.json', publish: true }],
      })

      apiDiffSpy.mockClear()
      const editor = new Editor(packageId, {
        packageId,
        version: AFTER_VERSION_ID,
        previousVersionPackageId: packageId,
        previousVersion: BEFORE_VERSION_ID,
        previousGroup: '/api/v1/',
        currentGroup: '/api/v1/',
        buildType: BUILD_TYPE.CHANGELOG,
        status: VERSION_STATUS.RELEASE,
      }, {}, registry)

      const result = await editor.run()

      expect(apiDiffSpy).not.toHaveBeenCalled()
      expectEmptyComparison(result, REST_API_TYPE)
    })

    test('calls apiDiff when one document differs across two compared prefix groups', async () => {
      const packageId = 'identical-docs-skip-diff/rest-prefix-groups-different'
      const spec = JSON.stringify({
        openapi: '3.0.0',
        info: { title: 'Prefix Groups', version: '1.0' },
        paths: {
          '/api/v1/pets': {
            get: {
              operationId: 'getPets',
              summary: 'List pets v1',
              responses: { '200': { description: 'OK' } },
            },
          },
          '/api/v2/pets': {
            get: {
              operationId: 'getPets',
              summary: 'List pets v2',
              responses: { '200': { description: 'OK' } },
            },
          },
        },
      }, undefined, 2)

      const registry = new LocalRegistry(packageId)
      await registry.publishFromContent({ 'spec.json': spec }, {
        packageId,
        version: BEFORE_VERSION_ID,
        files: [{ fileId: 'spec.json', publish: true }],
      })

      apiDiffSpy.mockClear()
      const editor = new Editor(packageId, {
        packageId,
        version: BEFORE_VERSION_ID,
        previousGroup: '/api/v1/',
        currentGroup: '/api/v2/',
        buildType: BUILD_TYPE.PREFIX_GROUPS_CHANGELOG,
        status: VERSION_STATUS.RELEASE,
      }, {}, registry)

      const result = await editor.run()

      expect(apiDiffSpy).toHaveBeenCalledTimes(1)
      expectChangeCounts(result, {
        changes: { [ANNOTATION_CHANGE_TYPE]: 1 },
        impacted: { [ANNOTATION_CHANGE_TYPE]: 1 },
      }, REST_API_TYPE)
    })

    test('skips apiDiff for identical text when document apiKind differs outside the text', async () => {
      const packageId = 'identical-docs-skip-diff/rest-different-apikind'
      const registry = await publishPairWithDifferentApiKind(packageId, 'spec.json', ANY_REST_SPEC)

      const prevDocs = await registry.versionDocumentsResolver(BEFORE_VERSION_ID, packageId, REST_API_TYPE)
      const currDocs = await registry.versionDocumentsResolver(AFTER_VERSION_ID, packageId, REST_API_TYPE)
      expect(prevDocs?.documents[0].apiKind).toBe(APIHUB_API_COMPATIBILITY_KIND_BWC)
      expect(currDocs?.documents[0].apiKind).toBe(APIHUB_API_COMPATIBILITY_KIND_NO_BWC)

      apiDiffSpy.mockClear()
      const result = await changelogEditor(packageId, registry).run()

      expect(apiDiffSpy).not.toHaveBeenCalled()
      expectEmptyComparison(result, REST_API_TYPE)
    })

    test('calls apiDiff on minimal content change', async () => {
      const result = await buildChangelogFromContent('identical-docs-skip-diff/rest-minimal-diff', ANY_REST_CHANGE)

      expect(apiDiffSpy).toHaveBeenCalledTimes(1)
      expectChangeCounts(result, {
        changes: { [ANNOTATION_CHANGE_TYPE]: 1 },
        impacted: { [ANNOTATION_CHANGE_TYPE]: 1 },
      }, REST_API_TYPE)
    })

    test('calls apiDiff when text differs only in JSON key order', async () => {
      const before = JSON.stringify({
        openapi: '3.0.0',
        info: { title: 'Test', version: '1.0' },
        paths: {
          '/test': {
            get: {
              summary: 'Same summary',
              description: 'Same description',
              responses: { '200': { description: 'OK' } },
            },
          },
        },
      }, undefined, 2)
      const after = JSON.stringify({
        openapi: '3.0.0',
        info: { title: 'Test', version: '1.0' },
        paths: {
          '/test': {
            get: {
              description: 'Same description',
              summary: 'Same summary',
              responses: { '200': { description: 'OK' } },
            },
          },
        },
      }, undefined, 2)

      const result = await buildChangelogFromContent('identical-docs-skip-diff/rest-key-order', { before, after })

      expect(apiDiffSpy).toHaveBeenCalledTimes(1)
      expectEmptyComparison(result, REST_API_TYPE)
    })
  })

  describe('AsyncAPI', () => {
    test('skips apiDiff for identical documents without groups', async () => {
      const result = await buildChangelogFromContent('identical-docs-skip-diff/async-identical', {
        before: ANY_ASYNCAPI_SPEC,
        after: ANY_ASYNCAPI_SPEC,
      })

      expect(apiDiffSpy).not.toHaveBeenCalled()
      expectEmptyComparison(result, ASYNCAPI_API_TYPE)
    })

    test('returns the exact empty DocumentsCompareData shape from compareDocuments', async () => {
      const doc: ResolvedVersionDocument = {
        fileId: 'spec.json',
        slug: 'spec',
        type: 'asyncapi-3-0',
        format: 'json',
        title: 'spec',
        filename: 'spec.json',
      }
      const result = await compareAsyncDocuments(
        {},
        doc,
        doc,
        createDirectCompareContext(ASYNCAPI_API_TYPE, JSON.stringify({ asyncapi: '3.0.0', info: { title: 'T', version: '1.0.0' } })),
      )

      expect(apiDiffSpy).not.toHaveBeenCalled()
      expect(result).toEqual({ operationChanges: [], tags: new Set() })
      expect(Object.keys(result).sort()).toEqual(['operationChanges', 'tags'])
    })

    test('skips apiDiff for identical documents with groups', async () => {
      const packageId = 'identical-docs-skip-diff/async-identical-with-groups'
      const spec = `asyncapi: 3.0.0
info:
  title: Grouped AsyncAPI
  version: 1.0.0
channels:
  userEvents:
    address: user/events
    messages:
      userCreated:
        $ref: '#/components/messages/userCreated'
operations:
  api-v1-receive-user:
    action: receive
    channel:
      $ref: '#/channels/userEvents'
    messages:
      - $ref: '#/channels/userEvents/messages/userCreated'
components:
  messages:
    userCreated:
      payload:
        type: object
        properties:
          userId:
            type: string
`
      const registry = new LocalRegistry(packageId)
      await registry.publishFromContent({ 'spec.yaml': spec }, {
        packageId,
        version: BEFORE_VERSION_ID,
        files: [{ fileId: 'spec.yaml', publish: true }],
      })
      await registry.publishFromContent({ 'spec.yaml': spec }, {
        packageId,
        version: AFTER_VERSION_ID,
        files: [{ fileId: 'spec.yaml', publish: true }],
      })

      apiDiffSpy.mockClear()
      const editor = new Editor(packageId, {
        packageId,
        version: AFTER_VERSION_ID,
        previousVersionPackageId: packageId,
        previousVersion: BEFORE_VERSION_ID,
        previousGroup: '/api-v1/',
        currentGroup: '/api-v1/',
        buildType: BUILD_TYPE.CHANGELOG,
        status: VERSION_STATUS.RELEASE,
      }, {}, registry)

      const result = await editor.run()

      expect(apiDiffSpy).not.toHaveBeenCalled()
      expectEmptyComparison(result, ASYNCAPI_API_TYPE)
    })

    test('skips apiDiff for identical text when document apiKind differs outside the text', async () => {
      const packageId = 'identical-docs-skip-diff/async-different-apikind'
      const registry = await publishPairWithDifferentApiKind(packageId, 'spec.yaml', ANY_ASYNCAPI_SPEC)

      const prevDocs = await registry.versionDocumentsResolver(BEFORE_VERSION_ID, packageId, ASYNCAPI_API_TYPE)
      const currDocs = await registry.versionDocumentsResolver(AFTER_VERSION_ID, packageId, ASYNCAPI_API_TYPE)
      expect(prevDocs?.documents[0].apiKind).toBe(APIHUB_API_COMPATIBILITY_KIND_BWC)
      expect(currDocs?.documents[0].apiKind).toBe(APIHUB_API_COMPATIBILITY_KIND_NO_BWC)

      apiDiffSpy.mockClear()
      const result = await changelogEditor(packageId, registry).run()

      expect(apiDiffSpy).not.toHaveBeenCalled()
      expectEmptyComparison(result, ASYNCAPI_API_TYPE)
    })

    test('calls apiDiff on minimal content change', async () => {
      const result = await buildChangelogFromContent('identical-docs-skip-diff/async-minimal-diff', ANY_ASYNCAPI_CHANGE)

      expect(apiDiffSpy).toHaveBeenCalledTimes(1)
      expectChangeCounts(result, {
        changes: { [BREAKING_CHANGE_TYPE]: 1 },
        impacted: { [BREAKING_CHANGE_TYPE]: 1 },
      }, ASYNCAPI_API_TYPE)
    })
  })

  describe('GraphQL', () => {
    test('skips apiDiff for identical documents without groups', async () => {
      const result = await buildChangelogFromContent(
        'identical-docs-skip-diff/graphql-identical',
        {
          before: ANY_GRAPHQL_CHANGE.before,
          after: ANY_GRAPHQL_CHANGE.before,
        },
        { extension: 'gql' },
      )

      expect(apiDiffSpy).not.toHaveBeenCalled()
      expectEmptyComparison(result, GRAPHQL_API_TYPE)
    })

    test('returns the exact empty DocumentsCompareData shape from compareDocuments', async () => {
      const doc: ResolvedVersionDocument = {
        fileId: 'schema.graphql',
        slug: 'schema',
        type: GRAPHQL_DOCUMENT_TYPE.SCHEMA,
        format: GRAPHQL_FILE_FORMAT.GRAPHQL,
        title: 'schema',
        filename: 'schema.graphql',
      }
      const result = await compareGraphqlDocuments(
        {},
        doc,
        doc,
        createDirectCompareContext(GRAPHQL_API_TYPE, ANY_GRAPHQL_CHANGE.before),
      )

      expect(apiDiffSpy).not.toHaveBeenCalled()
      expect(result).toEqual({ operationChanges: [], tags: new Set() })
      expect(Object.keys(result).sort()).toEqual(['operationChanges', 'tags'])
    })

    test('skips apiDiff for identical documents with groups', async () => {
      const packageId = 'identical-docs-skip-diff/graphql-identical-with-groups'
      const registry = new LocalRegistry(packageId)
      await registry.publishFromContent({ 'spec.gql': ANY_GRAPHQL_CHANGE.before }, {
        packageId,
        version: BEFORE_VERSION_ID,
        files: [{ fileId: 'spec.gql', publish: true }],
      })
      await registry.publishFromContent({ 'spec.gql': ANY_GRAPHQL_CHANGE.before }, {
        packageId,
        version: AFTER_VERSION_ID,
        files: [{ fileId: 'spec.gql', publish: true }],
      })

      apiDiffSpy.mockClear()
      const editor = new Editor(packageId, {
        packageId,
        version: AFTER_VERSION_ID,
        previousVersionPackageId: packageId,
        previousVersion: BEFORE_VERSION_ID,
        previousGroup: '/query/',
        currentGroup: '/query/',
        buildType: BUILD_TYPE.CHANGELOG,
        status: VERSION_STATUS.RELEASE,
      }, {}, registry)

      const result = await editor.run()

      expect(apiDiffSpy).not.toHaveBeenCalled()
      expectEmptyComparison(result, GRAPHQL_API_TYPE)
    })

    test('skips apiDiff for identical text when document apiKind differs outside the text', async () => {
      const packageId = 'identical-docs-skip-diff/graphql-different-apikind'
      const registry = await publishPairWithDifferentApiKind(packageId, 'spec.gql', ANY_GRAPHQL_CHANGE.before)

      const prevDocs = await registry.versionDocumentsResolver(BEFORE_VERSION_ID, packageId, GRAPHQL_API_TYPE)
      const currDocs = await registry.versionDocumentsResolver(AFTER_VERSION_ID, packageId, GRAPHQL_API_TYPE)
      expect(prevDocs?.documents[0].apiKind).toBe(APIHUB_API_COMPATIBILITY_KIND_BWC)
      expect(currDocs?.documents[0].apiKind).toBe(APIHUB_API_COMPATIBILITY_KIND_NO_BWC)

      apiDiffSpy.mockClear()
      const result = await changelogEditor(packageId, registry).run()

      expect(apiDiffSpy).not.toHaveBeenCalled()
      expectEmptyComparison(result, GRAPHQL_API_TYPE)
    })

    test('calls apiDiff when text is identical but GraphQL document format differs', async () => {
      const prevDoc: ResolvedVersionDocument = {
        fileId: 'schema.graphql',
        slug: 'schema',
        type: GRAPHQL_DOCUMENT_TYPE.SCHEMA,
        format: GRAPHQL_FILE_FORMAT.GRAPHQL,
        title: 'schema',
        filename: 'schema.graphql',
      }
      const currDoc: ResolvedVersionDocument = {
        ...prevDoc,
        fileId: 'schema.gql',
        format: GRAPHQL_FILE_FORMAT.GQL,
        filename: 'schema.gql',
      }

      const result = await compareGraphqlDocuments(
        {},
        prevDoc,
        currDoc,
        createDirectCompareContext(GRAPHQL_API_TYPE, ANY_GRAPHQL_CHANGE.before),
      )

      expect(apiDiffSpy).toHaveBeenCalledTimes(1)
      expect(result).toEqual({ operationChanges: [], tags: new Set() })
      expect(Object.keys(result).sort()).toEqual(['operationChanges', 'tags'])
    })

    test('calls apiDiff on minimal content change', async () => {
      const result = await buildChangelogFromContent(
        'identical-docs-skip-diff/graphql-minimal-diff',
        ANY_GRAPHQL_CHANGE,
        { extension: 'gql' },
      )

      expect(apiDiffSpy).toHaveBeenCalledTimes(1)
      expectChangeCounts(result, {
        changes: { [BREAKING_CHANGE_TYPE]: 1 },
        impacted: { [BREAKING_CHANGE_TYPE]: 1 },
      }, GRAPHQL_API_TYPE)
    })
  })
})
