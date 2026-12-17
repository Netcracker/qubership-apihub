import type { CompareResult, CompareRules, StrictCompareOptions } from '../types'
import { graphApiRules } from './graphapi.rules'
import { compare } from '../core'

let cachedGraphApiRules: CompareRules | undefined

const getGraphApiRules = (): CompareRules => {
  if (!cachedGraphApiRules) {
    cachedGraphApiRules = graphApiRules()
  }
  return cachedGraphApiRules
}

export const compareGraphApi = (before: unknown, after: unknown, options: StrictCompareOptions): CompareResult => {
  return compare(before, after, {
    ...options,
    rules: getGraphApiRules(),
  })
}


