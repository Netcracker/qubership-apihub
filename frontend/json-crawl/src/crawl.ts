import type { CrawlContext, CrawlHook, CrawlParams, CrawlRules, JsonPath, Runnable, SyncCrawlHook } from './types'
import { mergeRules } from './rules'
import { createRuleResolutionCache, resolveNodeRules, type RuleResolutionCache } from './rule-resolution'
import { anyArrayKeys, isArray, isObject } from './utils'

interface CrawlNode<T extends {}, R extends {}> {
  // node path
  path: JsonPath
  // node data
  data: Record<PropertyKey, any>

  // node keys
  keys: Array<PropertyKey>
  // current key
  keyIndex: number

  // node rules
  rules?: CrawlRules<R>

  // node state
  state: T
  // node onExit hooks 
  hooks?: Runnable[]
}

export const crawl = async <T extends {}, R extends {} = {}>(data: any, hooks: CrawlHook<T, R> | CrawlHook<T, R>[] | SyncCrawlHook<T, R> | SyncCrawlHook<T, R>[], params: CrawlParams<T, R> = {}): Promise<void> => {
  hooks = isArray(hooks) ? hooks : [hooks]
  const _rules = isArray(params.rules) ? mergeRules(params.rules) : params.rules
  let ruleCache: RuleResolutionCache | undefined

  const nodes: CrawlNode<T, R>[] = [{ data, state: params.state!, path: [], keys: [], keyIndex: -1, rules: _rules! }]
  while (nodes.length > 0) {
    const node = nodes[nodes.length - 1]

    if (node.keyIndex >= node.keys.length) {
      // execute exitHooks
      while (node.hooks?.length) { node.hooks.pop()!() }

      // move to parent node
      nodes.pop()
      continue
    }

    const key = node.keys[node.keyIndex++]

    let value: unknown = node.data
    let path: JsonPath = node.path
    let rules: CrawlRules<R> | undefined = _rules // root node
    if (nodes.length > 1) {
      value = node.data[key]
      path = [...node.path, key]
      if (node.rules) {
        ruleCache ??= createRuleResolutionCache()
        rules = resolveNodeRules(node.rules, key, path, value, ruleCache)
      } else {
        rules = undefined
      }
    }

    let context: CrawlContext<T, R> | null = { value, path, key, state: node.state, rules }
    const afterHooksHooks: Runnable[] = []
    const exitHooks: Runnable[] = []

    // execute hooks
    for (const hook of hooks) {
      if (!hook || typeof hook !== 'function') { continue }
      const response = await hook(context)
      if (!response) { continue }
      if (response.terminate) { return }
      if (response.exitHook) { exitHooks.push(response.exitHook) }
      if (response.afterHooksHook) { afterHooksHooks.push(response.afterHooksHook) }
      if (response.done) {
        context = null
        break
      }
      const hasValue: boolean = 'value' in response && response.value !== context.value
      const hasState: boolean = 'state' in response && response.state !== context.state
      const hasRules: boolean = 'rules' in response && response.rules !== context.rules
      if (hasValue || hasState || hasRules) {
        context = {
          value: hasValue ? response.value : context.value,
          path: path,
          key: key,
          state: hasState ? (response.state as T) : context.state,
          rules: hasRules ? response.rules : context.rules,
        }
      }
    }
    while (afterHooksHooks.length) { afterHooksHooks.pop()!() }

    // crawl result value
    if (context && isObject(context.value)) {
      const keys = isArray(context.value) ? anyArrayKeys(context.value) : Reflect.ownKeys(context.value)
      nodes.push({
        hooks: exitHooks,
        state: context.state,
        data: context.value,
        path,
        keys,
        keyIndex: 0,
        rules: context.rules,
      })
    } else {
      // execute exitHooks
      while (exitHooks.length) { exitHooks.pop()!() }
    }
  }
}

export const syncCrawl = <T extends {}, R extends {} = {}>(
  data: any,
  hooks: SyncCrawlHook<T, R> | SyncCrawlHook<T, R>[],
  params: CrawlParams<T, R> = {},
  skipRootLevel: boolean = false,
): void => {
  const rawHooks = isArray(hooks) ? hooks : [hooks]
  const activeHooks: SyncCrawlHook<T, R>[] = []
  for (let i = 0; i < rawHooks.length; i++) {
    const h = rawHooks[i]
    if (typeof h === 'function') {
      activeHooks.push(h)
    }
  }
  const hooksLen = activeHooks.length
  const _rules = isArray(params.rules) ? mergeRules(params.rules) : params.rules
  let ruleCache: RuleResolutionCache | undefined

  const nodes: CrawlNode<T, R>[] = []
  // default mode (no skip root level) OR data is not an object
  if (!skipRootLevel || data && typeof data !== 'object') {
    nodes.push({ data, state: params.state!, path: [], keys: [], keyIndex: -1, rules: _rules! })
    // skip root level mode AND data is an object
  } else {
    const keys = isArray(data) ? anyArrayKeys(data) : Reflect.ownKeys(data)
    nodes.push({ data, state: params.state!, path: [], keys, keyIndex: 0, rules: _rules! })
  }

  while (nodes.length > 0) {
    const node = nodes[nodes.length - 1]

    if (node.keyIndex >= node.keys.length) {
      // execute exitHooks
      const nodeHooks = node.hooks
      if (nodeHooks) {
        while (nodeHooks.length) { nodeHooks.pop()!() }
      }

      // move to parent node
      nodes.pop()
      continue
    }

    const key = node.keys[node.keyIndex++]

    let value: unknown = node.data
    let path: JsonPath = node.path
    let rules: CrawlRules<R> | undefined = _rules // root node
    if (key !== undefined) {
      value = node.data[key]
      path = [...node.path, key]
      if (node.rules) {
        ruleCache ??= createRuleResolutionCache()
        rules = resolveNodeRules(node.rules, key, path, value, ruleCache)
      } else {
        rules = undefined
      }
    }

    let context: CrawlContext<T, R> | null = { value, path, key, state: node.state, rules }
    let afterHooksHooks: Runnable[] | undefined
    let exitHooks: Runnable[] | undefined

    // execute hooks
    for (let i = 0; i < hooksLen; i++) {
      const response = activeHooks[i](context)
      if (!response) { continue }
      if (response.terminate) { return }
      if (response.exitHook) {
        if (!exitHooks) { exitHooks = [response.exitHook] } else { exitHooks.push(response.exitHook) }
      }
      if (response.afterHooksHook) {
        if (!afterHooksHooks) { afterHooksHooks = [response.afterHooksHook] } else { afterHooksHooks.push(response.afterHooksHook) }
      }
      if (response.done) {
        context = null
        break
      }
      const hasValue: boolean = 'value' in response && response.value !== context.value
      const hasState: boolean = 'state' in response && response.state !== context.state
      const hasRules: boolean = 'rules' in response && response.rules !== context.rules
      if (hasValue || hasState || hasRules) {
        context = {
          value: hasValue ? response.value : context.value,
          path: path,
          key: key,
          state: hasState ? (response.state as T) : context.state,
          rules: hasRules ? response.rules : context.rules,
        }
      }
    }
    if (afterHooksHooks) {
      while (afterHooksHooks.length) { afterHooksHooks.pop()!() }
    }

    // crawl result value
    if (context && isObject(context.value)) {
      const keys = isArray(context.value) ? anyArrayKeys(context.value) : Reflect.ownKeys(context.value)
      // move to child nodes
      nodes.push({
        hooks: exitHooks,
        state: context.state!,
        data: context.value,
        path,
        keys,
        keyIndex: 0,
        rules: context.rules,
      })
    } else if (exitHooks) {
      // execute exitHooks
      while (exitHooks.length) { exitHooks.pop()!() }
    }
  }
}
