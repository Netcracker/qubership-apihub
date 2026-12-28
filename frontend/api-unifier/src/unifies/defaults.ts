import { DEFAULT_TYPE_FLAG_PURE, DEFAULT_TYPE_FLAG_SYNTHETIC, DefaultMetaRecord, InternalUnifyOptions, UnifyContext, UnifyFunction } from '../types'
import { isArray, isObject } from '@netcracker/qubership-apihub-json-crawl'
import { isBroken, isPureCombiner } from './type'
import { setJsoProperty } from '../utils'
import { cleanSeveralOrigins, resolveOriginsMetaRecord } from '../origins'

export type JsonPrimitiveValue =
  string
  | number
  | boolean /*Primitive JSO value only*/
  | symbol /*for connection with replace*/;

export type DefaultValueFunction = (jso: Record<string, any>, ctx: UnifyContext<InternalUnifyOptions>) => JsonPrimitiveValue | undefined;

export type DefaultValueMapping = Record<string, JsonPrimitiveValue | DefaultValueFunction>;

const PLACE_HOLDER_JSO: Record<PropertyKey, unknown> = {}

const resolveDefaultValue = (
  defaultValueOrFunction: JsonPrimitiveValue | DefaultValueFunction,
  jso: Record<string, any>,
  ctx: UnifyContext<InternalUnifyOptions>
): JsonPrimitiveValue | undefined => {
  return typeof defaultValueOrFunction === 'function' 
    ? defaultValueOrFunction(jso, ctx)
    : defaultValueOrFunction
}

export const valueDefaults: (map: DefaultValueMapping) => UnifyFunction = (map) => {
  const mapEntries = Object.entries(map)
  return {
    forward: (jso, ctx) => {
      const { options, origins } = ctx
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
      const existingDefaults = options.defaultsFlag
        ? jso[options.defaultsFlag] as DefaultMetaRecord | undefined
        : undefined
      let defaultsMeta: DefaultMetaRecord | undefined
      let hasDefaults = false
      for (let i = 0; i < mapEntries.length; i++) {
        const [propertyKey, defaultValueOrFunction] = mapEntries[i]
        // Calculate the default value - either static or dynamic
        const defaultValue = resolveDefaultValue(defaultValueOrFunction, jso as Record<string, any>, ctx)

        // Skip if dynamic function returns undefined (no default for this case)
        if (defaultValue === undefined) {
          continue
        }

        if (!(propertyKey in jso)) {
          if (shallowJso === PLACE_HOLDER_JSO) {
            shallowJso = { ...jso }
          }
          shallowJso[propertyKey] = defaultValue
          defaultsMeta ??= existingDefaults ? { ...existingDefaults } : {}
          defaultsMeta[propertyKey] = DEFAULT_TYPE_FLAG_SYNTHETIC
          hasDefaults = true
        } else if (jso[propertyKey] === defaultValue) {
          defaultsMeta ??= existingDefaults ? { ...existingDefaults } : {}
          if (!(existingDefaults !== undefined && Object.prototype.hasOwnProperty.call(existingDefaults, propertyKey))) {
            defaultsMeta[propertyKey] = DEFAULT_TYPE_FLAG_PURE
          }
          hasDefaults = true
        }
      }
      if (shallowJso === PLACE_HOLDER_JSO) {
        if (hasDefaults && options.defaultsFlag) {
          return {
            ...jso,
            [options.defaultsFlag]: defaultsMeta,
          }
        } else {
          return jso
        }
      }
      if (options.defaultsFlag) {
        shallowJso[options.defaultsFlag] = defaultsMeta
      }
      if (options.originsFlag && defaultsMeta) {
        const originsForDefaults = options.createOriginsForDefaults(origins)
        if (originsForDefaults) {
          let newOrigins: Record<PropertyKey, unknown> | undefined
          for (const key in defaultsMeta) {
            if (defaultsMeta[key] === DEFAULT_TYPE_FLAG_SYNTHETIC) {
              newOrigins ??= { ...(resolveOriginsMetaRecord(shallowJso, options.originsFlag) ?? {}) }
              newOrigins[key] = originsForDefaults
            }
          }
          if (newOrigins) {
            setJsoProperty(shallowJso, options.originsFlag, newOrigins)
          }
        }
      }
      return shallowJso
    },
    backward: (jso, ctx) => {
      const { path, options } = ctx
      if (!isObject(jso) || isArray(jso)) {
        return
      }
      if (isBroken(jso)) {
        return
      }
      if (options.defaultsFlag) {
        delete jso[options.defaultsFlag]
      }
      const candidates = mapEntries
        .flatMap(([key, defaultValueOrFunction]) => {
          if (!(key in jso)) {
            return []
          }
          
          // Calculate the default value - either static or dynamic
          const defaultValue = resolveDefaultValue(defaultValueOrFunction, jso as Record<string, any>, ctx)
          
          // Skip if dynamic function returns undefined (no default for this case)
          if (defaultValue === undefined) {
            return []
          }
          
          return [{ value: jso[key], key, defaultValue }]
        })
        .filter(({ defaultValue, value }) => defaultValue === value)
        .filter(({ key, value }) => !options.skip || (!options.skip(value, [...path, key])))
      candidates
        .reverse()
        .forEach(({ key: propertyKey }) => {
          delete jso[propertyKey]
        })
      cleanSeveralOrigins(jso, candidates.map(value => value.key), options.originsFlag)
    },
  }
}

