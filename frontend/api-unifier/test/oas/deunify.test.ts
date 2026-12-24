import {
  DEFAULT_OPTION_ORIGINS_FOR_DEFAULTS,
  DEFAULT_TYPE_FLAG_PURE,
  DEFAULT_TYPE_FLAG_SYNTHETIC,
  DenormalizeOptions,
  JSON_SCHEMA_PROPERTY_ADDITIONAL_PROPERTIES,
  JSON_SCHEMA_PROPERTY_DEPRECATED,
  JSON_SCHEMA_PROPERTY_MIN_LENGTH,
  JSON_SCHEMA_PROPERTY_PROPERTIES,
  JSON_SCHEMA_PROPERTY_READ_ONLY,
  JSON_SCHEMA_PROPERTY_WRITE_ONLY,
  NormalizeOptions,
  denormalize,
  mergeTraits,
  normalize,
} from '../../src'
import { deUnify, unify } from '../../src/unify'
import { merge } from '../../src/merge'
import { validate } from '../../src/validate'
import { jsoValueByPath, TEST_DEFAULTS_FLAG, TEST_ORIGINS_FLAG } from '../helpers'

describe('deunify', () => {
  it('defaults', () => {
    const options: NormalizeOptions = { unify: true }
    const initial = {
      type: 'object',
      description: 'description',
    }
    const intermediate = unify(initial, options)
    const result = deUnify(intermediate, options)

    expect(result).toEqual(initial)
  })

  it('additionalProperties:false', () => {
    const skip = jest.fn().mockReturnValue(false)
    const options: NormalizeOptions & DenormalizeOptions = { unify: true, skip }
    const initial = {
      type: 'object',
      additionalProperties: false,
    }
    const intermediate = unify(initial, options)
    const result = deUnify(intermediate, options)

    expect(result).toEqual(initial)
    const skipPaths = [...skip.mock.calls.reduce((set, [v, p]) => set.add(p.join('/')), new Set<string>())]
    expect(skipPaths).toContain('additionalProperties')
    expect(skipPaths).toContain('additionalProperties/not')
    expect(skipPaths).toContain('additionalProperties/not/anyOf')
    expect(skipPaths).toContain('additionalProperties/not/anyOf/0')
    expect(skipPaths).toContain('additionalProperties/not/anyOf/0/type')
    expect(skipPaths).toContain('additionalProperties/not/anyOf/0/readOnly')
    //not need to check all defaults and intermediate values cause it ~60
    expect(skipPaths).toContain('additionalProperties/not/anyOf/6/type')
    expect(skipPaths).toContain('additionalProperties/not/anyOf/6/readOnly')
  })

  it('additionalProperties:true', () => {
    const skip = jest.fn().mockReturnValue(false)
    const options: NormalizeOptions & DenormalizeOptions = { unify: true, skip }
    const initial = {
      type: 'object',
      additionalProperties: true,
    }
    const intermediate = unify(initial, options)
    const result = deUnify(intermediate, options)

    expect(result).toEqual({
      type: 'object',
    })

    const skipPaths = [...skip.mock.calls.reduce((set, [v, p]) => set.add(p.join('/')), new Set<string>())]
    expect(skipPaths).toContain('additionalProperties')
    expect(skipPaths).toContain('additionalProperties/anyOf')
    expect(skipPaths).toContain('additionalProperties/anyOf/0')
    expect(skipPaths).toContain('additionalProperties/anyOf/0/type')
    expect(skipPaths).toContain('additionalProperties/anyOf/0/readOnly')
    //not need to check all defaults and intermediate values cause it ~60
    expect(skipPaths).toContain('additionalProperties/anyOf/6/type')
    expect(skipPaths).toContain('additionalProperties/anyOf/6/readOnly')
  })

  it('emulate $diff in denormalized values', () => {
    const diff = Symbol('diff')
    const source = {
      description: 'desc',
      type: 'object',
      writeOnly: false,
      readOnly: false,
      additionalProperties: true,
      [diff]: {
        readOnly: {},
        additionalProperties: {},
      },
    }
    const options: DenormalizeOptions = {
      unify: true, skip: (value, path) => {
        if (path.length === 0) {
          return false
        }
        const key = path[path.length - 1]
        const containerJsonPath = path.slice(0, path.length - 2)
        const jso = jsoValueByPath(source, containerJsonPath) as Record<PropertyKey, unknown> | undefined
        if (jso === undefined) {
          return false
        }
        const diffs = jso[diff] as Record<PropertyKey, unknown> | undefined
        if (diffs === undefined) {
          return false
        }
        return key in diffs
      },
    }
    const result = deUnify(source, options)

    expect(result).toEqual({
      description: 'desc',
      type: 'object',
      readOnly: false,
      additionalProperties: true,
      [diff]: {
        readOnly: {},
        additionalProperties: {},
      },
    })
  })

  it('flag for defaults', () => {
    const defaultsFlag = Symbol('def')
    const options: NormalizeOptions = { unify: true, defaultsFlag: defaultsFlag }
    const initial = {
      type: 'object',
      properties: {
        hasNonDefault: {
          type: 'string',
          minLength: 42,
        },
        hasDefault: {
          type: 'string',
          minLength: 0,
        },
        noDefault: {
          type: 'string',
        },
      },
    }
    const intermediate = unify(initial, options)
    expect(intermediate).toHaveProperty([defaultsFlag, JSON_SCHEMA_PROPERTY_ADDITIONAL_PROPERTIES], DEFAULT_TYPE_FLAG_SYNTHETIC)
    expect(intermediate).toHaveProperty([defaultsFlag, JSON_SCHEMA_PROPERTY_WRITE_ONLY], DEFAULT_TYPE_FLAG_SYNTHETIC)
    expect(intermediate).toHaveProperty([defaultsFlag, JSON_SCHEMA_PROPERTY_READ_ONLY], DEFAULT_TYPE_FLAG_SYNTHETIC)
    expect(intermediate).toHaveProperty([defaultsFlag, JSON_SCHEMA_PROPERTY_DEPRECATED], DEFAULT_TYPE_FLAG_SYNTHETIC)

    expect(intermediate).toHaveProperty([JSON_SCHEMA_PROPERTY_PROPERTIES, 'hasNonDefault', defaultsFlag, JSON_SCHEMA_PROPERTY_WRITE_ONLY], DEFAULT_TYPE_FLAG_SYNTHETIC)
    expect(intermediate).toHaveProperty([JSON_SCHEMA_PROPERTY_PROPERTIES, 'hasNonDefault', defaultsFlag, JSON_SCHEMA_PROPERTY_READ_ONLY], DEFAULT_TYPE_FLAG_SYNTHETIC)
    expect(intermediate).toHaveProperty([JSON_SCHEMA_PROPERTY_PROPERTIES, 'hasNonDefault', defaultsFlag, JSON_SCHEMA_PROPERTY_DEPRECATED], DEFAULT_TYPE_FLAG_SYNTHETIC)

    expect(intermediate).toHaveProperty([JSON_SCHEMA_PROPERTY_PROPERTIES, 'hasDefault', defaultsFlag, JSON_SCHEMA_PROPERTY_MIN_LENGTH], DEFAULT_TYPE_FLAG_PURE)
    expect(intermediate).toHaveProperty([JSON_SCHEMA_PROPERTY_PROPERTIES, 'hasDefault', defaultsFlag, JSON_SCHEMA_PROPERTY_WRITE_ONLY], DEFAULT_TYPE_FLAG_SYNTHETIC)
    expect(intermediate).toHaveProperty([JSON_SCHEMA_PROPERTY_PROPERTIES, 'hasDefault', defaultsFlag, JSON_SCHEMA_PROPERTY_READ_ONLY], DEFAULT_TYPE_FLAG_SYNTHETIC)
    expect(intermediate).toHaveProperty([JSON_SCHEMA_PROPERTY_PROPERTIES, 'hasDefault', defaultsFlag, JSON_SCHEMA_PROPERTY_DEPRECATED], DEFAULT_TYPE_FLAG_SYNTHETIC)

    expect(intermediate).toHaveProperty([JSON_SCHEMA_PROPERTY_PROPERTIES, 'noDefault', defaultsFlag, JSON_SCHEMA_PROPERTY_MIN_LENGTH], DEFAULT_TYPE_FLAG_SYNTHETIC)
    expect(intermediate).toHaveProperty([JSON_SCHEMA_PROPERTY_PROPERTIES, 'noDefault', defaultsFlag, JSON_SCHEMA_PROPERTY_WRITE_ONLY], DEFAULT_TYPE_FLAG_SYNTHETIC)
    expect(intermediate).toHaveProperty([JSON_SCHEMA_PROPERTY_PROPERTIES, 'noDefault', defaultsFlag, JSON_SCHEMA_PROPERTY_READ_ONLY], DEFAULT_TYPE_FLAG_SYNTHETIC)
    expect(intermediate).toHaveProperty([JSON_SCHEMA_PROPERTY_PROPERTIES, 'noDefault', defaultsFlag, JSON_SCHEMA_PROPERTY_DEPRECATED], DEFAULT_TYPE_FLAG_SYNTHETIC)

    const result = deUnify(intermediate, options)

    expect(result).not.toHaveProperty([defaultsFlag])
    expect(result).not.toHaveProperty([JSON_SCHEMA_PROPERTY_PROPERTIES, 'hasNonDefault', defaultsFlag])
    expect(result).not.toHaveProperty([JSON_SCHEMA_PROPERTY_PROPERTIES, 'hasDefault', defaultsFlag])
    expect(result).not.toHaveProperty([JSON_SCHEMA_PROPERTY_PROPERTIES, 'noDefault', defaultsFlag])

    expect(result).toEqual({
      type: 'object',
      properties: {
        hasNonDefault: {
          type: 'string',
          minLength: 42,
        },
        hasDefault: {
          type: 'string',
        },
        noDefault: {
          type: 'string',
        },
      },
    })
  })

  it('freezes default origins leaf and reuses it across normalized defaults', () => {
    expect(Object.isFrozen(DEFAULT_OPTION_ORIGINS_FOR_DEFAULTS)).toBe(true)
    expect(Object.isFrozen(DEFAULT_OPTION_ORIGINS_FOR_DEFAULTS[0])).toBe(true)

    const originsFlag = Symbol('origins')
    const defaultsFlag = Symbol('defaults')
    const initial = {
      type: 'object',
      properties: {
        empty: {},
        label: { type: 'string' },
      },
    }
    const normalized = normalize(initial, {
      unify: true,
      allowNotValidSyntheticChanges: true,
      originsFlag,
      defaultsFlag,
    }) as Record<PropertyKey, any>

    expect(normalized.properties.empty[originsFlag].type[0]).toBe(DEFAULT_OPTION_ORIGINS_FOR_DEFAULTS[0])
    expect(normalized.properties.label[originsFlag].minLength).toBe(DEFAULT_OPTION_ORIGINS_FOR_DEFAULTS)

    const restored = denormalize(normalized, {
      unify: true,
      originsFlag,
      defaultsFlag,
    }) as Record<PropertyKey, any>
    expect(restored).toMatchObject(initial)
    expect(restored.properties.empty).not.toHaveProperty('type')
    expect(restored.properties.label).not.toHaveProperty(JSON_SCHEMA_PROPERTY_MIN_LENGTH)
  })

  it('preserves diff identity and denormalizes values under non-ignored symbols', () => {
    const originsFlag = Symbol('origins')
    const defaultsFlag = Symbol('defaults')
    const inlineRefsFlag = Symbol('inlineRefs')
    const metaKey = Symbol('diff')
    const diffsFlag = Symbol('diffs')

    const initial = {
      type: 'object',
      properties: {
        item: { type: 'string' },
      },
    }
    const unified = unify(initial, {
      unify: true,
      originsFlag,
      defaultsFlag,
      inlineRefsFlag,
    }) as Record<PropertyKey, any>

    const diffEntry = { action: 'add', afterValue: unified.properties.item }
    const inlineRefs = [['components', 'schemas', 'Item']]
    unified[diffsFlag] = [diffEntry]
    unified.properties[metaKey] = { item: diffEntry }
    unified.properties[inlineRefsFlag] = inlineRefs

    const result = deUnify(unified, {
      unify: true,
      originsFlag,
      defaultsFlag,
      inlineRefsFlag,
    }) as Record<PropertyKey, any>

    expect(result[diffsFlag][0]).toBe(result.properties[metaKey].item)
    expect(result[diffsFlag][0]).not.toBe(diffEntry)
    expect(result[diffsFlag][0].afterValue).toBe(result.properties.item)
    expect(result[diffsFlag][0].afterValue).toEqual({
      type: 'string',
      [originsFlag]: {},
    })
    expect(result.properties[inlineRefsFlag]).toBe(inlineRefs)
  })

  it('does not poison clone tracking when an ignored symbol aliases a schema node', () => {
    const ignoredSym = Symbol('ignored')
    const inlineRefsFlag = Symbol('inlineRefs')

    // unify: ignored symbol visited before normal property must not skip unifying or cloning the property
    const sharedRaw = { type: 'string' }
    const unifyInput = {
      type: 'object',
      properties: {
        first: { type: 'number', [ignoredSym]: sharedRaw },
        second: sharedRaw,
      },
    }
    const unified = unify(unifyInput, { unify: true, ignoreSymbols: [ignoredSym] }) as Record<PropertyKey, any>
    expect(unified.properties.first[ignoredSym]).toBe(sharedRaw)
    expect(unified.properties.second).not.toBe(sharedRaw)
    expect(unified.properties.second[JSON_SCHEMA_PROPERTY_MIN_LENGTH]).toBe(0)
    expect(sharedRaw).not.toHaveProperty(JSON_SCHEMA_PROPERTY_MIN_LENGTH)

    // deUnify (ignored symbol before normal property): must denormalize without mutating caller input
    const sharedUnified = {
      type: 'string',
      [JSON_SCHEMA_PROPERTY_MIN_LENGTH]: 0,
      [JSON_SCHEMA_PROPERTY_READ_ONLY]: false,
      [JSON_SCHEMA_PROPERTY_WRITE_ONLY]: false,
      [JSON_SCHEMA_PROPERTY_DEPRECATED]: false,
    }
    const deUnifyInput = {
      type: 'object',
      properties: {
        first: { type: 'number', [ignoredSym]: sharedUnified },
        second: sharedUnified,
      },
    }
    const deUnified = deUnify(deUnifyInput, { unify: true, ignoreSymbols: [ignoredSym] }) as Record<PropertyKey, any>
    expect(deUnified.properties.first[ignoredSym]).toBe(sharedUnified)
    expect(deUnified.properties.second).not.toBe(sharedUnified)
    expect(deUnified.properties.second).toEqual({ type: 'string' })
    expect(sharedUnified[JSON_SCHEMA_PROPERTY_MIN_LENGTH]).toBe(0)

    // deUnify (normal property before ignored symbol): ignored metadata keeps its original reference
    const reverseDeUnifyInput = {
      type: 'object',
      properties: {
        first: sharedUnified,
        second: { type: 'number', [ignoredSym]: sharedUnified },
      },
    }
    const reverseDeUnified = deUnify(reverseDeUnifyInput, { unify: true, ignoreSymbols: [ignoredSym] }) as Record<PropertyKey, any>
    expect(reverseDeUnified.properties.first).toEqual({ type: 'string' })
    expect(reverseDeUnified.properties.second[ignoredSym]).toBe(sharedUnified)

    // validate: ignored symbol alias must not skip validation on normal property
    const sharedInvalid = { type: 'string', unexpectedProp: 'drop-me' }
    const validateInput = {
      type: 'object',
      properties: {
        first: { type: 'number', [inlineRefsFlag]: sharedInvalid },
        second: sharedInvalid,
      },
    }
    const validated = validate(validateInput, { inlineRefsFlag }) as Record<PropertyKey, any>
    expect(validated.properties.first[inlineRefsFlag]).toBe(sharedInvalid)
    expect(validated.properties.second).not.toBe(sharedInvalid)
    expect(validated.properties.second).toEqual({ type: 'string' })
    expect(sharedInvalid.unexpectedProp).toBe('drop-me')

    // merge: ignored symbol alias must not skip allOf merging on normal property
    const sharedAllOf = { allOf: [{ type: 'string' }, { minLength: 3 }] }
    const mergeInput = {
      type: 'object',
      properties: {
        first: { type: 'number', [ignoredSym]: sharedAllOf },
        second: sharedAllOf,
      },
    }
    const merged = merge(mergeInput, { mergeAllOf: true, ignoreSymbols: [ignoredSym] }) as Record<PropertyKey, any>
    expect(merged.properties.first[ignoredSym]).toBe(sharedAllOf)
    expect(merged.properties.second).not.toBe(sharedAllOf)
    expect(merged.properties.second).toEqual({ type: 'string', minLength: 3 })
    expect(sharedAllOf).toHaveProperty('allOf')

    // mergeTraits: ignored symbol alias must not skip trait merging on normal message
    const sharedMessage = {
      name: 'OrderCreated',
      traits: [{ summary: 'From trait' }],
    }
    const traitsInput = {
      asyncapi: '3.0.0',
      info: { title: 'Test API', version: '1.0.0' },
      channels: {
        first: {
          messages: {
            holder: { name: 'Holder', [ignoredSym]: sharedMessage },
          },
        },
        second: {
          messages: {
            target: sharedMessage,
          },
        },
      },
    }
    const mergedTraits = mergeTraits(traitsInput, { mergeTraits: true, ignoreSymbols: [ignoredSym] }) as Record<PropertyKey, any>
    expect(mergedTraits.channels.first.messages.holder[ignoredSym]).toBe(sharedMessage)
    expect(mergedTraits.channels.second.messages.target).not.toBe(sharedMessage)
    expect(mergedTraits.channels.second.messages.target.summary).toBe('From trait')
    expect(sharedMessage).not.toHaveProperty('summary')
  })

  it('keeps denormalize non-mutating by default and supports mutateInPlace with identical output', () => {
    const source = {
      openapi: '3.0.3',
      info: { title: 'Test API', version: '1.0.0' },
      paths: {},
      components: {
        schemas: {
          Item: {
            type: 'object',
            properties: {
              name: { type: 'string' },
            },
          },
        },
      },
    }
    const opts = {
      validate: true,
      unify: true,
      allowNotValidSyntheticChanges: true,
      originsFlag: TEST_ORIGINS_FLAG,
      defaultsFlag: TEST_DEFAULTS_FLAG,
    }
    const normalizedForClone = normalize(source, opts) as Record<PropertyKey, any>
    const normalizedForInPlace = normalize(source, opts) as Record<PropertyKey, any>

    const clonedResult = denormalize(normalizedForClone, opts)
    expect(clonedResult).not.toBe(normalizedForClone)
    expect(normalizedForClone.components.schemas.Item).toHaveProperty('nullable', false)
    expect(normalizedForClone.components.schemas.Item).toHaveProperty([TEST_ORIGINS_FLAG])

    const inPlaceResult = denormalize(normalizedForInPlace, { ...opts, mutateInPlace: true })
    expect(inPlaceResult).toBe(normalizedForInPlace)
    expect(inPlaceResult).toEqual(clonedResult)
    expect(normalizedForInPlace.components.schemas.Item).not.toHaveProperty('nullable')
    expect(normalizedForInPlace.components.schemas.Item).not.toHaveProperty([TEST_ORIGINS_FLAG])
  })

  describe('synthetic vs handwritten anyOf preservation', () => {
    const collectSymbolKeys = (root: unknown): symbol[] => {
      const found: symbol[] = []
      const seen = new Set<unknown>()
      const walk = (node: unknown): void => {
        if (!node || typeof node !== 'object' || seen.has(node)) {
          return
        }
        seen.add(node)
        for (const sym of Object.getOwnPropertySymbols(node)) {
          found.push(sym)
        }
        for (const key of Object.keys(node)) {
          walk((node as Record<string, unknown>)[key])
        }
      }
      walk(root)
      return found
    }

    it('preserves handwritten flat six-type anyOf in additionalProperties and items in OpenAPI 3.0', () => {
      const sixTypes = [
        { type: 'boolean' },
        { type: 'string' },
        { type: 'number' },
        { type: 'integer' },
        { type: 'object' },
        { type: 'array' },
      ]
      const source = {
        openapi: '3.0.3',
        info: { title: 'Test API', version: '1.0.0' },
        paths: {},
        components: {
          schemas: {
            MapSchema: {
              type: 'object',
              additionalProperties: { anyOf: sixTypes },
            },
            ListSchema: {
              type: 'array',
              items: { anyOf: sixTypes },
            },
          },
        },
      }
      const opts = {
        validate: true,
        liftCombiners: true,
        unify: true,
        allowNotValidSyntheticChanges: true,
      }

      const normalized = normalize(source, opts)
      const restored = denormalize(normalized, opts) as Record<string, any>

      expect(restored.components.schemas.MapSchema.additionalProperties).toEqual({ anyOf: sixTypes })
      expect(restored.components.schemas.ListSchema.items).toEqual({ anyOf: sixTypes })
      expect(collectSymbolKeys(restored)).toEqual([])
    })

    it('preserves handwritten cyclic six-type anyOf without syntheticTitleFlag in OpenAPI 3.0', () => {
      const source = {
        openapi: '3.0.3',
        info: { title: 'Test API', version: '1.0.0' },
        paths: {},
        components: {
          schemas: {
            Value: {
              anyOf: [
                { type: 'boolean' },
                { type: 'string' },
                { type: 'number' },
                { type: 'integer' },
                { type: 'object', additionalProperties: { $ref: '#/components/schemas/Value' } },
                { type: 'array', items: { $ref: '#/components/schemas/Value' } },
              ],
            },
            Holder: {
              type: 'object',
              additionalProperties: { $ref: '#/components/schemas/Value' },
            },
          },
        },
      }
      const opts = {
        validate: true,
        liftCombiners: true,
        unify: true,
        allowNotValidSyntheticChanges: true,
      }

      const normalized = normalize(source, opts)
      const restored = denormalize(normalized, opts) as Record<string, any>

      const restoredValue = restored.components.schemas.Value
      expect(restoredValue.anyOf).toHaveLength(6)
      expect(restoredValue.anyOf[4].additionalProperties).toBe(restoredValue)
      expect(restoredValue.anyOf[5].items).toBe(restoredValue)
      expect(restored.components.schemas.Holder.additionalProperties).toBe(restoredValue)
      expect(collectSymbolKeys(restored)).toEqual([])
    })

    it('preserves handwritten seven-type anyOf in additionalProperties in OpenAPI 3.1', () => {
      const sevenTypes = [
        { type: 'boolean' },
        { type: 'string' },
        { type: 'number' },
        { type: 'integer' },
        { type: 'object' },
        { type: 'array' },
        { type: 'null' },
      ]
      const source = {
        openapi: '3.1.0',
        info: { title: 'Test API', version: '1.0.0' },
        paths: {},
        components: {
          schemas: {
            MapSchema: {
              type: 'object',
              additionalProperties: { anyOf: sevenTypes },
            },
          },
        },
      }
      const opts = {
        validate: true,
        liftCombiners: true,
        unify: true,
        allowNotValidSyntheticChanges: true,
      }

      const normalized = normalize(source, opts)
      const restored = denormalize(normalized, opts) as Record<string, any>

      expect(restored.components.schemas.MapSchema.additionalProperties).toEqual({ anyOf: sevenTypes })
      expect(collectSymbolKeys(restored)).toEqual([])
    })

    it('collapses synthetic expanded anyOf and leaks no internal symbols when kept by skip', () => {
      const source = {
        type: 'object',
        additionalProperties: true,
      }

      const unified = unify(source, { unify: true, allowNotValidSyntheticChanges: false })
      const collapsedClone = deUnify(unified, { unify: true })
      expect(collapsedClone).toEqual({ type: 'object' })
      expect(collectSymbolKeys(collapsedClone)).toEqual([])

      const unifiedForInPlace = unify(source, { unify: true, allowNotValidSyntheticChanges: false })
      const collapsedInPlace = deUnify(unifiedForInPlace, { unify: true, mutateInPlace: true })
      expect(collapsedInPlace).toEqual({ type: 'object' })
      expect(collectSymbolKeys(collapsedInPlace)).toEqual([])

      const unifiedForSkip = unify(source, { unify: true, allowNotValidSyntheticChanges: false })
      const keptBySkip = deUnify(unifiedForSkip, {
        unify: true,
        skip: (_value, path) => path.includes('anyOf'),
      }) as Record<string, any>
      expect(keptBySkip.additionalProperties.anyOf).toHaveLength(7)
      expect(collectSymbolKeys(keptBySkip)).toEqual([])
    })
  })
})
