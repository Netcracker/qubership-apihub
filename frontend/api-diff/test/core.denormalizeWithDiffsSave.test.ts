import { annotation, apiDiff, breaking } from '../src'
import { TEST_DEFAULTS_FLAG, TEST_ORIGINS_FLAG, TEST_SYNTHETIC_TITLE_FLAG } from './helper'
import { diffsMatcher } from './helper/matchers'

const COMPARE_OPTIONS = {
  validate: true,
  liftCombiners: true,
  unify: true,
  allowNotValidSyntheticChanges: true,
  syntheticTitleFlag: TEST_SYNTHETIC_TITLE_FLAG,
}

type OpenApiVersion = '3.0.0' | '3.1.0'
type SchemaType = 'string' | 'integer'

const createCyclicSiblingDocument = (changedType: SchemaType) => ({
  openapi: '3.0.3',
  info: {
    title: 'Test API',
    version: '1.0.0',
  },
  paths: {
    '/x': {
      get: {
        responses: {
          200: {
            description: 'OK',
            content: {
              'application/json': {
                schema: {
                  $ref: '#/components/schemas/A',
                },
              },
            },
          },
        },
      },
    },
  },
  components: {
    schemas: {
      A: {
        type: 'object',
        properties: {
          b: {
            $ref: '#/components/schemas/B',
          },
          x: {
            type: changedType,
          },
        },
      },
      B: {
        type: 'object',
        properties: {
          a: {
            $ref: '#/components/schemas/A',
          },
          y: {
            type: 'string',
          },
        },
      },
    },
  },
})

const createCyclicDocument = (version: OpenApiVersion, valueType: SchemaType) => ({
  openapi: version,
  info: {
    title: 'Test API',
    version: '1.0.0',
  },
  paths: {},
  components: {
    schemas: {
      Node: {
        type: 'object',
        properties: {
          value: {
            type: valueType,
          },
          next: {
            $ref: '#/components/schemas/Node',
          },
        },
      },
    },
  },
})

describe('denormalization with diffs', () => {
  it('denormalizes a clean sibling next to a changed schema in a cycle', () => {
    const before = createCyclicSiblingDocument('string')
    const after = createCyclicSiblingDocument('integer')

    const { merged, diffs } = apiDiff(before, after, { ...COMPARE_OPTIONS, beforeSource: before, afterSource: after })

    expect(diffs).toHaveLength(2) // the response and components views of the changed property type
    const changedType = {
      action: 'replace',
      beforeValue: 'string',
      afterValue: 'integer',
      beforeDeclarationPaths: [[
        'components',
        'schemas',
        'A',
        'properties',
        'x',
        'type',
      ]],
      afterDeclarationPaths: [[
        'components',
        'schemas',
        'A',
        'properties',
        'x',
        'type',
      ]],
    }
    expect(diffs).toEqual(diffsMatcher([
      expect.objectContaining({
        ...changedType,
        type: breaking,
        scope: 'components',
      }),
      expect.objectContaining({
        ...changedType,
        type: breaking,
        scope: 'response',
      }),
    ]))
    const mergedDocument = merged as ReturnType<typeof createCyclicSiblingDocument>
    const { A, B } = mergedDocument.components.schemas
    expect(B.properties.a).not.toHaveProperty('xml')
    expect(A.properties.x.type).toBe('integer')
  })

  it('handles a cyclic schema with a diff inside its SCC across two denormalization passes', () => {
    const before = createCyclicDocument('3.0.0', 'string')
    const after = createCyclicDocument('3.1.0', 'integer')

    const { merged, diffs } = apiDiff(before, after, { ...COMPARE_OPTIONS, beforeSource: before, afterSource: after })

    expect(diffs).toHaveLength(2) // the OpenAPI version and the value type
    expect(diffs).toEqual(diffsMatcher([
      expect.objectContaining({
        action: 'replace',
        type: annotation,
        beforeValue: '3.0.0',
        afterValue: '3.1.0',
        beforeDeclarationPaths: [['openapi']],
        afterDeclarationPaths: [['openapi']],
      }),
      expect.objectContaining({
        action: 'replace',
        type: breaking,
        beforeValue: 'string',
        afterValue: 'integer',
        beforeDeclarationPaths: [[
          'components',
          'schemas',
          'Node',
          'properties',
          'value',
          'type',
        ]],
        afterDeclarationPaths: [[
          'components',
          'schemas',
          'Node',
          'properties',
          'value',
          'type',
        ]],
      }),
    ]))
    const mergedDocument = merged as ReturnType<typeof createCyclicDocument>
    const mergedNode = mergedDocument.components.schemas.Node
    expect(mergedNode.properties.next).toBeDefined()
    expect(mergedNode.properties.value.type).toBe('integer')
  })

  it('denormalizes clean sibling branches across varying nesting depths next to a changed branch', () => {
    const createNestedSchema = (depth: number, leafType: SchemaType): Record<string, unknown> => {
      let node: Record<string, unknown> = { type: leafType }
      for (let i = depth - 1; i >= 0; i--) {
        node = {
          type: 'object',
          properties: {
            [`level${i}`]: node,
          },
        }
      }
      return node
    }

    const createDocument = (changedType: SchemaType) => ({
      openapi: '3.0.3',
      info: {
        title: 'Test API',
        version: '1.0.0',
      },
      paths: {},
      components: {
        schemas: {
          DeepClean: createNestedSchema(12, 'string'),
          ChangedBranch: createNestedSchema(4, changedType),
          ShallowClean: {
            type: 'object',
            properties: {
              flag: { type: 'boolean' },
            },
          },
        },
      },
    })

    const before = createDocument('string')
    const after = createDocument('integer')

    const { merged, diffs } = apiDiff(before, after, { ...COMPARE_OPTIONS, beforeSource: before, afterSource: after })

    expect(diffs).toHaveLength(1) // the leaf type change in ChangedBranch
    expect(diffs).toEqual(diffsMatcher([
      expect.objectContaining({
        action: 'replace',
        type: breaking,
        beforeValue: 'string',
        afterValue: 'integer',
        beforeDeclarationPaths: [[
          'components',
          'schemas',
          'ChangedBranch',
          'properties',
          'level0',
          'properties',
          'level1',
          'properties',
          'level2',
          'properties',
          'level3',
          'type',
        ]],
        afterDeclarationPaths: [[
          'components',
          'schemas',
          'ChangedBranch',
          'properties',
          'level0',
          'properties',
          'level1',
          'properties',
          'level2',
          'properties',
          'level3',
          'type',
        ]],
      }),
    ]))

    const mergedSchemas = (merged as { components: { schemas: Record<string, Record<string, unknown>> } }).components.schemas
    expect(mergedSchemas.DeepClean).not.toHaveProperty('nullable')
    expect(mergedSchemas.ShallowClean).not.toHaveProperty('nullable')
    expect((mergedSchemas.ShallowClean.properties as Record<string, Record<string, unknown>>).flag).not.toHaveProperty('nullable')
  })

  it('preserves normalized diff values alongside denormalized values across add, remove, replace, and mixed versions', () => {
    const BEFORE_NORM = Symbol('before-normalized')
    const AFTER_NORM = Symbol('after-normalized')
    const before = {
      openapi: '3.0.3',
      info: { title: 'Test API', version: '1.0.0' },
      paths: {},
      components: {
        schemas: {
          Removed: { type: 'string' },
          Replaced: { type: 'object', properties: { field: { type: 'string' } } },
        },
      },
    }
    const after = {
      openapi: '3.1.0',
      info: { title: 'Test API', version: '1.0.0' },
      paths: {},
      components: {
        schemas: {
          Added: { type: 'integer' },
          Replaced: { type: 'object', properties: { field: { type: 'integer' } } },
        },
      },
    }

    const { diffs } = apiDiff(before, after, {
      ...COMPARE_OPTIONS,
      originsFlag: TEST_ORIGINS_FLAG,
      defaultsFlag: TEST_DEFAULTS_FLAG,
      beforeValueNormalizedProperty: BEFORE_NORM,
      afterValueNormalizedProperty: AFTER_NORM,
      beforeSource: before,
      afterSource: after,
    })

    const addDiff = diffs.find(d => d.action === 'add')
    const removeDiff = diffs.find(d => d.action === 'remove')
    expect(addDiff).toBeDefined()
    expect(removeDiff).toBeDefined()

    if (addDiff && addDiff.action === 'add') {
      expect(addDiff.afterValue).not.toHaveProperty([TEST_ORIGINS_FLAG])
      expect(addDiff.afterValue).not.toHaveProperty('readOnly')
      expect(addDiff[AFTER_NORM]).toHaveProperty([TEST_ORIGINS_FLAG])
      expect(addDiff[AFTER_NORM]).toHaveProperty('readOnly', false)
    }
    if (removeDiff && removeDiff.action === 'remove') {
      expect(removeDiff.beforeValue).not.toHaveProperty([TEST_ORIGINS_FLAG])
      expect(removeDiff.beforeValue).not.toHaveProperty('nullable')
      expect(removeDiff[BEFORE_NORM]).toHaveProperty([TEST_ORIGINS_FLAG])
      expect(removeDiff[BEFORE_NORM]).toHaveProperty('nullable', false)
    }
  })

  it('does not emit phantom diffs or trailing nulls when validateInPlace rejects trailing array elements', () => {
    const before = {
      openapi: '3.0.3',
      info: { title: 'Test API', version: '1.0.0' },
      servers: [],
      tags: [{ name: 'ok' }],
      paths: {
        '/items': {
          get: {
            tags: ['ok'],
            security: [],
            responses: { '200': { description: 'OK' } },
          },
        },
      },
    }
    // Intentionally invalid trailing array items to verify validateInPlace trims sparse holes before diffing
    const after = {
      openapi: '3.0.3',
      info: { title: 'Test API', version: '1.0.0' },
      servers: [1],
      tags: [{ name: 'ok' }, 'invalid'],
      paths: {
        '/items': {
          get: {
            tags: ['ok', 123],
            security: [1],
            responses: { '200': { description: 'OK' } },
          },
        },
      },
    }

    const { merged, diffs } = apiDiff(before, after, {
      ...COMPARE_OPTIONS,
      originsFlag: TEST_ORIGINS_FLAG,
      defaultsFlag: TEST_DEFAULTS_FLAG,
    })

    const mergedDoc = merged as {
      servers: unknown[]
      tags: unknown[]
      paths: { '/items': { get: { tags: unknown[]; security: unknown[] } } }
    }

    expect(diffs).toHaveLength(0) // trailing rejected elements leave identical validated arrays
    expect(mergedDoc.servers).toEqual([])
    expect(mergedDoc.tags).toEqual([{ name: 'ok' }])
    expect(mergedDoc.paths['/items'].get.tags).toEqual(['ok'])
    expect(mergedDoc.paths['/items'].get.security).toEqual([])
  })
})
