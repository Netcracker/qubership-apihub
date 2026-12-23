import { InternalUnifyOptions, OriginLeafs, UnifyFunction } from '../types'
import { isArray, isObject } from '@netcracker/qubership-apihub-json-crawl'
import { isBroken, isPureCombiner } from './type'
import { JsonPrimitiveValue } from './defaults'
import { deepEqual } from 'fast-equals'

import { resolveOrigins } from '../origins'

// todo wrap to ctx
export type ReplaceFunction = (origins: OriginLeafs | undefined, opts: InternalUnifyOptions) => unknown

export type ReverseMatcherFunction = (value: unknown, extraIgnoreProperties: Set<PropertyKey>, opts: InternalUnifyOptions) => boolean

export interface Replace {
  readonly value: ReplaceFunction
  readonly reverseMatcher: ReverseMatcherFunction
}

export interface ReplaceMapping {
  readonly mapping?: Map<JsonPrimitiveValue, Replace>
}

const PLACE_HOLDER_JSO: Record<PropertyKey, unknown> = {}

export const deepEqualsMatcher: (one: unknown) => ReverseMatcherFunction = (one) => (another) => {
  return deepEqual(one, another)
}

export const EMPTY_MARKER = Symbol('empty-items')

export const TO_EMPTY_OBJECT_MAPPING: ReplaceMapping = {
  mapping: new Map([[EMPTY_MARKER, {
    value: () => ({}),
    reverseMatcher: deepEqualsMatcher({}),
  }]]),
}

export const TO_EMPTY_ARRAY_MAPPING: ReplaceMapping = {
  mapping: new Map([[EMPTY_MARKER, {
    value: () => ([]),
    reverseMatcher: deepEqualsMatcher([]),
  }]]),
}

export const valueReplaces: (map: Record<string, ReplaceMapping>) => UnifyFunction = (map) => {
  const mapEntries = Object.entries(map)
  const mapKeys = Object.keys(map)
  return {
    forward: (jso, { options }) => {
      if (!isObject(jso) || isArray(jso)) {
        return jso
      }
      if (isPureCombiner(jso)) {
        return jso
      }
      if (isBroken(jso)) {
        return jso
      }
      let shallowJso: typeof jso = PLACE_HOLDER_JSO
      for (let i = 0; i < mapEntries.length; i++) {
        const [propertyKey, f] = mapEntries[i]
        if (propertyKey in jso) {
          const value = jso[propertyKey]
          const replace = f.mapping?.get(value)
          if (replace) {
            if (shallowJso === PLACE_HOLDER_JSO) {
              shallowJso = { ...jso }
            }
            shallowJso[propertyKey] = replace.value(resolveOrigins(shallowJso, propertyKey, options.originsFlag), options)
          }
        }
      }
      if (shallowJso === PLACE_HOLDER_JSO) {
        return jso
      }
      return shallowJso
    },
    backward: (jso, { path, options }) => {
      if (!isObject(jso) || isArray(jso)) {
        return
      }
      if (isBroken(jso)) {
        return
      }

      let candidates: Array<{ value: unknown; key: string; f: ReplaceMapping }> | undefined
      for (let i = 0; i < mapEntries.length; i++) {
        const [key, f] = mapEntries[i]
        if (key in jso) {
          const value = jso[key]
          if (!options.skip || !options.skip(value, [...path, key])) {
            if (!candidates) {
              candidates = [{ value, key, f }]
            } else {
              candidates.push({ value, key, f })
            }
          }
        }
      }
      if (!candidates) {
        return
      }
      const ignorePropertyKeys: Set<PropertyKey> = new Set(mapKeys)
      options.ignoreSymbols.forEach(s => ignorePropertyKeys.add(s))
      for (let i = candidates.length - 1; i >= 0; i--) {
        const { key: propertyKey, value, f } = candidates[i]
        const mapping = f.mapping
        if (!mapping) {
          continue
        }
        for (const [replaceMappingValue, possibleValue] of mapping) {
          if (possibleValue.reverseMatcher(value, ignorePropertyKeys, options)) {
            jso[propertyKey] = replaceMappingValue
            break
          }
        }
      }
    },
  }
}

