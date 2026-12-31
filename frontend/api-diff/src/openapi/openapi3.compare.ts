import { CompareResult, CompareRules, StrictCompareOptions } from '../types'
import { compare } from '../core'
import { openApi3Rules } from './openapi3.rules'
import { OpenApi3RulesOptions } from './openapi3.types'
import { OpenApiSpecVersion } from '@netcracker/qubership-apihub-api-unifier'

const openApi3RulesCache = new Map<string, CompareRules>()

const getOpenApi3Rules = (options: OpenApi3RulesOptions): CompareRules => {
  const cacheKey = `${options.version}:${options.mode}:${options.operationSyntheticDiffs ? 1 : 0}`
  let rules = openApi3RulesCache.get(cacheKey)
  if (!rules) {
    rules = openApi3Rules(options)
    openApi3RulesCache.set(cacheKey, rules)
  }
  return rules
}

export const compareOpenApi = (version: OpenApiSpecVersion) => (before: unknown, after: unknown, options: StrictCompareOptions): CompareResult => {
  return compare(before, after, {
    ...options,
    rules: getOpenApi3Rules({
      mode: options.mode,
      version: version,
      operationSyntheticDiffs: options.openApiPathItemPerOperationDiffs,
    }),
  })
}
