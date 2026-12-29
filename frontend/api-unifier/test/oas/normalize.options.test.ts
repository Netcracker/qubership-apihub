import { convertOriginToHumanReadable, denormalize, normalize, NormalizeOptions, OriginLeafs } from '../../src'
import {
  commonOriginsCheck,
  createSimpleOriginsMetaRecord,
  TEST_DEFAULTS_FLAG,
  TEST_HASH_FLAG,
  TEST_ORIGINS_FLAG,
  TEST_ORIGINS_FOR_DEFAULTS,
  TEST_SYNTHETIC_ALL_OF_FLAG,
  TEST_SYNTHETIC_TITLE_FLAG,
} from '../helpers/index'
import { isObject } from '@netcracker/qubership-apihub-json-crawl'

describe('normalize options', () => {

  it('resolves refs', () => {
    const data = {
      openapi: '3.1.0',
      paths: {
        '/api/v1/dictionaries/applications': {
          post: {
            requestBody: {
              $ref: '#/components/requestBodies/DictionaryApplicationVersion',
            },
          },
        },
      },
      components: {
        requestBodies: {
          DictionaryApplicationVersion: {
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  title: 'Dictionary',
                },
              },
            },
          },
        },
      },
    }
    const expected = {
      openapi: '3.1.0',
      paths: {
        '/api/v1/dictionaries/applications': {
          post: {
            requestBody: {
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    title: 'Dictionary',
                  },
                },
              },
            },
          },
        },
      },
      components: data.components,
    }

    const result = normalize(data, {})
    expect(result).toEqual(expected)
  })

  it('does not resolve refs', () => {
    const data = {
      openapi: '3.1.0',
      paths: {
        '/api/v1/dictionaries/applications': {
          post: {
            requestBody: {
              $ref: '#/components/requestBodies/DictionaryApplicationVersion',
            },
          },
        },
      },
      components: {
        requestBodies: {
          DictionaryApplicationVersion: {
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  title: 'Dictionary',
                },
              },
            },
          },
        },
      },
    }

    const result = normalize(data, {
      resolveRef: false,
    })
    expect(result).toEqual(data)
  })

  it('merges allOfs', () => {
    const data = {
      openapi: '3.1.0',
      paths: {
        '/api/v1/dictionaries/applications': {
          post: {
            requestBody: {
              content: {
                'application/json': {
                  schema: {
                    allOf: [
                      {
                        type: 'object',
                        properties: {
                          prop1: {
                            type: 'string',
                          },
                        },
                      },
                      {
                        type: 'object',
                        properties: {
                          prop2: {
                            type: 'number',
                          },
                        },
                      },
                      {
                        type: 'object',
                        properties: {
                          prop3: {
                            type: 'number',
                          },
                        },
                      },
                    ],
                  },
                },
              },
            },
          },
        },
      },
    }
    const expected = {
      openapi: '3.1.0',
      paths: {
        '/api/v1/dictionaries/applications': {
          post: {
            requestBody: {
              content: {
                'application/json': {
                  schema: {
                    properties: {
                      prop1: {
                        type: 'string',
                      },
                      prop2: {
                        type: 'number',
                      },
                      prop3: {
                        type: 'number',
                      },
                    },
                    type: 'object',
                  },
                },
              },
            },
          },
        },
      },
    }

    const result = normalize(data, {})
    expect(result).toEqual(expected)
  })

  it('does not merge allOfs', () => {
    const data = {
      openapi: '3.1.0',
      paths: {
        '/api/v1/dictionaries/applications': {
          post: {
            requestBody: {
              content: {
                'application/json': {
                  schema: {
                    allOf: [
                      {
                        type: 'object',
                        properties: {
                          prop1: {
                            type: 'string',
                          },
                        },
                      },
                      {
                        type: 'object',
                        properties: {
                          prop2: {
                            type: 'number',
                          },
                        },
                      },
                      {
                        type: 'object',
                        properties: {
                          prop3: {
                            type: 'number',
                          },
                        },
                      },
                    ],
                  },
                },
              },
            },
          },
        },
      },
    }
    const result = normalize(data, {
      mergeAllOf: false,
    })
    expect(result).toEqual(data)
  })

  it('mark synthetic allOf', () => {
    const data = {
      openapi: '3.0.0',
      paths: {
        '/path': {
          post: {
            requestBody: {
              content: {
                'application/json': {
                  schema: {
                    allOf: [
                      {
                        $ref: '#/components/schemas/Ref',
                      },
                      {
                        type: 'string',
                        minLength: 42,
                      },
                    ],
                  },
                },
              },
            },
          },
        },
      },
      components: {
        schemas: {
          Ref: {
            readOnly: true,
            allOf: [
              {
                $ref: '#/components/schemas/AnotherRef',
              },
            ],
          },
          AnotherRef: {
            writeOnly: true,
          },
        },
      },
    }
    const result = normalize(data, {
      mergeAllOf: false,
      syntheticTitleFlag: TEST_SYNTHETIC_TITLE_FLAG,
      syntheticAllOfFlag: TEST_SYNTHETIC_ALL_OF_FLAG,
    })
    const expected: any = {
      openapi: '3.0.0',
      paths: {
        '/path': {
          post: {
            requestBody: {
              content: {
                'application/json': {
                  schema: {
                    allOf: [
                      {
                        allOf: [
                          {
                            title: 'Ref',
                            [TEST_SYNTHETIC_TITLE_FLAG]: true,
                          },
                          {
                            readOnly: true,
                            allOf: [
                              {
                                allOf: [
                                  {
                                    title: 'AnotherRef',
                                    [TEST_SYNTHETIC_TITLE_FLAG]: true,
                                  },
                                  {
                                    writeOnly: true,
                                  },
                                ],
                                [TEST_SYNTHETIC_ALL_OF_FLAG]: true,
                              },
                            ],
                          },
                        ],
                        [TEST_SYNTHETIC_ALL_OF_FLAG]: true,
                      },
                      {
                        type: 'string',
                        minLength: 42,
                      },
                    ],
                  },
                },
              },
            },
          },
        },
      },
      components: {
        schemas: {
          Ref: null as any,
          AnotherRef: null as any,
        },
      },
    }
    expected.components.schemas.Ref = expected.paths['/path'].post.requestBody.content['application/json'].schema.allOf[0].allOf[1] as any
    expected.components.schemas.AnotherRef = expected.components.schemas.Ref.allOf[0].allOf[1]
    expect(result).toEqual(expected)
  })

  it('origins are not overridden', () => {
    const ORIGIN_FOR_DEFAULTS: OriginLeafs[number] = { parent: undefined, value: 'come-from-defaults' }
    const data = {
      openapi: '3.0.1',
      components: {
        schemas: {
          'EmptySchema': {
            description: 'description',
            [TEST_ORIGINS_FLAG]: createSimpleOriginsMetaRecord('description'),
          },
          [TEST_ORIGINS_FLAG]: createSimpleOriginsMetaRecord('EmptySchema'),
        },
        [TEST_ORIGINS_FLAG]: createSimpleOriginsMetaRecord('schemas'),
      },
      [TEST_ORIGINS_FLAG]: {
        ...createSimpleOriginsMetaRecord('openapi'),
        ...createSimpleOriginsMetaRecord('components'),
      },
    }
    const result = normalize(data, {
      originsFlag: TEST_ORIGINS_FLAG,
      originsAlreadyDefined: true,
      unify: true,
      createOriginsForDefaults: (() => [ORIGIN_FOR_DEFAULTS]),
    })
    const resultWithHmr = convertOriginToHumanReadable(result, TEST_ORIGINS_FLAG)
    expect(resultWithHmr).toHaveProperty(['components', 'schemas', 'EmptySchema', TEST_ORIGINS_FLAG, 'description'], ['description'])
    expect(resultWithHmr).toHaveProperty(['components', 'schemas', TEST_ORIGINS_FLAG, 'EmptySchema'], ['EmptySchema'])
    expect(resultWithHmr).toHaveProperty(['components', TEST_ORIGINS_FLAG, 'schemas'], ['schemas'])
    expect(resultWithHmr).toHaveProperty([TEST_ORIGINS_FLAG, 'openapi'], ['openapi'])
    expect(resultWithHmr).toHaveProperty([TEST_ORIGINS_FLAG, 'components'], ['components'])

    expect(resultWithHmr).toHaveProperty(['components', 'schemas', 'EmptySchema', TEST_ORIGINS_FLAG, 'anyOf'], [ORIGIN_FOR_DEFAULTS.value])
  })

  it('should not fail if flags are contradictory', () => {
    const data = {
      openapi: '3.0.1',
      components: {
        schemas: {
          'EmptySchema': {
            description: 'description',
          },
        },
      },
    }

    const createOriginsForDefaults = jest.fn().mockReturnValue([])

    const result = normalize(data, {
      originsFlag: undefined,
      unify: true,
      originsAlreadyDefined: true,
      createOriginsForDefaults,
    })

    expect(createOriginsForDefaults).toHaveBeenCalledWith([])
    expect(isObject(result)).toBeTruthy()
  })

  it('should calculate origins', () => {
    const data = {
      openapi: '3.0.1',
      components: {
        schemas: {
          'EmptySchema': {
            description: 'description',
          },
        },
      },
    }
    const result = normalize(data, { originsFlag: TEST_ORIGINS_FLAG, resolveRef: false, unify: true })
    const resultWithHmr = convertOriginToHumanReadable(result, TEST_ORIGINS_FLAG)
    expect(resultWithHmr).toHaveProperty(['components', 'schemas', 'EmptySchema', TEST_ORIGINS_FLAG, 'description'], ['components/schemas/EmptySchema/description'])
    expect(resultWithHmr).toHaveProperty(['components', 'schemas', TEST_ORIGINS_FLAG, 'EmptySchema'], ['components/schemas/EmptySchema'])
  })

  it('should remove manually defined origins', () => {
    const OPTIONS: NormalizeOptions = {
      originsFlag: TEST_ORIGINS_FLAG,
      originsAlreadyDefined: false,
      unify: true,
    }
    const data = {
      openapi: '3.0.1',
      components: {
        schemas: {
          'EmptySchema': {
            description: 'description',
            [TEST_ORIGINS_FLAG]: createSimpleOriginsMetaRecord('description'),
          },
        },
      },
    }
    const result = denormalize(normalize(data, OPTIONS), OPTIONS)
    const resultWithHmr = convertOriginToHumanReadable(result, TEST_ORIGINS_FLAG)
    expect(resultWithHmr).not.toHaveProperty(['components', 'schemas', 'EmptySchema', TEST_ORIGINS_FLAG])
    expect(resultWithHmr).not.toHaveProperty(['components', 'schemas', TEST_ORIGINS_FLAG])
    expect(resultWithHmr).not.toHaveProperty(['components', TEST_ORIGINS_FLAG])
    expect(resultWithHmr).not.toHaveProperty([TEST_ORIGINS_FLAG])
  })

  it('does not mutate caller input across in-place normalize stages including disallowed $ref and resolveRef: false', () => {
    const withDisallowedRef = {
      openapi: '3.0.3',
      info: {
        title: 'Test API',
        version: '1.0.0',
        $ref: '#/components/schemas/NotAllowedHere',
        unexpectedField: 'drop-me',
      },
      paths: {
        '/items': {
          get: {
            responses: {
              '200': {
                description: 'OK',
                content: {
                  'application/json': {
                    schema: { $ref: '#/components/schemas/Item' },
                  },
                },
              },
            },
          },
        },
      },
      components: {
        schemas: {
          Item: {
            allOf: [
              { type: 'object', properties: { id: { type: 'string' }, empty: {} } },
              { properties: { extra: { type: 'integer' } } },
            ],
            invalidProp: 123,
          },
        },
      },
    }
    const snapshot = structuredClone(withDisallowedRef)
    const refErrors: string[] = []
    const validateErrors: string[] = []

    const normalized = normalize(withDisallowedRef, {
      validate: true,
      mergeAllOf: true,
      liftCombiners: true,
      unify: true,
      allowNotValidSyntheticChanges: true,
      originsFlag: TEST_ORIGINS_FLAG,
      defaultsFlag: TEST_DEFAULTS_FLAG,
      syntheticTitleFlag: TEST_SYNTHETIC_TITLE_FLAG,
      onRefResolveError: (msg) => refErrors.push(msg),
      onValidateError: (msg) => validateErrors.push(msg),
    }) as Record<string, any>

    expect(withDisallowedRef).toEqual(snapshot)
    expect(refErrors).toHaveLength(1)
    expect(validateErrors.length).toBeGreaterThan(0)
    expect(normalized.components.schemas.Item).not.toHaveProperty('invalidProp')
    expect(normalized.components.schemas.Item.properties.id.nullable).toBe(false)

    // When resolveRef is false and origins are not computed, the first running stage must still clone
    const noResolveInput = {
      openapi: '3.0.3',
      info: { title: 'Test API', version: '1.0.0' },
      paths: {},
      components: {
        schemas: {
          Simple: { type: 'string', unknownKey: true },
        },
      },
    }
    const noResolveSnapshot = structuredClone(noResolveInput)
    const noResolveResult = normalize(noResolveInput, {
      resolveRef: false,
      validate: true,
      unify: true,
      allowNotValidSyntheticChanges: true,
    }) as Record<string, any>

    expect(noResolveInput).toEqual(noResolveSnapshot)
    expect(noResolveResult.components.schemas.Simple).not.toHaveProperty('unknownKey')
    expect(noResolveResult.components.schemas.Simple.nullable).toBe(false)
  })

  it('preserves shared references, cyclic type:any, and origins through in-place normalize', () => {
    const data = {
      openapi: '3.0.3',
      info: { title: 'Test API', version: '1.0.0' },
      paths: {
        '/a': {
          get: {
            responses: {
              '200': {
                description: 'OK',
                content: { 'application/json': { schema: { $ref: '#/components/schemas/Shared' } } },
              },
            },
          },
        },
        '/b': {
          get: {
            responses: {
              '200': {
                description: 'OK',
                content: { 'application/json': { schema: { $ref: '#/components/schemas/Shared' } } },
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
              self: { $ref: '#/components/schemas/Shared' },
              anyField: {},
            },
          },
        },
      },
    }

    const result = normalize(data, {
      validate: true,
      mergeAllOf: true,
      liftCombiners: true,
      unify: true,
      allowNotValidSyntheticChanges: true,
      originsFlag: TEST_ORIGINS_FLAG,
      defaultsFlag: TEST_DEFAULTS_FLAG,
      createOriginsForDefaults: () => TEST_ORIGINS_FOR_DEFAULTS,
    }) as Record<string, any>

    const schemaA = result.paths['/a'].get.responses['200'].content['application/json'].schema
    const schemaB = result.paths['/b'].get.responses['200'].content['application/json'].schema
    const componentSchema = result.components.schemas.Shared

    expect(schemaA).toBe(schemaB)
    expect(schemaA).toBe(componentSchema)
    expect(schemaA.properties.self).toBe(schemaA)
    expect(schemaA.properties.anyField.type).toBe('any')
    commonOriginsCheck(result, { source: data })
  })

  it('does not mutate caller input when resolveRef is false and validate is disabled', () => {
    const createOasWithPathDefaults = () => ({
      openapi: '3.0.3',
      info: { title: 'Test API', version: '1.0.0' },
      paths: {
        '/items/{id}': {
          summary: 'Path summary',
          servers: [{ url: 'https://example.com' }],
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
          get: {
            parameters: [
              { name: 'q', in: 'query', schema: { type: 'string' } },
              { name: 'q', in: 'query', schema: { type: 'integer' } },
            ],
            responses: { '200': { description: 'OK' } },
          },
        },
      },
    })

    for (const mergeAllOf of [true, false]) {
      const oasInput = createOasWithPathDefaults()
      const oasSnapshot = structuredClone(oasInput)
      const normalized = normalize(oasInput, {
        resolveRef: false,
        mergeAllOf,
        unify: true,
      }) as Record<string, any>

      expect(oasInput).toEqual(oasSnapshot)
      expect(normalized.paths['/items/{id}'].get.summary).toBe('Path summary')
      expect(normalized.paths['/items/{id}'].get.parameters).toHaveLength(2)
    }

    const hashFlag = Symbol('test-hash')
    for (const mergeAllOf of [true, false]) {
      const schemaInput = { type: 'object', properties: { a: { type: 'string' } } }
      const schemaSnapshot = structuredClone(schemaInput)
      const hashed = normalize(schemaInput, {
        resolveRef: false,
        mergeAllOf,
        allowNotValidSyntheticChanges: true,
        hashFlag,
      }) as Record<PropertyKey, any>

      expect(schemaInput).toEqual(schemaSnapshot)
      expect(hashFlag in schemaInput).toBe(false)
      expect(typeof hashed[hashFlag]).toBe('function')
    }
  })

  it('shrinks trailing sparse holes in arrays rejected by validateInPlace to match cloning validate', () => {
    // Intentionally invalid trailing array entries to verify validateInPlace matches cloning validate
    const trailingInvalidDoc = {
      openapi: '3.0.3',
      info: { title: 'Test API', version: '1.0.0' },
      tags: [{ name: 'ok' }, 'invalid'],
      servers: ['bad'],
      security: [1],
      paths: {
        '/items': {
          get: {
            tags: [1],
            security: [{}, 'bad'],
            responses: { '200': { description: 'OK' } },
          },
        },
      },
    }

    const inPlaceResult = normalize(trailingInvalidDoc, {
      validate: true,
    }) as Record<string, any>
    const inPlaceWithOrigins = normalize(trailingInvalidDoc, {
      validate: true,
      originsFlag: TEST_ORIGINS_FLAG,
    }) as Record<string, any>
    const cloningResult = normalize(trailingInvalidDoc, {
      resolveRef: false,
      validate: true,
    }) as Record<string, any>

    expect(inPlaceResult.tags).toHaveLength(1)
    expect(JSON.stringify(inPlaceResult.tags)).toBe('[{"name":"ok"}]')
    expect(inPlaceResult.tags).toEqual(cloningResult.tags)

    expect(inPlaceResult.servers).toHaveLength(0)
    expect(JSON.stringify(inPlaceResult.servers)).toBe('[]')
    expect(inPlaceResult.servers).toEqual(cloningResult.servers)

    expect(inPlaceResult.security).toHaveLength(0)
    expect(JSON.stringify(inPlaceResult.security)).toBe('[]')
    expect(inPlaceResult.security).toEqual(cloningResult.security)

    expect(inPlaceResult.paths['/items'].get.tags).toHaveLength(0)
    expect(JSON.stringify(inPlaceResult.paths['/items'].get.tags)).toBe('[]')

    expect(inPlaceResult.paths['/items'].get.security).toHaveLength(1)
    expect(JSON.stringify(inPlaceResult.paths['/items'].get.security)).toBe('[{}]')
    expect(inPlaceResult.paths['/items'].get.security).toEqual(cloningResult.paths['/items'].get.security)

    commonOriginsCheck(inPlaceWithOrigins, { source: trailingInvalidDoc })

    // Leading invalid item followed by a valid item keeps the valid item at index 1, matching cloning validate
    const leadingInvalidDoc = {
      openapi: '3.0.3',
      info: { title: 'Test API', version: '1.0.0' },
      tags: ['bad', { name: 'ok' }],
      paths: {},
    }

    const inPlaceLeading = normalize(leadingInvalidDoc, {
      validate: true,
    }) as Record<string, any>
    const inPlaceLeadingWithOrigins = normalize(leadingInvalidDoc, {
      validate: true,
      originsFlag: TEST_ORIGINS_FLAG,
    }) as Record<string, any>
    const cloningLeading = normalize(leadingInvalidDoc, {
      resolveRef: false,
      validate: true,
    }) as Record<string, any>

    expect(inPlaceLeading.tags).toHaveLength(2)
    expect(0 in inPlaceLeading.tags).toBe(false)
    expect(inPlaceLeading.tags[1]).toEqual({ name: 'ok' })
    expect(inPlaceLeading.tags).toEqual(cloningLeading.tags)
    commonOriginsCheck(inPlaceLeadingWithOrigins, { source: leadingInvalidDoc })
  })

  it('shrinks trailing array holes when unifyInPlace catches an error on an array element', () => {
    const source = {
      openapi: '3.0.3',
      info: { title: 'Test API', version: '1.0.0' },
      paths: {},
      components: {
        schemas: {
          Union: {
            oneOf: [
              { type: 'string' },
              { type: 'number' },
            ],
          },
        },
      },
    }

    const unifyErrors: string[] = []
    const result = normalize(source, {
      validate: true,
      unify: true,
      allowNotValidSyntheticChanges: true,
      originsFlag: TEST_ORIGINS_FLAG,
      onUnifyError: (msg) => unifyErrors.push(msg),
      createOriginsForDefaults: (origins) => {
        if (origins?.some(origin => origin.value === 1)) {
          throw new Error('forced unify failure on trailing array item')
        }
        return TEST_ORIGINS_FOR_DEFAULTS
      },
    }) as Record<string, any>

    expect(unifyErrors).toHaveLength(1)
    expect(result.components.schemas.Union.oneOf).toHaveLength(1)
    expect(result.components.schemas.Union.oneOf[0]).toMatchObject({ type: 'string' })
    expect(JSON.parse(JSON.stringify(result.components.schemas.Union.oneOf))).toHaveLength(1)
  })

  const createRecursiveAllOfSpec = (pathsFirst: boolean) => {
    const paths = {
      '/special': {
        get: {
          responses: {
            '200': {
              description: 'OK',
              content: {
                'application/json': {
                  schema: { $ref: '#/components/schemas/SpecialProduct' },
                },
              },
            },
          },
        },
      },
    }
    const components = {
      schemas: {
        NestedList: {
          type: 'array',
          items: { $ref: '#/components/schemas/NestedList' },
        },
        TreeMap: {
          type: 'object',
          additionalProperties: { $ref: '#/components/schemas/TreeMap' },
        },
        Product: {
          type: 'object',
          properties: {
            categories: { $ref: '#/components/schemas/NestedList' },
            tree: { $ref: '#/components/schemas/TreeMap' },
          },
        },
        SpecialProduct: {
          allOf: [
            { $ref: '#/components/schemas/Product' },
            {
              type: 'object',
              properties: {
                categories: { $ref: '#/components/schemas/NestedList' },
                tree: { $ref: '#/components/schemas/TreeMap' },
              },
            },
          ],
        },
      },
    }
    const base = {
      openapi: '3.0.3',
      info: { title: 'Test API', version: '1.0.0' },
    }
    return pathsFirst
      ? { ...base, paths, components }
      : { ...base, components, paths }
  }

  it('merges allOf with recursive items and additionalProperties schemas', () => {
    const source = createRecursiveAllOfSpec(true)
    const snapshot = structuredClone(source)

    const result = normalize(source, {
      validate: true,
      mergeAllOf: true,
      liftCombiners: true,
      unify: true,
      allowNotValidSyntheticChanges: true,
      syntheticTitleFlag: TEST_SYNTHETIC_TITLE_FLAG,
      originsFlag: TEST_ORIGINS_FLAG,
      hashFlag: TEST_HASH_FLAG,
      createOriginsForDefaults: () => TEST_ORIGINS_FOR_DEFAULTS,
    }) as Record<string, any>

    expect(source).toEqual(snapshot)
    const special = result.components.schemas.SpecialProduct
    expect(special.properties.categories.type).toBe('array')
    expect(special.properties.categories.items).toBe(special.properties.categories)
    expect(special.properties.tree.type).toBe('object')
    expect(special.properties.tree.additionalProperties).toBe(special.properties.tree)
    commonOriginsCheck(result, { source })
  })

  it.each([
    ['paths before components', true],
    ['components before paths', false],
  ])('merges allOf with recursive items and additionalProperties schemas without syntheticTitleFlag (%s)', (_label, pathsFirst) => {
    const source = createRecursiveAllOfSpec(pathsFirst)
    const snapshot = structuredClone(source)

    const result = normalize(source) as Record<string, any>

    expect(source).toEqual(snapshot)
    const special = result.components.schemas.SpecialProduct
    const responseSchema = result.paths['/special'].get.responses['200'].content['application/json'].schema
    expect(special.properties.categories.type).toBe('array')
    expect(special.properties.categories.items).toBe(special.properties.categories)
    expect(special.properties.tree.type).toBe('object')
    expect(special.properties.tree.additionalProperties).toBe(special.properties.tree)
    expect(responseSchema.properties.categories.items).toBe(responseSchema.properties.categories)
    expect(responseSchema.properties.tree.additionalProperties).toBe(responseSchema.properties.tree)
  })

  it('preserves property order when multiple allOf branches share a base schema and merges distinct wrappers of recursive items', () => {
    const source = {
      openapi: '3.0.3',
      info: { title: 'Test API', version: '1.0.0' },
      paths: {
        '/wrapped': {
          get: {
            responses: {
              '200': {
                description: 'OK',
                content: {
                  'application/json': {
                    schema: { $ref: '#/components/schemas/BoundedNestedList' },
                  },
                },
              },
            },
          },
        },
      },
      components: {
        schemas: {
          Base: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              name: { type: 'string' },
            },
          },
          Cat: {
            allOf: [
              { $ref: '#/components/schemas/Base' },
              {
                type: 'object',
                properties: {
                  claws: { type: 'boolean' },
                },
              },
            ],
          },
          Dog: {
            allOf: [
              { $ref: '#/components/schemas/Base' },
              {
                type: 'object',
                properties: {
                  tail: { type: 'boolean' },
                },
              },
            ],
          },
          CatDog: {
            allOf: [
              { $ref: '#/components/schemas/Cat' },
              { $ref: '#/components/schemas/Dog' },
            ],
          },
          NestedList: {
            type: 'array',
            items: { $ref: '#/components/schemas/NestedList' },
          },
          BoundedNestedList: {
            allOf: [
              {
                type: 'array',
                items: { $ref: '#/components/schemas/NestedList' },
              },
              {
                type: 'array',
                items: { $ref: '#/components/schemas/NestedList' },
                maxItems: 3,
              },
            ],
          },
        },
      },
    }

    const result = normalize(source) as Record<string, any>
    expect(Object.keys(result.components.schemas.CatDog.properties)).toEqual(['id', 'name', 'claws', 'tail'])

    const bounded = result.components.schemas.BoundedNestedList
    expect(bounded.maxItems).toBe(3)
    expect(bounded.items.type).toBe('array')
    expect(bounded.items.items).toBe(bounded.items)
  })

  it('merges allOf with mutually recursive object schemas without syntheticTitleFlag', () => {
    const source = {
      openapi: '3.0.3',
      info: { title: 'Test API', version: '1.0.0' },
      paths: {},
      components: {
        schemas: {
          Company: {
            type: 'object',
            properties: {
              ceo: { $ref: '#/components/schemas/Manager' },
            },
          },
          Person: {
            type: 'object',
            properties: {
              employer: { $ref: '#/components/schemas/Company' },
            },
          },
          Manager: {
            allOf: [
              { $ref: '#/components/schemas/Person' },
              {
                type: 'object',
                properties: {
                  level: { type: 'integer' },
                  employer: { $ref: '#/components/schemas/Company' },
                },
              },
            ],
          },
        },
      },
    }

    const result = normalize(source, {
      validate: true,
      mergeAllOf: true,
      liftCombiners: true,
      unify: true,
      allowNotValidSyntheticChanges: true,
      originsFlag: TEST_ORIGINS_FLAG,
      createOriginsForDefaults: () => TEST_ORIGINS_FOR_DEFAULTS,
    }) as Record<string, any>

    const company = result.components.schemas.Company
    const person = result.components.schemas.Person
    const manager = result.components.schemas.Manager

    expect(company.properties.ceo).toBe(manager)
    expect(person.properties.employer).toBe(company)
    expect(manager.properties.employer).toBe(company)
    expect(manager.properties.level.type).toBe('integer')
    commonOriginsCheck(result, { source })
  })
})
