import {
  CloneState,
  CrawlParams,
  isObject,
  JSON_ROOT_KEY,
  SyncCloneHook,
  syncCrawl,
} from '@netcracker/qubership-apihub-json-crawl'
import { isSyntheticEmptySchemaAnyOf, markSyntheticEmptySchemaAnyOf } from './unifies/meta-types'

export const TRIGGER_ALL_OF = 1
export const TRIGGER_REF = 2
export const TRIGGER_ONE_OF = 4
export const TRIGGER_ANY_OF = 8
export const TRIGGER_TRAITS = 16

export const MERGE_TRIGGER_MASK = TRIGGER_ALL_OF | TRIGGER_REF
export const MERGE_AND_LIFT_TRIGGER_MASK = TRIGGER_ALL_OF | TRIGGER_REF | TRIGGER_ONE_OF | TRIGGER_ANY_OF
export const TRAITS_TRIGGER_MASK = TRIGGER_TRAITS

export interface InPlaceCycleHooks<T extends {} = {}, R extends {} = {}> {
  readonly enterHook: SyncCloneHook<T, R>
  readonly postTransformHook: SyncCloneHook<T, R>
  readonly processed: Map<unknown, unknown>
}

export function createInPlaceCycleHooks<T extends {} = {}, R extends {} = {}>(): InPlaceCycleHooks<T, R> {
  const processed = new Map<unknown, unknown>()
  let lastEntered: unknown

  const enterHook: SyncCloneHook<T, R> = ({ key, value, state }) => {
    lastEntered = value
    if (!isObject(value)) {
      return { value }
    }
    const safeKey = key ?? JSON_ROOT_KEY
    const node = state.node
    if (processed.has(value)) {
      const existing = processed.get(value)
      if (node[safeKey] !== existing) {
        node[safeKey] = existing
      }
      return { done: true, value: existing }
    }
    return {
      value,
      afterHooksHook: () => {
        const finalValue = node[safeKey]
        processed.set(value, finalValue)
        if (isObject(finalValue) && finalValue !== value) {
          processed.set(finalValue, finalValue)
        }
      },
    }
  }

  const postTransformHook: SyncCloneHook<T, R> = ({ key, value, state }) => {
    if (!isObject(value)) {
      return { value }
    }
    const safeKey = key ?? JSON_ROOT_KEY
    const node = state.node
    if (processed.has(value)) {
      const existing = processed.get(value)
      if (node[safeKey] !== existing) {
        node[safeKey] = existing
      }
      return { done: true, value: existing }
    }
    if (value === lastEntered) {
      return
    }
    return {
      value,
      afterHooksHook: () => {
        const finalValue = node[safeKey]
        processed.set(value, finalValue)
        if (isObject(finalValue) && finalValue !== value) {
          processed.set(finalValue, finalValue)
        }
      },
    }
  }

  return { enterHook, postTransformHook, processed }
}

function createInPlaceCommitHook<T extends {}, R extends {} = {}>(
  processed?: Map<unknown, unknown>,
): SyncCloneHook<T, R> {
  const inPlaceCommitHook: SyncCloneHook<T, R> = ({ value, path, key, state }) => {
    const safeKey = path.length ? key : JSON_ROOT_KEY
    if (!isObject(value)) {
      if (state.node[safeKey] !== value) {
        state.node[safeKey] = value
      }
      return { value }
    }
    // A hook running after postTransformHook (such as liftCombiners) can return a cached
    // object that is already live in the output graph. Shallow-copy it so its children still
    // bind through the cycle hook instead of collapsing the wrapper node into a direct self-edge.
    const target = processed?.has(value)
      ? (Array.isArray(value) ? [...value] : { ...value })
      : value
    if (target !== value && Array.isArray(target) && isSyntheticEmptySchemaAnyOf(value)) {
      markSyntheticEmptySchemaAnyOf(target)
    }
    if (state.node[safeKey] !== target) {
      state.node[safeKey] = target
    }
    return { value: target, state: { ...state, node: target } }
  }
  return inPlaceCommitHook
}

export function syncTransformInPlace<T extends {} = {}, R extends {} = {}>(
  data: unknown,
  hooks: SyncCloneHook<T, R> | SyncCloneHook<T, R>[] = [],
  params: CrawlParams<T, R> = {},
  processed?: Map<unknown, unknown>,
): unknown {
  const hookList = Array.isArray(hooks) ? hooks : [hooks]
  const root: { [JSON_ROOT_KEY]: unknown } = { [JSON_ROOT_KEY]: data }
  const crawlParams: CrawlParams<CloneState<T>, R> = {
    state: { ...(params.state ?? {} as T), root, node: root },
    ...(params.rules ? { rules: params.rules } : {}),
  }

  syncCrawl<CloneState<T>, R>(data, [...hookList, createInPlaceCommitHook<T, R>(processed)], crawlParams)

  return root[JSON_ROOT_KEY]
}

export function shrinkTrailingArrayHoles(array: unknown[]): void {
  while (array.length > 0 && !Object.prototype.hasOwnProperty.call(array, array.length - 1)) {
    array.length--
  }
}

export function deleteInPlaceProperty(
  node: Record<PropertyKey, unknown>,
  key: PropertyKey,
): void {
  if (key === JSON_ROOT_KEY) {
    node[key] = undefined
    return
  }
  delete node[key]
  if (Array.isArray(node)) {
    shrinkTrailingArrayHoles(node)
  }
}
