import { apiDiff, DIFF_META_KEY } from '../src'

import { OpenapiBuilder, TEST_DEFAULTS_FLAG, TEST_ORIGINS_FLAG } from './helper'
import { OpenAPIV3 } from 'openapi-types'
import { COMPARE_MODE_OPERATION } from '../src/types'
import 'jest-extended'
import { JSON_SCHEMA_PROPERTY_READ_ONLY } from '@netcracker/qubership-apihub-api-unifier'
import ResponsesObject = OpenAPIV3.ResponsesObject
import Document = OpenAPIV3.Document

const TEST_BEFORE_NORMALIZED_VALUE = Symbol('test-before-normalized-value')
const TEST_AFTER_NORMALIZED_VALUE = Symbol('test-after-normalized-value')

describe('Openapi3 compare options', () => {
  let openapiBuilder: OpenapiBuilder

  beforeEach(() => {
    openapiBuilder = new OpenapiBuilder()
  })

  it('Should not have diffs in info', () => {
    const responses: ResponsesObject = {
      '200': {
        description: 'test',
        content: {
          'application/json': {
            schema: {
              type: 'object',
              description: 'Request Pet description',
              title: 'Request Pet',
            },
          },
        },
      },
    }

    const before = openapiBuilder
      .addInfo('1.1.1', 'Operation 1')
      .addPath({ path: '/petstore/get', responses: responses })
      .getSpec()

    openapiBuilder.reset()

    const after = openapiBuilder
      .addInfo('2.2.2', 'Operation 2')
      .addPath({ path: '/petstore/get', responses: {} })
      .getSpec()

    const { merged } = apiDiff(before, after, { mode: COMPARE_MODE_OPERATION, metaKey: undefined })
    expect(DIFF_META_KEY in (merged as Document).info).toBeFalsy()
  })

  it('normalized diff result callback', () => {
    const before = {
      oneOf: [
        {
          title: 'value-1',
        },
      ],
      enum: [{ value: 'a' }, { value: 'b' }],
    }
    const after = {
      oneOf: [
        {
          title: 'value-0',
        },
        {
          title: 'value-1',
        },
      ],
      enum: [{ value: 'b' }],
    }
    const { diffs } = apiDiff(before, after, {
      mode: COMPARE_MODE_OPERATION,
      originsFlag: TEST_ORIGINS_FLAG,
      defaultsFlag: TEST_DEFAULTS_FLAG,
      unify: true,
      beforeValueNormalizedProperty: TEST_BEFORE_NORMALIZED_VALUE,
      afterValueNormalizedProperty: TEST_AFTER_NORMALIZED_VALUE,
    })
    expect(diffs).toIncludeSameMembers([
      expect.objectContaining({
        action: 'add',
        afterValue: expect.not.toContainKeys<Record<PropertyKey, unknown>>([TEST_ORIGINS_FLAG]),
        [TEST_AFTER_NORMALIZED_VALUE]: expect.toContainKeys<Record<PropertyKey, unknown>>([TEST_ORIGINS_FLAG, JSON_SCHEMA_PROPERTY_READ_ONLY/*defaults*/]),
      }),
      expect.objectContaining({
        action: 'remove',
        beforeValue: expect.not.toContainKeys<Record<PropertyKey, unknown>>([TEST_ORIGINS_FLAG]),
        [TEST_BEFORE_NORMALIZED_VALUE]: expect.toContainKeys<Record<PropertyKey, unknown>>([TEST_ORIGINS_FLAG]),
      }),
    ])
  })

  it('ability to turn off denormalization', () => {
    const before = {
      openapi: '3.0.0',
      components: {
        schemas: {
          Simple: {
            description: '42'
          }
        }
      }
    }
    const after = {
      openapi: '3.0.0',
      components: {
        schemas: {
          Simple: {
            minLength: 24
          }
        }
      }
    }
    const { diffs, merged } = apiDiff(before, after, {
      mode: COMPARE_MODE_OPERATION,
      originsFlag: TEST_ORIGINS_FLAG,
      unify: true,
      normalizedResult: true
    })
    expect(diffs).toHaveProperty([1, 'beforeValue', 'nullable'], false)/*i hope index not change*/
    expect(merged).toHaveProperty(['components', 'schemas', 'Simple', 'anyOf'])
  })

  it('computes lazy declaration paths for multi-origin allOf properties and renames while skipping equal primitives', () => {
    const before = {
      openapi: '3.0.3',
      info: { title: 'Test API', version: '1.0.0' },
      paths: {
        '/users/{userId}': {
          get: {
            parameters: [
              { name: 'userId', in: 'path', required: true, schema: { type: 'string' } },
            ],
            responses: {
              '200': {
                description: 'OK',
                content: {
                  'application/json': {
                    schema: {
                      allOf: [
                        { type: 'object', properties: { id: { type: 'string', description: 'same' } } },
                        { type: 'object', properties: { id: { type: 'string', minLength: 1 } } },
                      ],
                    },
                  },
                },
              },
            },
          },
        },
      },
    }
    const after = {
      openapi: '3.0.3',
      info: { title: 'Test API', version: '1.0.0' },
      paths: {
        '/users/{accountId}': {
          get: {
            parameters: [
              { name: 'accountId', in: 'path', required: true, schema: { type: 'string' } },
            ],
            responses: {
              '200': {
                description: 'OK',
                content: {
                  'application/json': {
                    schema: {
                      allOf: [
                        { type: 'object', properties: { id: { type: 'integer', description: 'same' } } },
                        { type: 'object', properties: { id: { type: 'integer', minLength: 1 } } },
                      ],
                    },
                  },
                },
              },
            },
          },
        },
      },
    }

    const { diffs } = apiDiff(before, after, {
      validate: true,
      liftCombiners: true,
      unify: true,
      allowNotValidSyntheticChanges: true,
      beforeSource: before,
      afterSource: after,
    })

    const typeDiff = diffs.find(d => d.action === 'replace' && d.beforeValue === 'string' && d.afterValue === 'integer')
    expect(typeDiff).toBeDefined()
    expect(typeDiff?.action === 'replace' && typeDiff.beforeDeclarationPaths).toHaveLength(2)
    expect(typeDiff?.action === 'replace' && typeDiff.afterDeclarationPaths).toHaveLength(2)

    const renameDiff = diffs.find(d => d.action === 'rename')
    expect(renameDiff).toBeDefined()
    expect(renameDiff?.action === 'rename' && renameDiff.beforeKey).toBe('/users/{userId}')
    expect(renameDiff?.action === 'rename' && renameDiff.afterKey).toBe('/users/{accountId}')
  })

  it('does not mutate caller documents when resolveRef is false and originsAlreadyDefined is true', () => {
    const createSpec = () => ({
      openapi: '3.0.3',
      info: { title: 'Test API', version: '1.0.0' },
      paths: {
        '/items/{id}': {
          summary: 'Path summary',
          servers: [{ url: 'https://example.com' }],
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          get: {
            parameters: [{ name: 'q', in: 'query', schema: { type: 'string' } }],
            responses: { '200': { description: 'OK' } },
          },
        },
      },
    })

    const before = createSpec()
    const after = createSpec()
    const beforeSnapshot = structuredClone(before)
    const afterSnapshot = structuredClone(after)

    apiDiff(before, after, {
      resolveRef: false,
      originsAlreadyDefined: true,
      unify: true,
      metaKey: DIFF_META_KEY,
    })

    expect(before).toEqual(beforeSnapshot)
    expect(after).toEqual(afterSnapshot)
  })

  it('keeps cached OpenAPI rules isolated across openApiPathItemPerOperationDiffs settings', () => {
    const before = {
      openapi: '3.0.3',
      info: { title: 'Test API', version: '1.0.0' },
      paths: {
        '/items': {
          get: { responses: { '200': { description: 'OK' } } },
          post: { responses: { '201': { description: 'Created' } } },
        },
      },
    }
    const after = {
      openapi: '3.0.3',
      info: { title: 'Test API', version: '1.0.0' },
      paths: {},
    }

    const pathLevelFirst = apiDiff(before, after, { openApiPathItemPerOperationDiffs: false })
    expect(pathLevelFirst.diffs).toHaveLength(1) // whole path item removed
    expect(pathLevelFirst.diffs).toEqual([
      expect.objectContaining({
        action: 'remove',
        beforeDeclarationPaths: [['paths', '/items']],
      }),
    ])

    const perOperation = apiDiff(before, after, { openApiPathItemPerOperationDiffs: true })
    expect(perOperation.diffs).toHaveLength(2) // per-method synthetic diffs for get and post
    expect(perOperation.diffs).toIncludeSameMembers([
      expect.objectContaining({
        action: 'remove',
        beforeDeclarationPaths: [['paths', '/items', 'get']],
      }),
      expect.objectContaining({
        action: 'remove',
        beforeDeclarationPaths: [['paths', '/items', 'post']],
      }),
    ])

    const pathLevelSecond = apiDiff(before, after, { openApiPathItemPerOperationDiffs: false })
    expect(pathLevelSecond.diffs).toHaveLength(1) // cached false entry remains isolated
    expect(pathLevelSecond.diffs).toEqual([
      expect.objectContaining({
        action: 'remove',
        beforeDeclarationPaths: [['paths', '/items']],
      }),
    ])
  })

  it.each([
    ['object schema', { type: 'object' }, 5, { type: 'array' }],
    ['string schema', { type: 'string' }, 5, { type: 'array', items: {} }],
    ['false schema', false, 7, { type: 'array', items: {} }],
  ])(
    'produces JSON-serializable diffs when removing %s additionalProperties with allowNotValidSyntheticChanges false',
    (_label, beforeAdditionalProperties, expectedDiffCount, expectedArrayAfterValue) => {
      const before = {
        openapi: '3.0.3',
        info: { title: 'Test API', version: '1.0.0' },
        paths: {
          '/items': {
            get: {
              responses: {
                '200': {
                  description: 'OK',
                  content: {
                    'application/json': {
                      schema: {
                        type: 'object',
                        additionalProperties: beforeAdditionalProperties,
                      },
                    },
                  },
                },
              },
            },
          },
        },
      }
      const after = {
        openapi: '3.0.3',
        info: { title: 'Test API', version: '1.0.0' },
        paths: {
          '/items': {
            get: {
              responses: {
                '200': {
                  description: 'OK',
                  content: {
                    'application/json': {
                      schema: {
                        type: 'object',
                      },
                    },
                  },
                },
              },
            },
          },
        },
      }

      const { diffs } = apiDiff(before, after, {
        validate: true,
        unify: true,
        liftCombiners: true,
      })

      expect(() => JSON.stringify(diffs)).not.toThrow()
      expect(diffs).toHaveLength(expectedDiffCount)
      expect(diffs).toContainEqual(
        expect.objectContaining({
          action: 'add',
          afterValue: expectedArrayAfterValue,
        }),
      )
    },
  )

  it.each([
    ['object schema', { type: 'object' }],
    ['string schema', { type: 'string' }],
    ['false schema', false],
  ])(
    'produces JSON-serializable AsyncAPI diffs without leaking externalDocs when removing %s additionalProperties',
    (_label, beforeAdditionalProperties) => {
      const makeAsyncApi = (additionalProperties?: unknown) => ({
        asyncapi: '3.0.0',
        info: { title: 'Test AsyncAPI', version: '1.0.0' },
        channels: {
          items: {
            address: 'items',
            messages: {
              item: {
                payload: {
                  type: 'object',
                  ...(additionalProperties !== undefined ? { additionalProperties } : {}),
                },
              },
            },
          },
        },
      })

      const { diffs } = apiDiff(makeAsyncApi(beforeAdditionalProperties), makeAsyncApi(), {
        validate: true,
        unify: true,
        liftCombiners: true,
      })

      expect(() => JSON.stringify(diffs)).not.toThrow()
      if (typeof beforeAdditionalProperties === 'boolean' || (beforeAdditionalProperties as { type?: string }).type !== 'object') {
        expect(diffs).toContainEqual(
          expect.objectContaining({
            action: 'add',
            afterValue: { type: 'object' },
          }),
        )
      }
    },
  )
})
