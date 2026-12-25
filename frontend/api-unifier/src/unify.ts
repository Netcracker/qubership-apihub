import {
  DEFAULT_OPTION_ALLOW_NOT_VALID_SYNTHETIC_CHANGES,
  DEFAULT_OPTION_LIFT_COMBINERS,
  DEFAULT_OPTION_MERGE_ALL_OF,
  DEFAULT_OPTION_ORIGINS_ALREADY_DEFINED,
  DEFAULT_OPTION_REMOVE_REDUNDANT_CONSTRAINTS,
  DEFAULT_OPTION_ORIGINS_FOR_DEFAULTS,
  DEFAULT_OPTION_RESOLVE_REF,
  DeUnifyOptions,
  InternalDeUnifyOptions,
  InternalUnifyOptions,
  LiftCombinersOptions,
  MutationFunction,
  NormalizationRule,
  ResolveOptions,
  TransformFunction,
  UnifyContext,
  UnifyFunction,
  UnifyOptions,
  UnifyState,
  UnifySyncCloneHook,
} from './types'
import { isArray, isObject, JSON_ROOT_KEY, syncClone } from '@netcracker/qubership-apihub-json-crawl'
import { resolveSpec, SPEC_TYPE_ASYNCAPI_3, SPEC_TYPE_GRAPH_API, SpecType } from './spec-type'
import { createCycledJsoHandlerHook } from './cycle-jso'
import { createIgnoreSymbolsHook } from './ignore-symbols'
import { createInPlaceCycleHooks, syncTransformInPlace } from './in-place-crawl'
import { RULES } from './rules'
import { createEvaluationCacheService, createPropertySpreadWithCacheService } from './cache'
import {
  createNativeMetaDefinitions,
  createNativeMetaDefinitionsForDeUnify,
  createSyntheticMetaDefinitions,
  isSyntheticEmptySchemaAnyOf,
  markSyntheticEmptySchemaAnyOf,
} from './unifies/meta-types'
import { createSelfOriginsCloneHook } from './origins'
import { JSON_SCHEMA_PROPERTY_ALL_OF } from './rules/jsonschema.const'
import { determineSpecTypeFamily } from './utils'

function toForwardMutationFunction(value: UnifyFunction): TransformFunction {
  return typeof value === 'function' ? value : value.forward
}

function toBackwardMutationFunction(value: UnifyFunction): MutationFunction | undefined {
  return typeof value === 'function' ? undefined : value.backward
}

/**
 * Validates `override` for detected `specType`.
 *
 * Rules:
 * - Override is allowed only within the same spec family (as determined by `specTypeFamily()`),
 *   e.g. OpenAPI 3.0 ↔ 3.1, or JSON Schema drafts (04/06/07).
 * - Some spec types are not overridable and will always throw: AsyncAPI and GraphAPI.
 */
function resolveDeUnifySpecType(specType: SpecType, override?: SpecType): SpecType {
  if (!override || override === specType) {
    return specType
  }

  if (specType === SPEC_TYPE_ASYNCAPI_3 || specType === SPEC_TYPE_GRAPH_API) {
    throw new Error(`Spec type '${specType}' cannot be redefined (requested '${override}').`)
  }

  const detectedFamily = determineSpecTypeFamily(specType)
  const overrideFamily = determineSpecTypeFamily(override)
  if (detectedFamily !== overrideFamily) {
    throw new Error(`Spec type '${specType}' can only be redefined within the same family (requested '${override}').`)
  }

  return override
}

const createUnifyHook = (options: InternalUnifyOptions, mandatoryOnly: boolean, inPlace: boolean): UnifySyncCloneHook => {
  const unifyHook: UnifySyncCloneHook = ({ key, path, value, rules, state }) => {
    const safeKey = key ?? JSON_ROOT_KEY
    if (state.ignoreTreeUnderSymbols) {
      return { value }
    }
    if (typeof safeKey === 'symbol') {
      return { value, state: { ...state, ignoreTreeUnderSymbols: true } } //set state to ignore next work
    }
    if (!rules) {
      return isObject(value) ? { value, state: { ...state, parentValue: value } } : { value }
    }
    const { unify, mandatoryUnify } = rules
    const activeUnify = mandatoryOnly ? mandatoryUnify : unify
    if (!activeUnify) {
      return isObject(value) ? { value, state: { ...state, parentValue: value } } : { value }
    }
    if (isArray(activeUnify)) {
      if (activeUnify.length === 0) {
        return isObject(value) ? { value, state: { ...state, parentValue: value } } : { value }
      }
      try {
        const context: UnifyContext<InternalUnifyOptions> = {
          origins: state.selfOriginResolver(key),
          options,
          path,
          parentValue: state.parentValue,
        }
        let unifiedValue = value
        for (let i = 0; i < activeUnify.length; i++) {
          unifiedValue = toForwardMutationFunction(activeUnify[i])(unifiedValue, context)
        }
        return isObject(unifiedValue)
          ? { value: unifiedValue, state: { ...state, parentValue: value } }
          : { value: unifiedValue }
      } catch (e) {
        options.onUnifyError?.(`Value under '${safeKey}' fail to unify`, path, value, e)
        if (inPlace) {
          if (safeKey === JSON_ROOT_KEY) {
            state.node[safeKey] = undefined
          } else {
            delete state.node[safeKey]
          }
        }
        return { done: true }
      }
    }
    try {
      const context: UnifyContext<InternalUnifyOptions> = {
        origins: state.selfOriginResolver(key),
        options,
        path,
        parentValue: state.parentValue,
      }
      const unifiedValue = toForwardMutationFunction(activeUnify)(value, context)
      return isObject(unifiedValue)
        ? { value: unifiedValue, state: { ...state, parentValue: value } }
        : { value: unifiedValue }
    } catch (e) {
      options.onUnifyError?.(`Value under '${safeKey}' fail to unify`, path, value, e)
      if (inPlace) {
        if (safeKey === JSON_ROOT_KEY) {
          state.node[safeKey] = undefined
        } else {
          delete state.node[safeKey]
        }
      }
      return { done: true }
    }
  }
  return unifyHook
}

function hasBackwardUnify(activeUnify: UnifyFunction | UnifyFunction[]): boolean {
  if (!isArray(activeUnify)) {
    return typeof activeUnify !== 'function' && activeUnify.backward !== undefined
  }
  for (let i = 0; i < activeUnify.length; i++) {
    const fn = activeUnify[i]
    if (typeof fn !== 'function' && fn.backward !== undefined) {
      return true
    }
  }
  return false
}

const createDeUnifyHook: (options: InternalDeUnifyOptions, mandatoryOnly: boolean) => UnifySyncCloneHook = (options, mandatoryOnly) => {
  const deUnifyHook: UnifySyncCloneHook = ({ key, path, value, rules, state }) => {
    const safeKey = key ?? JSON_ROOT_KEY
    if (!rules) {
      return isObject(value) ? { value, state: { ...state, parentValue: value } } : { value }
    }
    const { unify, mandatoryUnify } = rules
    const activeUnify = mandatoryOnly ? mandatoryUnify : unify
    if (!activeUnify || !hasBackwardUnify(activeUnify)) {
      return isObject(value) ? { value, state: { ...state, parentValue: value } } : { value }
    }
    return {
      value: value,
      exitHook: () => {
        try {
          const parentValue = state.parentValue
          const context: UnifyContext<InternalDeUnifyOptions> = {
            origins: state.selfOriginResolver(key),
            options,
            path,
            parentValue,
          }
          const copiedValue = state.node[safeKey]
          if (isArray(activeUnify)) {
            for (let i = activeUnify.length - 1; i >= 0; i--) {
              const backward = toBackwardMutationFunction(activeUnify[i])
              backward?.(copiedValue, context)
            }
          } else {
            toBackwardMutationFunction(activeUnify)?.(copiedValue, context)
          }
        } catch (e) {
          options.onUnifyError?.(`Value under '${safeKey.toString()}' fail to deunify`, path, value, e)
        }
      },
      state: isObject(value) ? { ...state, parentValue: value } : state,
    }
  }
  return deUnifyHook
}

const createPropagateSyntheticAnyOfHook = (): UnifySyncCloneHook =>
  ({ key, value, state }) => {
    if (!isSyntheticEmptySchemaAnyOf(value)) {
      return
    }
    const safeKey = key ?? JSON_ROOT_KEY
    return {
      value,
      afterHooksHook: () => {
        const cloned = state.node[safeKey]
        if (isArray(cloned)) {
          markSyntheticEmptySchemaAnyOf(cloned)
        }
      },
    }
  }

export const unify = (value: unknown, options?: UnifyOptions & LiftCombinersOptions & ResolveOptions) => {
  return unifyImpl(value, false, false, options)
}

export const unifyInPlace = (value: unknown, options?: UnifyOptions & LiftCombinersOptions & ResolveOptions) => {
  return unifyImpl(value, false, true, options)
}

export const cleanUpSynthetic = (value: unknown, options?: UnifyOptions & LiftCombinersOptions & ResolveOptions) => {
  return unifyImpl(value, true, false, options)
}

export const cleanUpSyntheticInPlace = (value: unknown, options?: UnifyOptions & LiftCombinersOptions & ResolveOptions) => {
  return unifyImpl(value, true, true, options)
}

const unifyImpl = (
  value: unknown,
  mandatoryOnly: boolean,
  inPlace: boolean,
  options?: UnifyOptions & LiftCombinersOptions & ResolveOptions,
) => {
  const spec = resolveSpec(value)
  const source = options?.source ?? value
  const internalOptions = {
    resolveRef: DEFAULT_OPTION_RESOLVE_REF,
    originsAlreadyDefined: DEFAULT_OPTION_ORIGINS_ALREADY_DEFINED,
    mergeAllOf: DEFAULT_OPTION_MERGE_ALL_OF,
    liftCombiners: DEFAULT_OPTION_LIFT_COMBINERS,
    allowNotValidSyntheticChanges: DEFAULT_OPTION_ALLOW_NOT_VALID_SYNTHETIC_CHANGES,
    removeRedundantConstraints: DEFAULT_OPTION_REMOVE_REDUNDANT_CONSTRAINTS,
    createOriginsForDefaults: (() => DEFAULT_OPTION_ORIGINS_FOR_DEFAULTS),
    ...options,
    source,
    evaluationCacheService: createEvaluationCacheService(),
    spreadAllOfCache: createPropertySpreadWithCacheService(JSON_SCHEMA_PROPERTY_ALL_OF),
    syntheticMetaDefinitions: createSyntheticMetaDefinitions(spec.type, options?.originsFlag),
    nativeMetaDefinitions: createNativeMetaDefinitions(spec.type, options?.originsFlag),
    ignoreSymbols: new Set([
      ...(options?.originsFlag ? [options.originsFlag] : []),
      ...(options?.inlineRefsFlag ? [options.inlineRefsFlag] : []),
      ...(options?.syntheticTitleFlag ? [options.syntheticTitleFlag] : []),
      ...(options?.defaultsFlag ? [options.defaultsFlag] : []),
      ...(options?.syntheticAllOfFlag ? [options.syntheticAllOfFlag] : []),
      ...(options?.ignoreSymbols ? options.ignoreSymbols : []),
    ]),
  } satisfies InternalUnifyOptions
  const ignoreSymbolsHook = internalOptions.ignoreSymbols.size > 0
    ? [createIgnoreSymbolsHook<UnifyState, NormalizationRule>(internalOptions.ignoreSymbols)]
    : []
  const selfOriginsHook = internalOptions.originsFlag
    ? [createSelfOriginsCloneHook<UnifyState, NormalizationRule>(internalOptions.originsFlag)]
    : []
  const crawlParams = {
    rules: RULES[spec.type] || {},
    state: {
      parentValue: undefined,
      ignoreTreeUnderSymbols: false,
      selfOriginResolver: () => [],
    },
  }
  if (inPlace) {
    const { enterHook, postTransformHook } = createInPlaceCycleHooks<UnifyState, NormalizationRule>()
    return syncTransformInPlace(
      value,
      [
        ...ignoreSymbolsHook,
        enterHook,
        createUnifyHook(internalOptions, mandatoryOnly, true),
        postTransformHook,
        ...selfOriginsHook,
      ],
      crawlParams,
    )
  }
  const cycledJsoHandlerHook = createCycledJsoHandlerHook<UnifyState, NormalizationRule>()
  return syncClone(
    value,
    [
      ...ignoreSymbolsHook,
      cycledJsoHandlerHook,
      createUnifyHook(internalOptions, mandatoryOnly, false),
      cycledJsoHandlerHook,
      createPropagateSyntheticAnyOfHook(),
      ...selfOriginsHook,
    ],
    crawlParams,
  )
}

export const deUnify = (value: unknown, options?: DeUnifyOptions & LiftCombinersOptions & ResolveOptions) => {
  return deUnifyImpl(value, false, options)
}

export const deCleanUpSynthetic = (value: unknown, options?: DeUnifyOptions & LiftCombinersOptions & ResolveOptions) => {
  return deUnifyImpl(value, true, options)
}

const deUnifyImpl = (value: unknown, mandatoryOnly: boolean, options?: DeUnifyOptions & LiftCombinersOptions & ResolveOptions) => {
  const spec = resolveSpec(value)
  const source = options?.source ?? value
  const specType = resolveDeUnifySpecType(spec.type, options?.forceRulesForSpecVersion)

  const internalOptions = {
    resolveRef: DEFAULT_OPTION_RESOLVE_REF,
    originsAlreadyDefined: DEFAULT_OPTION_ORIGINS_ALREADY_DEFINED,
    mergeAllOf: DEFAULT_OPTION_MERGE_ALL_OF,
    liftCombiners: DEFAULT_OPTION_LIFT_COMBINERS,
    allowNotValidSyntheticChanges: DEFAULT_OPTION_ALLOW_NOT_VALID_SYNTHETIC_CHANGES,
    removeRedundantConstraints: DEFAULT_OPTION_REMOVE_REDUNDANT_CONSTRAINTS,
    createOriginsForDefaults: (() => DEFAULT_OPTION_ORIGINS_FOR_DEFAULTS),
    ...options,
    source,
    evaluationCacheService: createEvaluationCacheService(),
    spreadAllOfCache: createPropertySpreadWithCacheService(JSON_SCHEMA_PROPERTY_ALL_OF),
    syntheticMetaDefinitions: createSyntheticMetaDefinitions(specType, options?.originsFlag),
    nativeMetaDefinitions: createNativeMetaDefinitionsForDeUnify(specType, options?.originsFlag),
    ignoreSymbols: new Set([
      ...(options?.originsFlag ? [options.originsFlag] : []),
      ...(options?.inlineRefsFlag ? [options.inlineRefsFlag] : []),
      ...(options?.syntheticTitleFlag ? [options.syntheticTitleFlag] : []),
      ...(options?.defaultsFlag ? [options.defaultsFlag] : []),
      ...(options?.syntheticAllOfFlag ? [options.syntheticAllOfFlag] : []),
      ...(options?.ignoreSymbols ? options.ignoreSymbols : []),
    ]),
  } satisfies InternalUnifyOptions
  const ignoreSymbolsHook = internalOptions.ignoreSymbols.size > 0
    ? [createIgnoreSymbolsHook<UnifyState, NormalizationRule>(internalOptions.ignoreSymbols)]
    : []
  const selfOriginsHook = internalOptions.originsFlag
    ? [createSelfOriginsCloneHook<UnifyState, NormalizationRule>(internalOptions.originsFlag)]
    : []
  const crawlParams = {
    rules: RULES[specType] || {},
    state: {
      parentValue: undefined,
      ignoreTreeUnderSymbols: false,
      selfOriginResolver: () => [],
    },
  }
  if (options?.mutateInPlace) {
    const { enterHook } = createInPlaceCycleHooks<UnifyState, NormalizationRule>()
    return syncTransformInPlace(
      value,
      [
        ...ignoreSymbolsHook,
        enterHook,
        createDeUnifyHook(internalOptions, mandatoryOnly),
        ...selfOriginsHook,
      ],
      crawlParams,
    )
  }
  const cycledJsoHandlerHook = createCycledJsoHandlerHook<UnifyState, NormalizationRule>()
  return syncClone(
    value,
    [
      ...ignoreSymbolsHook,
      cycledJsoHandlerHook,
      createPropagateSyntheticAnyOfHook(),
      createDeUnifyHook(internalOptions, mandatoryOnly),
      cycledJsoHandlerHook,
      ...selfOriginsHook,
    ],
    crawlParams,
  )
}
