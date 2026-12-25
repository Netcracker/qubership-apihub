import {
  aggregateDiffsWithRollup,
  annotation,
  apiDiff,
  breaking,
  CompareOptions,
  DiffAction,
  DIFFS_AGGREGATED_META_KEY,
  nonBreaking,
} from '../src'
import {
  TEST_DEFAULTS_FLAG,
  TEST_DIFF_FLAG,
  TEST_INLINE_REF_FLAG,
  TEST_ORIGINS_FLAG,
  TEST_SYNTHETIC_TITLE_FLAG,
} from './helper'
import { parseAsyncApiAndAssertValid } from './helper/asyncapi'
import { diffsMatcher } from './helper/matchers'

const PROD_COMPARE_OPTIONS: CompareOptions = {
  validate: true,
  liftCombiners: true,
  unify: true,
  allowNotValidSyntheticChanges: true,
  syntheticTitleFlag: TEST_SYNTHETIC_TITLE_FLAG,
  originsFlag: TEST_ORIGINS_FLAG,
  defaultsFlag: TEST_DEFAULTS_FLAG,
  inlineRefsFlag: TEST_INLINE_REF_FLAG,
  metaKey: TEST_DIFF_FLAG,
}

const createOasWithComponentSchema = (
  openapi: string,
  schemas: Record<string, unknown>,
  responseSchema: unknown = { $ref: '#/components/schemas/Value' },
) => ({
  openapi,
  info: { title: 'Test API', version: '1.0.0' },
  paths: {
    '/value': {
      get: {
        responses: {
          '200': {
            description: 'OK',
            content: {
              'application/json': {
                schema: responseSchema,
              },
            },
          },
        },
      },
    },
  },
  components: {
    schemas,
  },
})

const createCyclicFiveBranches = (refPath: string) => ({
  boolean: { type: 'boolean' },
  string: { type: 'string' },
  number: { type: 'number' },
  object: { type: 'object', additionalProperties: { $ref: refPath } },
  array: { type: 'array', items: { $ref: refPath } },
})

const createCyclicSixBranches = (refPath: string) => ({
  ...createCyclicFiveBranches(refPath),
  integer: { type: 'integer' },
})

const createAsyncApiWithComponentSchema = (schemas: Record<string, unknown>) => ({
  asyncapi: '3.0.0',
  info: { title: 'Test API', version: '1.0.0' },
  channels: {
    events: {
      address: 'events',
      messages: {
        event: {
          payload: { $ref: '#/components/schemas/Value' },
        },
      },
    },
  },
  operations: {
    receiveEvents: {
      action: 'receive',
      channel: { $ref: '#/channels/events' },
    },
  },
  components: {
    schemas,
  },
})

describe('Combiner matching', () => {
  describe('cyclic combiner branch reordering', () => {
    const branchOrders: Array<Array<keyof ReturnType<typeof createCyclicFiveBranches>>> = [
      ['boolean', 'string', 'number', 'array', 'object'],
      ['array', 'object', 'number', 'string', 'boolean'],
      ['string', 'number', 'boolean', 'array', 'object'],
    ]

    it.each(['3.0.3', '3.1.0'])('produces no diffs when cyclic anyOf branches are reordered in OpenAPI %s', (openapi) => {
      const refPath = '#/components/schemas/Value'
      const branches = createCyclicFiveBranches(refPath)
      const before = createOasWithComponentSchema(openapi, {
        Value: {
          anyOf: [branches.boolean, branches.string, branches.number, branches.object, branches.array],
        },
      })

      for (const order of branchOrders) {
        const after = createOasWithComponentSchema(openapi, {
          Value: {
            anyOf: order.map(key => branches[key]),
          },
        })
        const { diffs, merged } = apiDiff(before, after, PROD_COMPARE_OPTIONS)
        expect(diffs).toHaveLength(0)

        const mergedComponent = (merged as Record<string, any>).components.schemas.Value
        const objectBranch = mergedComponent.anyOf.find((item: Record<string, unknown>) => item.type === 'object')
        const nestedObjectBranch = objectBranch.additionalProperties.anyOf.find(
          (item: Record<string, unknown>) => item.type === 'object',
        )
        expect(nestedObjectBranch.additionalProperties).toBe(objectBranch.additionalProperties)
      }
    })

    it('produces no diffs when cyclic anyOf branches are reordered in AsyncAPI 3.0', async () => {
      const refPath = '#/components/schemas/Value'
      const branches = createCyclicFiveBranches(refPath)
      const before = createAsyncApiWithComponentSchema({
        Value: {
          anyOf: [branches.boolean, branches.string, branches.number, branches.object, branches.array],
        },
      })

      await parseAsyncApiAndAssertValid(before)

      for (const order of branchOrders) {
        const after = createAsyncApiWithComponentSchema({
          Value: {
            anyOf: order.map(key => branches[key]),
          },
        })
        await parseAsyncApiAndAssertValid(after)
        const { diffs } = apiDiff(before, after, PROD_COMPARE_OPTIONS)
        expect(diffs).toHaveLength(0)
      }
    })

    it('produces symmetrical diffs when cyclic oneOf branches are reordered and changed in either direction', () => {
      const before = createOasWithComponentSchema('3.0.3', {
        Value: {
          oneOf: [
            {
              type: 'object',
              properties: {
                next: { $ref: '#/components/schemas/Value' },
                code: { type: 'string' },
              },
            },
            {
              type: 'object',
              properties: {
                other: { $ref: '#/components/schemas/Other' },
              },
            },
            { type: 'string' },
          ],
        },
        Other: {
          type: 'object',
          properties: {
            value: { $ref: '#/components/schemas/Value' },
            count: { type: 'integer' },
          },
        },
      })
      const after = createOasWithComponentSchema('3.0.3', {
        Value: {
          oneOf: [
            { type: 'string' },
            {
              type: 'object',
              properties: {
                other: { $ref: '#/components/schemas/Other' },
              },
            },
            {
              type: 'object',
              properties: {
                next: { $ref: '#/components/schemas/Value' },
                code: { type: 'integer' },
              },
            },
          ],
        },
        Other: {
          type: 'object',
          properties: {
            value: { $ref: '#/components/schemas/Value' },
            count: { type: 'integer' },
          },
        },
      })

      const forward = apiDiff(before, after, PROD_COMPARE_OPTIONS)
      const reverse = apiDiff(after, before, PROD_COMPARE_OPTIONS)

      expect(forward.diffs).toHaveLength(2) // response and components type replace on code
      expect(forward.diffs).toEqual(diffsMatcher([
        expect.objectContaining({
          action: DiffAction.replace,
          type: breaking,
          scope: 'response',
          beforeValue: 'string',
          afterValue: 'integer',
        }),
        expect.objectContaining({
          action: DiffAction.replace,
          type: breaking,
          scope: 'components',
          beforeValue: 'string',
          afterValue: 'integer',
        }),
      ]))

      expect(reverse.diffs).toHaveLength(2) // symmetrical response and components type replace on code
      expect(reverse.diffs).toEqual(diffsMatcher([
        expect.objectContaining({
          action: DiffAction.replace,
          type: breaking,
          scope: 'response',
          beforeValue: 'integer',
          afterValue: 'string',
        }),
        expect.objectContaining({
          action: DiffAction.replace,
          type: breaking,
          scope: 'components',
          beforeValue: 'integer',
          afterValue: 'string',
        }),
      ]))
    })
  })

  describe('combiner branch caching and diff replay', () => {
    it('does not report false breaking diffs when non-cyclic anyOf referenced via $ref is reordered', () => {
      const before = createOasWithComponentSchema('3.0.3', {
        Value: {
          anyOf: [{ type: 'string' }, { type: 'number' }, { type: 'boolean' }],
        },
        Wrapper: {
          type: 'object',
          properties: {
            item: { $ref: '#/components/schemas/Value' },
          },
        },
      })
      const after = createOasWithComponentSchema('3.0.3', {
        Value: {
          anyOf: [{ type: 'boolean' }, { type: 'string' }, { type: 'number' }],
        },
        Wrapper: {
          type: 'object',
          properties: {
            item: { $ref: '#/components/schemas/Value' },
          },
        },
      })

      const { diffs } = apiDiff(before, after, PROD_COMPARE_OPTIONS)
      expect(diffs).toHaveLength(0)
    })

    it('reports only annotation diffs when reordered non-cyclic anyOf branches also gain descriptions', () => {
      const before = createOasWithComponentSchema('3.0.3', {
        Value: {
          anyOf: [{ type: 'string' }, { type: 'number' }, { type: 'boolean' }],
        },
        Wrapper: {
          type: 'object',
          properties: {
            item: { $ref: '#/components/schemas/Value' },
          },
        },
      }, { type: 'string' })
      const after = createOasWithComponentSchema('3.0.3', {
        Value: {
          anyOf: [
            { type: 'string' },
            { type: 'boolean', description: 'Flag value' },
            { type: 'number', description: 'Numeric value' },
          ],
        },
        Wrapper: {
          type: 'object',
          properties: {
            item: { $ref: '#/components/schemas/Value' },
          },
        },
      }, { type: 'string' })

      const { diffs } = apiDiff(before, after, PROD_COMPARE_OPTIONS)
      expect(diffs).toHaveLength(2) // 2 added descriptions in components
      expect(diffs).toEqual(diffsMatcher([
        expect.objectContaining({ action: DiffAction.add, type: annotation, scope: 'components', afterValue: 'Flag value' }),
        expect.objectContaining({ action: DiffAction.add, type: annotation, scope: 'components', afterValue: 'Numeric value' }),
      ]))
    })

    it('preserves annotation diffs and diff identity when swapped cyclic object branches gain descriptions', () => {
      const before = createOasWithComponentSchema('3.0.3', {
        Value: {
          anyOf: [
            {
              type: 'object',
              properties: {
                alpha: { type: 'string' },
                next: { $ref: '#/components/schemas/Value' },
              },
            },
            {
              type: 'object',
              properties: {
                beta: { type: 'number' },
                next: { $ref: '#/components/schemas/Value' },
              },
            },
          ],
        },
      })
      const after = createOasWithComponentSchema('3.0.3', {
        Value: {
          anyOf: [
            {
              type: 'object',
              properties: {
                beta: { type: 'number', description: 'Updated beta' },
                next: { $ref: '#/components/schemas/Value' },
              },
            },
            {
              type: 'object',
              properties: {
                alpha: { type: 'string', description: 'Updated alpha' },
                next: { $ref: '#/components/schemas/Value' },
              },
            },
          ],
        },
      })

      const { diffs, merged } = apiDiff(before, after, PROD_COMPARE_OPTIONS)
      expect(diffs).toHaveLength(4) // 2 descriptions x (response, components)
      expect(diffs).toEqual(diffsMatcher([
        expect.objectContaining({ action: DiffAction.add, type: annotation, scope: 'response', afterValue: 'Updated alpha' }),
        expect.objectContaining({ action: DiffAction.add, type: annotation, scope: 'response', afterValue: 'Updated beta' }),
        expect.objectContaining({ action: DiffAction.add, type: annotation, scope: 'components', afterValue: 'Updated alpha' }),
        expect.objectContaining({ action: DiffAction.add, type: annotation, scope: 'components', afterValue: 'Updated beta' }),
      ]))

      const componentValue = (merged as Record<string, any>).components.schemas.Value
      const componentBetaDiff = componentValue.anyOf[0].properties.beta[TEST_DIFF_FLAG].description
      const expectedComponentBetaDiff = diffs.find(
        d => d.scope === 'components' && d.action === DiffAction.add && d.afterValue === 'Updated beta',
      )
      expect(componentBetaDiff).toBe(expectedComponentBetaDiff)
    })
  })

  describe('unconstrained schema compared with cyclic anyOf', () => {
    it('reports no breaking diffs in response and removes integer in components for OpenAPI 3.0 across branch orders', () => {
      const refPath = '#/components/schemas/Value'
      const branches = createCyclicFiveBranches(refPath)
      const before = createOasWithComponentSchema('3.0.3', {
        Value: {},
      })

      const orders: Array<Array<keyof typeof branches>> = [
        ['boolean', 'string', 'number', 'object', 'array'],
        ['string', 'number', 'boolean', 'object', 'array'],
        ['array', 'object', 'number', 'string', 'boolean'],
      ]

      for (const order of orders) {
        const after = createOasWithComponentSchema('3.0.3', {
          Value: {
            anyOf: order.map(key => branches[key]),
          },
        })
        const { diffs } = apiDiff(before, after, PROD_COMPARE_OPTIONS)

        const responseDiffs = diffs.filter(d => d.scope === 'response')
        expect(responseDiffs.some(d => d.type === breaking)).toBe(false)
        expect(responseDiffs).toContainEqual(expect.objectContaining({
          action: DiffAction.remove,
          type: nonBreaking,
          beforeValue: expect.objectContaining({ type: 'integer' }),
        }))

        const componentDiffs = diffs.filter(d => d.scope === 'components')
        expect(componentDiffs).toContainEqual(expect.objectContaining({
          action: DiffAction.remove,
          type: breaking,
          beforeValue: expect.objectContaining({ type: 'integer' }),
        }))
        expect(componentDiffs.some(d => d.action === DiffAction.replace && d.beforeValue === 'integer')).toBe(false)
      }
    })

    it('matches object with object and removes null rather than pairing null with object in OpenAPI 3.1', () => {
      const refPath = '#/components/schemas/Value'
      const branches = createCyclicSixBranches(refPath)
      const before = createOasWithComponentSchema('3.1.0', {
        Value: {},
      })
      const after = createOasWithComponentSchema('3.1.0', {
        Value: {
          anyOf: [
            branches.boolean,
            branches.string,
            branches.number,
            branches.integer,
            branches.object,
            branches.array,
          ],
        },
      })

      const { diffs } = apiDiff(before, after, PROD_COMPARE_OPTIONS)

      expect(diffs.some(d => d.action === DiffAction.remove && (d.beforeValue as Record<string, unknown>)?.type === 'object')).toBe(false)
      expect(diffs.some(d => d.action === DiffAction.add && d.afterDeclarationPaths.some(p => p.includes('additionalProperties')))).toBe(false)
      expect(diffs).toContainEqual(expect.objectContaining({
        action: DiffAction.remove,
        type: nonBreaking,
        scope: 'response',
        beforeValue: expect.objectContaining({ type: 'null' }),
      }))
      expect(diffs).toContainEqual(expect.objectContaining({
        action: DiffAction.add,
        type: breaking,
        scope: 'response',
        afterDeclarationPaths: [['components', 'schemas', 'Value', 'anyOf', 5, 'items']],
      }))
      expect(diffs).toContainEqual(expect.objectContaining({
        action: DiffAction.remove,
        type: breaking,
        scope: 'components',
        beforeValue: expect.objectContaining({ type: 'null' }),
      }))
      expect(diffs).toContainEqual(expect.objectContaining({
        action: DiffAction.add,
        type: nonBreaking,
        scope: 'components',
        afterDeclarationPaths: [['components', 'schemas', 'Value', 'anyOf', 5, 'items']],
      }))
    })
  })

  describe('combiner type compatibility matching', () => {
    it('matches object with object and removes number instead of pairing number with object', () => {
      const before = {
        type: 'object',
        properties: {
          plan: {
            anyOf: [
              {
                type: 'object',
                properties: {
                  foo: { type: 'string' },
                  bar: { type: 'string' },
                  baz: { type: 'string' },
                },
                required: ['foo', 'bar'],
              },
              { type: 'array', items: { type: 'integer' } },
              { type: 'number' },
              { type: 'string' },
            ],
          },
        },
      }
      const after = {
        type: 'object',
        properties: {
          plan: {
            anyOf: [
              { type: 'string' },
              {
                type: 'object',
                properties: {
                  foo: { type: 'string' },
                  bar: { type: 'number' },
                  baz: { type: 'boolean' },
                },
                required: ['foo', 'bar'],
              },
              { type: 'array', description: 'List of IDs', items: { type: 'integer' } },
            ],
          },
        },
      }

      const { diffs } = apiDiff(before, after, PROD_COMPARE_OPTIONS)
      expect(diffs).toHaveLength(4) // bar type replace, baz type replace, array description add, number remove
      expect(diffs).toEqual(diffsMatcher([
        expect.objectContaining({ action: DiffAction.replace, type: breaking, beforeValue: 'string', afterValue: 'number' }),
        expect.objectContaining({ action: DiffAction.replace, type: breaking, beforeValue: 'string', afterValue: 'boolean' }),
        expect.objectContaining({ action: DiffAction.add, type: annotation, afterValue: 'List of IDs' }),
        expect.objectContaining({ action: DiffAction.remove, type: breaking, beforeValue: { type: 'number' } }),
      ]))
    })

    it('matches multiple reordered and modified branches of the same type by content', () => {
      const before = {
        anyOf: [
          { type: 'array', items: { type: 'string' } },
          { type: 'array', items: { type: 'integer' } },
        ],
      }
      const after = {
        anyOf: [
          { type: 'array', description: 'Integer list', items: { type: 'integer' } },
          { type: 'array', description: 'String list', items: { type: 'string' } },
        ],
      }

      const { diffs } = apiDiff(before, after, PROD_COMPARE_OPTIONS)
      expect(diffs).toHaveLength(2) // two added descriptions only
      expect(diffs).toEqual(diffsMatcher([
        expect.objectContaining({ action: DiffAction.add, type: annotation, afterValue: 'Integer list' }),
        expect.objectContaining({ action: DiffAction.add, type: annotation, afterValue: 'String list' }),
      ]))
    })

    it('prefers non-breaking integer to number widening over a breaking number to number match', () => {
      const before = {
        anyOf: [
          { type: 'integer', description: 'count', maximum: 100 },
          { type: 'number', description: 'price', maximum: 9999 },
        ],
      }
      const after = {
        anyOf: [
          { type: 'number', description: 'count', maximum: 100 },
        ],
      }

      const { diffs } = apiDiff(before, after, PROD_COMPARE_OPTIONS)
      expect(diffs).toHaveLength(2) // integer -> number replace and price removal
      expect(diffs).toEqual(diffsMatcher([
        expect.objectContaining({
          action: DiffAction.replace,
          type: nonBreaking,
          beforeValue: 'integer',
          afterValue: 'number',
        }),
        expect.objectContaining({
          action: DiffAction.remove,
          type: breaking,
          beforeValue: { type: 'number', description: 'price', maximum: 9999 },
        }),
      ]))
    })

    it('prefers matching branches with many annotation edits over structurally unrelated branches in response scope', () => {
      // Inline branches avoid Stage 1 $ref matching. Each same-branch pair has 5 annotation diffs
      // (structuralCount=0, totalCount=5), whereas each cross-branch pair has 2 structural property
      // add/remove diffs plus 2 annotation diffs (structuralCount=2, totalCount=4).
      const before = createOasWithComponentSchema('3.0.3', {}, {
        oneOf: [
          {
            type: 'object',
            title: 'Old First',
            description: 'old first',
            properties: {
              a1: { type: 'string', title: 'Old a1', description: 'old a1', example: 'x1' },
            },
          },
          {
            type: 'object',
            title: 'Old Second',
            description: 'old second',
            properties: {
              b1: { type: 'integer', title: 'Old b1', description: 'old b1', example: 1 },
            },
          },
        ],
      })
      const after = createOasWithComponentSchema('3.0.3', {}, {
        oneOf: [
          {
            type: 'object',
            title: 'New First',
            description: 'new first',
            properties: {
              a1: { type: 'string', title: 'New a1', description: 'new a1', example: 'y1' },
            },
          },
          {
            type: 'object',
            title: 'New Second',
            description: 'new second',
            properties: {
              b1: { type: 'integer', title: 'New b1', description: 'new b1', example: 2 },
            },
          },
        ],
      })

      const { diffs } = apiDiff(before, after, PROD_COMPARE_OPTIONS)
      const responseDiffs = diffs.filter(d => d.scope === 'response')
      expect(responseDiffs).toHaveLength(10) // 5 annotation updates per branch, zero property add/remove swaps
      expect(responseDiffs.every(d => d.type === annotation)).toBe(true)
    })
  })

  describe('handwritten six-type anyOf preservation in merged output', () => {
    it('preserves handwritten six-type anyOf in additionalProperties and items for OpenAPI 3.0', () => {
      const sixTypes = [
        { type: 'boolean' },
        { type: 'string' },
        { type: 'number' },
        { type: 'integer' },
        { type: 'object' },
        { type: 'array' },
      ]
      const before = createOasWithComponentSchema('3.0.3', {
        MapHolder: {
          type: 'object',
          additionalProperties: { anyOf: sixTypes },
        },
        ListHolder: {
          type: 'array',
          items: { anyOf: sixTypes },
        },
      }, { $ref: '#/components/schemas/MapHolder' })

      const { diffs, merged } = apiDiff(before, before, {
        validate: true,
        liftCombiners: true,
        unify: true,
        allowNotValidSyntheticChanges: true,
        metaKey: TEST_DIFF_FLAG,
      })

      expect(diffs).toHaveLength(0)
      const schemas = (merged as Record<string, any>).components.schemas
      expect(schemas.MapHolder.additionalProperties).toEqual({ anyOf: sixTypes })
      expect(schemas.ListHolder.items).toEqual({ anyOf: sixTypes })
    })
  })

  describe('Stage 4 scoring, cache replay, and cycle guard edge cases', () => {
    it('prefers compatible type over incompatible type with fewer diffs in Stage 4', () => {
      // Two object branches in `before` keep Stage 3 from committing `object`, so Stage 4 scores all pairs.
      const before = {
        anyOf: [
          {
            type: 'object',
            properties: {
              a: { type: 'string' },
              b: { type: 'string' },
              c: { type: 'string' },
            },
          },
          { type: 'number' },
          {
            type: 'object',
            properties: {
              x: { type: 'boolean' },
            },
          },
        ],
      }
      const after = {
        anyOf: [
          {
            type: 'object',
            properties: {
              a: { type: 'integer' },
              b: { type: 'boolean' },
              c: { type: 'number' },
            },
          },
          {
            type: 'object',
            properties: {
              x: { type: 'boolean' },
              y: { type: 'string' },
            },
          },
        ],
      }

      const { diffs } = apiDiff(before, after, PROD_COMPARE_OPTIONS)
      expect(diffs).toContainEqual(expect.objectContaining({
        action: DiffAction.remove,
        type: breaking,
        beforeValue: { type: 'number' },
      }))
      expect(diffs.some(d => d.action === DiffAction.replace && d.beforeValue === 'number')).toBe(false)
    })

    it('prefers fewer breaking diffs over fewer total structural diffs in Stage 4', () => {
      const before = createOasWithComponentSchema('3.0.3', {}, {
        oneOf: [
          {
            type: 'object',
            properties: {
              p1: { type: 'string', maxLength: 20 },
              p2: { type: 'string', maxLength: 20 },
              p3: { type: 'string', maxLength: 20 },
            },
          },
          {
            type: 'object',
            properties: {
              p1: { type: 'string', maxLength: 10 },
              p2: { type: 'string', maxLength: 10 },
              p3: { type: 'string', maxLength: 10, format: 'uuid' },
            },
          },
        ],
      })
      const after = createOasWithComponentSchema('3.0.3', {}, {
        oneOf: [
          {
            type: 'object',
            properties: {
              p1: { type: 'string', maxLength: 10 },
              p2: { type: 'string', maxLength: 10 },
              p3: { type: 'string', maxLength: 10 },
            },
          },
        ],
      })

      const { diffs } = apiDiff(before, after, PROD_COMPARE_OPTIONS)
      const responseDiffs = diffs.filter(d => d.scope === 'response')
      expect(responseDiffs.some(d => d.type === breaking)).toBe(false)
      expect(responseDiffs.filter(d => d.action === DiffAction.replace && d.beforeValue === 20 && d.afterValue === 10)).toHaveLength(3)
    })

    it('replays cached custom-comparator diffs inside nestedCompare so combiners keep merged diff metadata', () => {
      const makeDoc = (maxLength: number) => ({
        openapi: '3.0.3',
        info: { title: 'Test API', version: '1.0.0' },
        paths: {
          '/first': {
            get: {
              responses: {
                200: {
                  description: 'OK',
                  content: { 'application/json': { schema: { $ref: '#/components/schemas/Shared' } } },
                },
              },
            },
          },
          '/second': {
            get: {
              responses: {
                200: {
                  description: 'OK',
                  content: {
                    'application/json': {
                      schema: {
                        oneOf: [
                          { type: 'integer' },
                          { type: 'object', properties: { item: { $ref: '#/components/schemas/Shared' } } },
                        ],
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
            Shared: {
              oneOf: [
                { type: 'string', maxLength },
                { type: 'boolean' },
              ],
            },
          },
        },
      })

      const { merged } = apiDiff(makeDoc(5), makeDoc(15), PROD_COMPARE_OPTIONS)
      aggregateDiffsWithRollup(merged, TEST_DIFF_FLAG, DIFFS_AGGREGATED_META_KEY)
      const secondOp = (merged as Record<string, any>).paths['/second'].get
      expect(secondOp[DIFFS_AGGREGATED_META_KEY]?.size).toBeGreaterThan(0)
    })

    it('replays cached container subtree diffs inside nestedCompare so combiners keep merged diff metadata', () => {
      const makeDoc = (maxLength: number) => ({
        openapi: '3.0.3',
        info: { title: 'Test API', version: '1.0.0' },
        paths: {
          '/first': {
            get: {
              responses: {
                200: {
                  description: 'OK',
                  content: { 'application/json': { schema: { $ref: '#/components/schemas/Shared' } } },
                },
              },
            },
          },
          '/second': {
            get: {
              responses: {
                200: {
                  description: 'OK',
                  content: {
                    'application/json': {
                      schema: {
                        oneOf: [
                          { type: 'integer' },
                          { type: 'object', properties: { item: { $ref: '#/components/schemas/Shared' } } },
                        ],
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
            Shared: {
              type: 'object',
              properties: {
                code: { type: 'string', maxLength },
              },
            },
          },
        },
      })

      const { merged } = apiDiff(makeDoc(5), makeDoc(15), PROD_COMPARE_OPTIONS)
      aggregateDiffsWithRollup(merged, TEST_DIFF_FLAG, DIFFS_AGGREGATED_META_KEY)
      const secondOp = (merged as Record<string, any>).paths['/second'].get
      expect(secondOp[DIFFS_AGGREGATED_META_KEY]?.size).toBeGreaterThan(0)
    })

    it('preserves diff reachability for every operation through mutually cyclic combiners regardless of path order', () => {
      const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` })
      const schemaByPath: Record<string, string> = { node: 'Node', value: 'Value' }
      const makeDoc = (minimum: number, paths: string[]) => ({
        openapi: '3.0.3',
        info: { title: 'Test API', version: '1.0.0' },
        paths: Object.fromEntries(paths.map(path => [`/${path}`, {
          post: {
            operationId: path,
            responses: {
              200: {
                description: 'OK',
                content: { 'application/json': { schema: ref(schemaByPath[path]) } },
              },
            },
          },
        }])),
        components: {
          schemas: {
            Node: {
              oneOf: [
                { type: 'object', properties: { self: ref('Node') } },
                { type: 'array', items: ref('Value') },
                { type: 'string', maxLength: minimum },
              ],
            },
            Value: {
              oneOf: [
                { type: 'integer', minimum: 0 },
                { type: 'object', properties: { node: ref('Node') } },
              ],
            },
          },
        },
      })

      // Including a direct `self` branch before `Value` also exercises `skipCache: true`:
      // caching the first active-cycle stub without `reachedOpenCycle` would hide the open
      // cycle from `Value` on the second visit.
      for (const paths of [['value'], ['node', 'value'], ['value', 'node']]) {
        const { merged } = apiDiff(makeDoc(2, paths), makeDoc(12, paths), PROD_COMPARE_OPTIONS)
        aggregateDiffsWithRollup(merged, TEST_DIFF_FLAG, DIFFS_AGGREGATED_META_KEY)
        for (const path of paths) {
          const op = (merged as Record<string, any>).paths[`/${path}`].post
          expect(op[DIFFS_AGGREGATED_META_KEY]?.size).toBeGreaterThan(0)
        }
      }
    })

    it('shares custom scope interner with trial caches so active-cycle lookup keeps object identity', () => {
      const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` })
      const makeDoc = (maxLength: number) => ({
        openapi: '3.0.3',
        info: { title: 'Test API', version: '1.0.0' },
        paths: {
          '/x': {
            get: {
              responses: {
                200: {
                  description: 'OK',
                  content: { 'application/json': { schema: ref('Outer') } },
                },
              },
            },
          },
        },
        components: {
          schemas: {
            Outer: {
              type: 'object',
              properties: {
                marked: ref('Cyclic'),
              },
            },
            Cyclic: {
              oneOf: [
                {
                  type: 'object',
                  properties: {
                    kind: { type: 'string', maxLength },
                    inner: {
                      type: 'object',
                      properties: {
                        marked: ref('Cyclic'),
                      },
                    },
                  },
                },
                {
                  type: 'object',
                  properties: {
                    code: { type: 'integer' },
                    inner: {
                      type: 'object',
                      properties: {
                        marked: ref('Cyclic'),
                      },
                    },
                  },
                },
              ],
            },
          },
        },
      })

      let markedCalls = 0
      const { diffs } = apiDiff(makeDoc(5), makeDoc(15), {
        ...PROD_COMPARE_OPTIONS,
        customScopeElementProviders: [{
          name: 'tag',
          valueAt: ({ path }) => {
            const last = path[path.length - 1]
            if (last === 'marked') {
              markedCalls++
              return 'yes'
            }
            if (last === 'inner') {
              return 'no'
            }
            return undefined
          },
        }],
      })

      // 1 diff in response ({ tag: 'yes' }), 1 in components via Outer.marked ({ tag: 'yes' }), and 1 in components.Cyclic directly.
      expect(diffs.filter(d => d.action === DiffAction.replace && d.beforeValue === 5 && d.afterValue === 15)).toHaveLength(3)
      // Without shared interner, the trial constructs a distinct `{ tag: 'yes' }` object, misses
      // `activeCombinersByRootCache`, and re-enters `Cyclic` recursively, multiplying `marked` visits.
      expect(markedCalls).toBeLessThan(40)
    })

    it('avoids exponential blowup on deeply nested ambiguous combiners, mutually recursive schemas, and shared DAGs', () => {
      const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` })
      const wrapSchemas = (schemas: Record<string, unknown>) => ({
        openapi: '3.0.3',
        info: { title: 'Test API', version: '1.0.0' },
        paths: {
          '/x': {
            get: {
              responses: {
                200: {
                  description: 'OK',
                  content: { 'application/json': { schema: ref('S0') } },
                },
              },
            },
          },
        },
        components: { schemas },
      })

      // 1. Nested ambiguous combiners (depth 12 would require 4^12 trials without nested-trial cache reuse).
      const buildNested = (maxLength: number) => {
        const depth = 12
        const schemas: Record<string, unknown> = {}
        for (let i = 0; i < depth; i++) {
          schemas[`S${i}`] = {
            oneOf: [
              { type: 'object', properties: { kind: { type: 'string' }, next: ref(`S${i + 1}`) } },
              { type: 'object', properties: { code: { type: 'integer' }, next: ref(`S${i + 1}`) } },
            ],
          }
        }
        schemas[`S${depth}`] = { type: 'object', properties: { id: { type: 'string', maxLength } } }
        return wrapSchemas(schemas)
      }
      const nestedResult = apiDiff(buildNested(10), buildNested(20), PROD_COMPARE_OPTIONS)
      expect(nestedResult.diffs).toHaveLength(2)

      // 2. Shared DAG under a combiner option (depth 24 has 2^24 paths without pair memoization).
      const buildDiamond = (maxLength: number) => {
        const depth = 24
        const schemas: Record<string, unknown> = {
          S0: {
            type: 'object',
            properties: {
              v: {
                oneOf: [
                  { type: 'object', properties: { d: ref('D0') } },
                  { type: 'string', maxLength },
                ],
              },
            },
          },
        }
        for (let i = 0; i < depth; i++) {
          schemas[`D${i}`] = {
            type: 'object',
            properties: { x: ref(`D${i + 1}`), y: ref(`D${i + 1}`) },
          }
        }
        schemas[`D${depth}`] = { type: 'object', properties: { id: { type: 'string', maxLength: 10 } } }
        return wrapSchemas(schemas)
      }
      const diamondResult = apiDiff(buildDiamond(10), buildDiamond(20), PROD_COMPARE_OPTIONS)
      expect(diamondResult.diffs).toHaveLength(2)

      // 3. Mutually recursive combiners across 10 schemas.
      const buildMutual = (withMaxLength: boolean) => {
        const count = 10
        const schemas: Record<string, unknown> = {}
        for (let i = 0; i < count; i++) {
          schemas[`S${i}`] = {
            type: 'object',
            properties: {
              id: { type: 'string', ...(i === count - 1 && withMaxLength ? { maxLength: 5 } : {}) },
              link: {
                oneOf: [
                  { type: 'object', properties: { a: ref(`S${(i + 1) % count}`) } },
                  { type: 'object', properties: { b: ref(`S${(i + 2) % count}`) } },
                ],
              },
            },
          }
        }
        return wrapSchemas(schemas)
      }
      const mutualResult = apiDiff(buildMutual(false), buildMutual(true), PROD_COMPARE_OPTIONS)
      expect(mutualResult.diffs).toHaveLength(2)
    })
  })
})
