import {
  InternalValidationOptions,
  NormalizationRule,
  ResolveOptions,
  ValidateFunction,
  ValidateOptions,
  ValidateState,
  ValidateSyncCloneHook,
} from './types'
import { isArray, isObject, JSON_ROOT_KEY, syncClone, syncCrawl } from '@netcracker/qubership-apihub-json-crawl'
import { resolveSpec, SPEC_TYPE_OPEN_API_30 } from './spec-type'
import { createCycledJsoHandlerHook } from './cycle-jso'
import { createIgnoreSymbolsHook } from './ignore-symbols'
import {
  shrinkTrailingArrayHoles,
  TRIGGER_ALL_OF,
  TRIGGER_ANY_OF,
  TRIGGER_ONE_OF,
  TRIGGER_REF,
  TRIGGER_TRAITS,
} from './in-place-crawl'
import { RULES } from './rules'
import { cleanSeveralOrigins } from './origins'
import { OPEN_API_PROPERTY_COMPONENTS, OPEN_API_PROPERTY_PATH_ITEMS } from './rules/openapi.const'
import {
  JSON_SCHEMA_PROPERTY_ALL_OF,
  JSON_SCHEMA_PROPERTY_ANY_OF,
  JSON_SCHEMA_PROPERTY_ONE_OF,
  JSON_SCHEMA_PROPERTY_REF,
} from './rules/jsonschema.const'
import { ASYNCAPI_PROPERTY_TRAITS } from './rules/asyncapi.const'

/**
 * Preprocesses an OpenAPI specification prior to reference resolution/origin definition.
 *
 * For OpenAPI 3.0 documents, `components.pathItems` is not a valid field (it was
 * added in OAS 3.1). Some tools may still emit it. To keep the input compliant,
 * deterministic, and to avoid misinterpreting invalid nodes as real API paths,
 * this function removes `components.pathItems` for OAS 3.0 and emits an optional
 * validation message via `options.onValidateError`.
 */
export function preValidate(source: unknown, options?: ValidateOptions & ResolveOptions): void {
  const spec = resolveSpec(source)
  if (spec.type !== SPEC_TYPE_OPEN_API_30 || !isObject(source)) {
    return
  }
  if (OPEN_API_PROPERTY_COMPONENTS in source && isObject(source.components)) {
    const components = source.components as Record<string, unknown>
    if (Reflect.deleteProperty(components, OPEN_API_PROPERTY_PATH_ITEMS)) {
      (options as ValidateOptions)?.onValidateError?.(`Invalid property 'components.pathItems' for OpenAPI 3.0. The property has been removed to maintain 3.0 compliance.`, ['components', 'pathItems'], 'pathItems')
    }
  }
}

function runValidators(validators: ValidateFunction | ValidateFunction[], value: unknown): boolean {
  if (!isArray(validators)) {
    return validators(value)
  }
  for (let i = 0; i < validators.length; i++) {
    if (!validators[i](value)) {
      return false
    }
  }
  return true
}

function createIgnoreSymbolsSet(options?: ValidateOptions & ResolveOptions): Set<symbol> {
  return new Set([
    ...(options?.originsFlag ? [options.originsFlag] : []),
    ...(options?.inlineRefsFlag ? [options.inlineRefsFlag] : []),
    ...(options?.syntheticTitleFlag ? [options.syntheticTitleFlag] : []),
    ...(options?.syntheticAllOfFlag ? [options.syntheticAllOfFlag] : []),
    ...(options?.firstReferenceKeyProperty ? [options.firstReferenceKeyProperty] : []),
    ...(options?.lastReferenceKeyProperty ? [options.lastReferenceKeyProperty] : []),
  ])
}

const createValidationHook: (options: InternalValidationOptions) => ValidateSyncCloneHook = (options) => {
  const validateHook: ValidateSyncCloneHook = ({ key, path, value, rules, state }) => {
    const safeKey = key ?? JSON_ROOT_KEY
    if (!rules) {
      options.onValidateError?.(`Key '${safeKey.toString()}' unexpected here`, path, value)
      state.propertiesToCleanup.push(key)
      return { done: true }
    }
    const { validate } = rules
    if (!validate) {
      options.onValidateError?.(`Key '${safeKey.toString()}' unexpected here`, path, value)
      state.propertiesToCleanup.push(key)
      return { done: true }
    }
    try {
      const valid = runValidators(validate, value)
      if (!valid) {
        options.onValidateError?.(`Value under '${safeKey.toString()}' excluded because doesn't match validation rule`, path, value)
        state.propertiesToCleanup.push(key)
        return { done: true }
      }
      const nestedPropertiesToCleanup: PropertyKey[] = []
      return {
        value,
        state: { ...state, propertiesToCleanup: nestedPropertiesToCleanup },
        exitHook: () => {
          const clone = state.node[key]
          if (isObject(clone)) {
            cleanSeveralOrigins(clone, nestedPropertiesToCleanup, options.originsFlag)
          }
        },
      }
    } catch (e) {
      options.onValidateError?.(`Value under '${safeKey.toString()}' fail to validate`, path, value, e)
      state.propertiesToCleanup.push(key)
      return { done: true }
    }
  }
  return validateHook
}

export const validate = (value: unknown, options?: ValidateOptions & ResolveOptions) => {
  const spec = resolveSpec(value)
  const internalOptions = {
    ...options,
    ignoreSymbols: createIgnoreSymbolsSet(options),
  } satisfies InternalValidationOptions
  const cycledJsoHandlerHook = createCycledJsoHandlerHook<ValidateState, NormalizationRule>()
  const ignoreSymbolsHook = internalOptions.ignoreSymbols.size > 0
    ? [createIgnoreSymbolsHook<ValidateState, NormalizationRule>(internalOptions.ignoreSymbols)]
    : []
  const propertiesToCleanup: PropertyKey[] = []
  const result = syncClone(value, [
    ...ignoreSymbolsHook,
    cycledJsoHandlerHook,
    createValidationHook(internalOptions),
  ], { rules: RULES[spec.type] || {}, state: { propertiesToCleanup } })
  if (isObject(result)) {
    cleanSeveralOrigins(result, propertiesToCleanup, internalOptions.originsFlag)
  }
  return result
}

interface ValidateInPlaceState {
  node: Record<PropertyKey, unknown>
  propertiesToCleanup: PropertyKey[]
}

export interface ValidateInPlaceResult {
  value: unknown
  triggers: number
}

export function validateInPlace(
  value: unknown,
  options?: ValidateOptions & ResolveOptions,
): ValidateInPlaceResult {
  const spec = resolveSpec(value)
  const ignoreSymbols = createIgnoreSymbolsSet(options)
  const root: { [JSON_ROOT_KEY]: unknown } = { [JSON_ROOT_KEY]: value }
  const rootPropertiesToCleanup: PropertyKey[] = []
  const objectResults = new Map<unknown, boolean>()
  let triggers = 0

  syncCrawl<ValidateInPlaceState, NormalizationRule>(
    value,
    ({ key, path, value: nodeValue, rules, state }) => {
      if (typeof key === 'symbol' && ignoreSymbols.has(key)) {
        return { done: true }
      }
      const safeKey = key ?? JSON_ROOT_KEY
      const valueIsObject = isObject(nodeValue)
      if (valueIsObject) {
        const previous = objectResults.get(nodeValue)
        if (previous !== undefined) {
          if (!previous) {
            state.node[safeKey] = undefined
          }
          return { done: true }
        }
      }

      const reject = (message: string, cause?: unknown) => {
        options?.onValidateError?.(message, path, nodeValue, cause)
        if (valueIsObject) {
          objectResults.set(nodeValue, false)
        }
        if (path.length === 0) {
          root[JSON_ROOT_KEY] = undefined
        } else {
          delete state.node[key]
          state.propertiesToCleanup.push(key)
        }
        return { done: true as const }
      }

      if (!rules || !rules.validate) {
        return reject(`Key '${safeKey.toString()}' unexpected here`)
      }

      try {
        if (!runValidators(rules.validate, nodeValue)) {
          return reject(`Value under '${safeKey.toString()}' excluded because doesn't match validation rule`)
        }
      } catch (e) {
        return reject(`Value under '${safeKey.toString()}' fail to validate`, e)
      }

      if (!valueIsObject) {
        return { done: true }
      }

      objectResults.set(nodeValue, true)
      if (!isArray(nodeValue)) {
        if (JSON_SCHEMA_PROPERTY_ALL_OF in nodeValue) { triggers |= TRIGGER_ALL_OF }
        if (JSON_SCHEMA_PROPERTY_REF in nodeValue) { triggers |= TRIGGER_REF }
        if (JSON_SCHEMA_PROPERTY_ONE_OF in nodeValue) { triggers |= TRIGGER_ONE_OF }
        if (JSON_SCHEMA_PROPERTY_ANY_OF in nodeValue) { triggers |= TRIGGER_ANY_OF }
        if (ASYNCAPI_PROPERTY_TRAITS in nodeValue) { triggers |= TRIGGER_TRAITS }
      }

      const nestedPropertiesToCleanup: PropertyKey[] = []
      return {
        value: nodeValue,
        state: {
          node: nodeValue as Record<PropertyKey, unknown>,
          propertiesToCleanup: nestedPropertiesToCleanup,
        },
        exitHook: () => {
          if (nestedPropertiesToCleanup.length > 0) {
            cleanSeveralOrigins(nodeValue, nestedPropertiesToCleanup, options?.originsFlag)
            if (isArray(nodeValue)) {
              shrinkTrailingArrayHoles(nodeValue)
            }
          }
        },
      }
    },
    {
      rules: RULES[spec.type] || {},
      state: { node: root, propertiesToCleanup: rootPropertiesToCleanup },
    },
  )

  const result = root[JSON_ROOT_KEY]
  if (isObject(result) && rootPropertiesToCleanup.length > 0) {
    cleanSeveralOrigins(result, rootPropertiesToCleanup, options?.originsFlag)
  }
  return { value: result, triggers }
}
