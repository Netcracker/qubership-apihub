import {
  annotation,
  apiDiff,
  breaking,
  CompareOptions,
  DiffAction,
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
      const before = createOasWithComponentSchema('3.0.3', {
        First: {
          type: 'object',
          properties: {
            a1: { type: 'string', description: 'old a1' },
            a2: { type: 'string', description: 'old a2' },
            a3: { type: 'string', description: 'old a3' },
            a4: { type: 'string', description: 'old a4' },
            a5: { type: 'string', description: 'old a5' },
          },
        },
        Second: {
          type: 'object',
          properties: {
            b1: { type: 'integer', description: 'old b1' },
            b2: { type: 'integer', description: 'old b2' },
            b3: { type: 'integer', description: 'old b3' },
            b4: { type: 'integer', description: 'old b4' },
            b5: { type: 'integer', description: 'old b5' },
          },
        },
      }, {
        oneOf: [
          { oneOf: [{ $ref: '#/components/schemas/First' }] },
          { oneOf: [{ $ref: '#/components/schemas/Second' }] },
        ],
      })
      const after = createOasWithComponentSchema('3.0.3', {
        First: {
          type: 'object',
          properties: {
            a1: { type: 'string', description: 'new a1' },
            a2: { type: 'string', description: 'new a2' },
            a3: { type: 'string', description: 'new a3' },
            a4: { type: 'string', description: 'new a4' },
            a5: { type: 'string', description: 'new a5' },
          },
        },
        Second: {
          type: 'object',
          properties: {
            b1: { type: 'integer', description: 'new b1' },
            b2: { type: 'integer', description: 'new b2' },
            b3: { type: 'integer', description: 'new b3' },
            b4: { type: 'integer', description: 'new b4' },
            b5: { type: 'integer', description: 'new b5' },
          },
        },
      }, {
        oneOf: [
          { oneOf: [{ $ref: '#/components/schemas/First' }] },
          { oneOf: [{ $ref: '#/components/schemas/Second' }] },
        ],
      })

      const { diffs } = apiDiff(before, after, PROD_COMPARE_OPTIONS)
      const responseDiffs = diffs.filter(d => d.scope === 'response')
      expect(responseDiffs).toHaveLength(10) // 10 description updates, zero property add/remove swaps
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
})
