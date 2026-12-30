import { isObject, syncClone } from '@netcracker/qubership-apihub-json-crawl'

import {
  DEFAULT_OPTION_ALLOW_NOT_VALID_SYNTHETIC_CHANGES,
  DEFAULT_OPTION_LIFT_COMBINERS,
  DEFAULT_OPTION_MERGE_ALL_OF,
  DEFAULT_OPTION_MERGE_TRAITS,
  DEFAULT_OPTION_ORIGINS_ALREADY_DEFINED,
  DEFAULT_OPTION_RESOLVE_REF,
  DEFAULT_OPTION_UNIFY,
  DEFAULT_OPTION_VALIDATE,
  DenormalizeOptions,
  NormalizeOptions,
} from './types'
import { deDefineOriginsAndResolvedRefSymbols, defineOriginsAndResolveRef } from './define-origins-and-resolve-ref'
import { defineDdlApiOrigins } from './define-ddlapi-origins'
import { isDdlApi } from './spec-type'
import { preValidate, validate, validateInPlace } from './validate'
import { mergeTraits, mergeTraitsInPlace } from './merge-traits'
import { merge } from './merge'
import {
  cleanUpSynthetic,
  cleanUpSyntheticInPlace,
  deCleanUpSynthetic,
  deUnify,
  unifyInPlace,
} from './unify'
import { deHash, hash } from './hash'
import { removeOasExtensions, removeOasExtensionsInPlace } from './remove-oas-extensions'
import { createCycledJsoHandlerHook } from './cycle-jso'
import { createIgnoreSymbolsHook } from './ignore-symbols'

export const normalize = (value: unknown, options: NormalizeOptions = {}) => {
  const optionsWithDefaults = createOptionsWithDefaults(options)
  let spec = value
  let ownedClone = false
  let detectedTriggers: number | undefined

  if (optionsWithDefaults.validate) { preValidate(spec, options) }
  if (optionsWithDefaults.resolveRef || (!optionsWithDefaults.originsAlreadyDefined && optionsWithDefaults.originsFlag)) {
    // ddlapi uses a dedicated model-aware origins walk; the JSON `$ref`/origins path is
    // untouched for every other family. Dispatch on the `ddlapi` stamp, NOT on a
    // successful resolveSpec: a stamped-but-unsupported version (e.g. 2.0.0) must still take
    // the ddlapi origins stage; version rejection is the job of validate/unify/hash.
    spec = isDdlApi(spec)
      ? defineDdlApiOrigins(spec, optionsWithDefaults)
      : defineOriginsAndResolveRef(spec, optionsWithDefaults)
    ownedClone = true
  }
  if (optionsWithDefaults.validate) {
    if (ownedClone) {
      const validated = validateInPlace(spec, optionsWithDefaults)
      spec = validated.value
      detectedTriggers = validated.triggers
    } else {
      spec = validate(spec, optionsWithDefaults)
      ownedClone = true
    }
  }
  if (optionsWithDefaults.mergeAllOf) {
    // Clone during merge when triggers exist so schemas reached both directly and via allOf
    // do not read nodes mutated by the same pass.
    const merged = merge(spec, optionsWithDefaults, detectedTriggers)
    if (merged !== spec) {
      ownedClone = true
    }
    spec = merged
  }

  // we should really merge traits before mergeAllOf, since mergeAllOf changes structure
  // of the specification and could disrupt desired result of traits merging
  // but in order to do it, we should first get rid of the synthetic allOfs (synthetic titles, description overrides, etc.)
  // for now mergeAllOf at least allows to get rid of synthetic titles allOf before traits merge
  if (optionsWithDefaults.mergeTraits) {
    if (ownedClone) {
      spec = mergeTraitsInPlace(spec, optionsWithDefaults, detectedTriggers)
    } else {
      const mergedTraits = mergeTraits(spec, optionsWithDefaults)
      if (mergedTraits !== spec) {
        ownedClone = true
      }
      spec = mergedTraits
    }
  }
  if (optionsWithDefaults.unify) {
    if (!ownedClone) {
      spec = cloneForNormalize(spec, optionsWithDefaults)
      ownedClone = true
    }
    spec = unifyInPlace(spec, optionsWithDefaults)
  }
  if (optionsWithDefaults.mergeAllOf && !optionsWithDefaults.unify && !optionsWithDefaults.allowNotValidSyntheticChanges) {
    if (ownedClone) {
      spec = cleanUpSyntheticInPlace(spec, optionsWithDefaults)
    } else {
      spec = cleanUpSynthetic(spec, optionsWithDefaults)
      ownedClone = true
    }
  }
  if (optionsWithDefaults.removeOasExtensions) {
    if (ownedClone) {
      spec = removeOasExtensionsInPlace(spec, optionsWithDefaults)
    } else {
      const cleaned = removeOasExtensions(spec, optionsWithDefaults)
      if (cleaned !== spec) {
        ownedClone = true
      }
      spec = cleaned
    }
  }
  if (optionsWithDefaults.hashFlag) {
    if (!ownedClone) {
      spec = cloneForNormalize(spec, optionsWithDefaults)
      ownedClone = true
    }
    spec = hash(spec, optionsWithDefaults)
  }
  return spec
}

export const denormalize = (value: unknown, options: DenormalizeOptions = {}) => {
  const optionsWithDefaults = createOptionsWithDefaults(options)
  let spec = value
  if (optionsWithDefaults.hashFlag) { spec = deHash(spec, optionsWithDefaults) }
  if (optionsWithDefaults.mergeAllOf && !optionsWithDefaults.unify && !optionsWithDefaults.allowNotValidSyntheticChanges) { spec = deCleanUpSynthetic(spec, optionsWithDefaults) }
  if (optionsWithDefaults.unify) { spec = deUnify(spec, optionsWithDefaults) }
  //if in future we found way to denormalize following operation it should be in this order
  // if (shouldMergeAllOf) {spec = merge(spec, options)}
  // if (shouldValidate) {spec = validate(spec, options)}
  if (optionsWithDefaults.resolveRef || (!optionsWithDefaults.originsAlreadyDefined && optionsWithDefaults.originsFlag)) { spec = deDefineOriginsAndResolvedRefSymbols(spec, optionsWithDefaults) }
  return spec
}

type OptionsWithDefaults<O extends NormalizeOptions> = O & {
  resolveRef: boolean,
  validate: boolean,
  mergeTraits: boolean,
  mergeAllOf: boolean,
  liftCombiners: boolean,
  unify: boolean,
  allowNotValidSyntheticChanges: boolean,
  originsAlreadyDefined: boolean,
}

function createOptionsWithDefaults<O extends NormalizeOptions>(options: O): OptionsWithDefaults<O> {
  return {
    resolveRef: DEFAULT_OPTION_RESOLVE_REF,
    validate: DEFAULT_OPTION_VALIDATE,
    mergeTraits: DEFAULT_OPTION_MERGE_TRAITS,
    mergeAllOf: DEFAULT_OPTION_MERGE_ALL_OF,
    unify: DEFAULT_OPTION_UNIFY,
    liftCombiners: DEFAULT_OPTION_LIFT_COMBINERS,
    allowNotValidSyntheticChanges: DEFAULT_OPTION_ALLOW_NOT_VALID_SYNTHETIC_CHANGES,
    originsAlreadyDefined: DEFAULT_OPTION_ORIGINS_ALREADY_DEFINED,
    ...options,
  }
}

function cloneForNormalize(value: unknown, options: NormalizeOptions): unknown {
  if (!isObject(value)) {
    return value
  }
  const ignoreSymbols = new Set<symbol>([
    ...(options.originsFlag ? [options.originsFlag] : []),
    ...(options.inlineRefsFlag ? [options.inlineRefsFlag] : []),
    ...(options.syntheticTitleFlag ? [options.syntheticTitleFlag] : []),
    ...(options.defaultsFlag ? [options.defaultsFlag] : []),
    ...(options.syntheticAllOfFlag ? [options.syntheticAllOfFlag] : []),
    ...(options.firstReferenceKeyProperty ? [options.firstReferenceKeyProperty] : []),
    ...(options.lastReferenceKeyProperty ? [options.lastReferenceKeyProperty] : []),
    ...(options.ignoreSymbols ?? []),
  ])
  const ignoreSymbolsHook = ignoreSymbols.size > 0
    ? [createIgnoreSymbolsHook(ignoreSymbols)]
    : []
  const cycledJsoHandlerHook = createCycledJsoHandlerHook()
  return syncClone(value, [...ignoreSymbolsHook, cycledJsoHandlerHook], { state: {} })
}
