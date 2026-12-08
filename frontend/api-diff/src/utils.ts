import { anyArrayKeys, JsonPath } from '@netcracker/qubership-apihub-json-crawl'
import { breaking, DiffAction, nonBreaking, PARENT_JUMP, strictResolveValueFromContext } from './core'
import {
  CompareContext,
  Diff,
  DiffAdd,
  DiffRemove,
  DiffRename,
  DiffReplace,
  DiffType,
  NodeContext,
  PrimitiveType,
} from './types'
import {
  JSON_SCHEMA_NODE_SYNTHETIC_TYPE_ANY,
  JSON_SCHEMA_NODE_SYNTHETIC_TYPE_NOTHING,
  JSON_SCHEMA_NODE_TYPE_ARRAY,
  JSON_SCHEMA_NODE_TYPE_BOOLEAN,
  JSON_SCHEMA_NODE_TYPE_INTEGER,
  JSON_SCHEMA_NODE_TYPE_NULL,
  JSON_SCHEMA_NODE_TYPE_NUMBER,
  JSON_SCHEMA_NODE_TYPE_OBJECT,
  JSON_SCHEMA_NODE_TYPE_STRING,
  JsonSchemaNodesNormalizedType,
} from '@netcracker/qubership-apihub-api-unifier'
import { OpenAPIV3 } from 'openapi-types'

export const isObject = (value: unknown): value is Record<string | symbol, unknown> => {
  return typeof value === 'object' && value !== null
}

export const isArray = (value: unknown): value is Array<unknown> => {
  return Array.isArray(value)
}

export const isNotEmptyArray = (value: unknown): boolean => {
  return !!(Array.isArray(value) && value.length)
}

export const isEmptyArray = (value: unknown): boolean => {
  return (Array.isArray(value) && !value.length)
}

export const isExist = (value: unknown): boolean => {
  return typeof value !== 'undefined'
}

export const isString = (value: unknown): value is string => {
  return typeof value === 'string'
}

export const isBoolean = (value: unknown): value is boolean => {
  return typeof value === 'boolean'
}

export const isSymbol = (value: unknown): value is symbol => {
  return typeof value === 'symbol'
}

export const isNumber = (value: unknown): value is number => {
  return typeof value === 'number' || isString(value) && !Number.isNaN(+value)
}

// eslint-disable-next-line @typescript-eslint/ban-types
export const isFunc = (value: unknown): value is Function => {
  return typeof value === 'function'
}

export const typeOf = (value: unknown): string => {
  if (Array.isArray(value)) {
    return 'array'
  }
  return value === null ? 'null' : typeof value
}

export const objectKeys = <T extends NonNullable<unknown>>(value: T): (keyof T)[] => {
  return Object.keys(value) as (keyof T)[]
}

export const getKeyValue = (obj: unknown, ...path: JsonPath): unknown | undefined => {
  let value: unknown = obj
  for (const key of path) {
    if (!isSymbol(key) && Array.isArray(value) && typeof +key === 'number' && value.length < +key) {
      value = value[+key]
    } else if (isObject(value) && key in value) {
      value = value[key]
    } else {
      return
    }
    if (value === undefined) { return }
  }
  return value
}

export const getStringValue = (obj: unknown, ...path: JsonPath): string | undefined => {
  const value = getKeyValue(obj, ...path)
  return typeof value === 'string' ? value : undefined
}

export const getObjectValue = (obj: unknown, ...path: JsonPath): Record<string | number, unknown> | undefined => {
  const value = getKeyValue(obj, ...path)
  return isObject(value) ? value : undefined
}

export const getArrayValue = (obj: unknown, ...path: JsonPath): Array<unknown> | undefined => {
  const value = getKeyValue(obj, ...path)
  return Array.isArray(value) ? value : undefined
}

const JSON_SCHEMA_ASSIGN_TYPE_MAPPING: Record<JsonSchemaNodesNormalizedType, Set<JsonSchemaNodesNormalizedType>> = {
  [JSON_SCHEMA_NODE_TYPE_BOOLEAN]: new Set([JSON_SCHEMA_NODE_TYPE_BOOLEAN, JSON_SCHEMA_NODE_SYNTHETIC_TYPE_ANY]),
  [JSON_SCHEMA_NODE_TYPE_OBJECT]: new Set([JSON_SCHEMA_NODE_TYPE_OBJECT, JSON_SCHEMA_NODE_SYNTHETIC_TYPE_ANY]),
  [JSON_SCHEMA_NODE_TYPE_ARRAY]: new Set([JSON_SCHEMA_NODE_TYPE_ARRAY, JSON_SCHEMA_NODE_SYNTHETIC_TYPE_ANY]),
  [JSON_SCHEMA_NODE_TYPE_NUMBER]: new Set([JSON_SCHEMA_NODE_TYPE_NUMBER, JSON_SCHEMA_NODE_SYNTHETIC_TYPE_ANY]),
  [JSON_SCHEMA_NODE_TYPE_STRING]: new Set([JSON_SCHEMA_NODE_TYPE_STRING, JSON_SCHEMA_NODE_SYNTHETIC_TYPE_ANY]),
  [JSON_SCHEMA_NODE_TYPE_INTEGER]: new Set([JSON_SCHEMA_NODE_TYPE_INTEGER, JSON_SCHEMA_NODE_TYPE_NUMBER, JSON_SCHEMA_NODE_SYNTHETIC_TYPE_ANY]),
  [JSON_SCHEMA_NODE_TYPE_NULL]: new Set([JSON_SCHEMA_NODE_TYPE_NULL]),
  [JSON_SCHEMA_NODE_SYNTHETIC_TYPE_ANY]: new Set([JSON_SCHEMA_NODE_SYNTHETIC_TYPE_ANY]),
  [JSON_SCHEMA_NODE_SYNTHETIC_TYPE_NOTHING]: new Set([
    JSON_SCHEMA_NODE_SYNTHETIC_TYPE_NOTHING,
    JSON_SCHEMA_NODE_TYPE_BOOLEAN,
    JSON_SCHEMA_NODE_TYPE_OBJECT,
    JSON_SCHEMA_NODE_TYPE_ARRAY,
    JSON_SCHEMA_NODE_TYPE_NUMBER,
    JSON_SCHEMA_NODE_TYPE_STRING,
    JSON_SCHEMA_NODE_TYPE_INTEGER,
    JSON_SCHEMA_NODE_TYPE_NULL,
    JSON_SCHEMA_NODE_SYNTHETIC_TYPE_ANY,
  ],
  ),
}

export const isTypeAssignable = (
  fromType: unknown | JsonSchemaNodesNormalizedType,
  toType: unknown | JsonSchemaNodesNormalizedType,
  covariant: boolean,
): boolean => {
  if (toType === JSON_SCHEMA_NODE_SYNTHETIC_TYPE_NOTHING) {
    return false
  }
  if (fromType === JSON_SCHEMA_NODE_SYNTHETIC_TYPE_NOTHING) {
    return true
  }
  const from = (!covariant ? fromType : toType) as JsonSchemaNodesNormalizedType
  const to = (!covariant ? toType : fromType) as JsonSchemaNodesNormalizedType
  const allowedTypes = JSON_SCHEMA_ASSIGN_TYPE_MAPPING[from]
  if (!allowedTypes) {
    return false
  }
  return allowedTypes.has(to)
}

export const nonBreakingIf = (v: boolean): DiffType => (v ? nonBreaking : breaking)

export const isDiffAdd = (diff: Diff): diff is DiffAdd => diff.action === DiffAction.add
export const isDiffRemove = (diff: Diff): diff is DiffRemove => diff.action === DiffAction.remove
export const isDiffRename = (diff: Diff): diff is DiffRename => diff.action === DiffAction.rename
export const isDiffReplace = (diff: Diff): diff is DiffReplace => diff.action === DiffAction.replace

export const onlyExistedArrayIndexes = (array: unknown[]) => anyArrayKeys(array).flatMap(value => (typeof value === 'number' ? [value] : []))

const resolveNodeContextFromCompareContext = (diff: Diff, ctx: CompareContext): NodeContext => {
  return isDiffRemove(diff) ? ctx.before : ctx.after
}

export const resolveCurrentNode = (diff: Diff, ctx: CompareContext) => {
  const context = resolveNodeContextFromCompareContext(diff, ctx)
  const parent = strictResolveValueFromContext(context)
  if (!isObject(parent)) {
    return undefined
  }
  return parent
}

export const resolveParentNode = (diff: Diff, ctx: CompareContext) => {
  const context = resolveNodeContextFromCompareContext(diff, ctx)
  const parent = strictResolveValueFromContext(context, PARENT_JUMP)
  if (!isObject(parent)) {
    return undefined
  }
  return parent
}

export const resolveValueFromCompareContext = (diff: Diff, ctx: CompareContext, ...path: JsonPath) => {
  const context = resolveNodeContextFromCompareContext(diff, ctx)
  const parent = strictResolveValueFromContext(context, ...path)
  if (!isObject(parent)) {
    return undefined
  }
  return parent
}

export const resolveAllDeclarationPath = (diff: Diff): JsonPath[] => {
  let declarationPaths
  switch (diff.action) {
    case DiffAction.add:
      declarationPaths = [...diff.afterDeclarationPaths]
      break
    case DiffAction.remove:
      declarationPaths = [...diff.beforeDeclarationPaths]
      break
    case DiffAction.replace:
      declarationPaths = [...diff.beforeDeclarationPaths, ...diff.afterDeclarationPaths]
      break
    case DiffAction.rename:
      declarationPaths = [...diff.beforeDeclarationPaths, ...diff.afterDeclarationPaths]
      break
  }
  return declarationPaths
}

export const calculateParentJumpDeep = (deep: number): string[] => {
  return [...Array(deep)].fill(PARENT_JUMP)
}

export const checkPrimitiveType = (value: unknown): PrimitiveType | undefined => {
  if (isObject(value)) {
    return undefined
  }
  if (isString(value) || isBoolean(value) || isNumber(value)) {
    return value
  }
  return undefined
}

export function intersection(array1: string[], array2: string[]): string[] {
  const set2 = new Set(array2)
  return [...new Set(array1.filter(x => set2.has(x)))]
}

export function difference(array1: string[], array2: string[]): string[] {
  const set2 = new Set(array2)
  return [...new Set(array1.filter(x => !set2.has(x)))]
}

export function removeExcessiveSlashes(input: string): string {
  return input
    .replace(/\/+/g, '/') // Replace multiple consecutive slashes with single slash TODO- may be it is better to remove double slashes explicitly when concatenating paths
    .replace(/^\//, '')    // Remove leading slash
}

const ROLLUP_NODE_FINISHED = -1

/**
 * Traverses the merged document starting from given obj to the bottom and aggregates the diffs with rollup from the bottom up.
 * Each object in the tree will have aggregatedDiffProperty only if there are diffs in the object or in the children,
 * otherwise the aggregatedDiffProperty is not added.
 * Note, that adding/removing the object itself is not included in the aggregation for this object,
 * you need retrieve this diffs from parent object if you need them.
 * Supports cycled JSO, nested objects and arrays.
 * @param obj - The object to aggregate the diffs of.
 * @param diffProperty - The property of the object to aggregate the diffs of.
 * @param aggregatedDiffProperty - The property of the object to store the aggregated diffs in.
 * @returns The aggregated diffs of the given object.
 */

// TODO: generalize to other use cases (like collecting deprecated)
export function aggregateDiffsWithRollup(
  obj: unknown,
  diffProperty: PropertyKey,
  aggregatedDiffProperty: PropertyKey,
): Set<Diff> | undefined {
  if (!isObject(obj)) {
    return undefined
  }

  let nextIndex = 0
  // Maps visited object -> discovery index (>= 0) while on stack, or ROLLUP_NODE_FINISHED (-1) once its SCC completes.
  const nodeIndex = new Map<Record<PropertyKey, unknown>, number>()
  const stack: Record<PropertyKey, unknown>[] = []
  const rolledUp = new Map<Record<PropertyKey, unknown>, Set<Diff>>()

  function dfs(current: Record<PropertyKey, unknown>): number {
    const vIndex = nextIndex++
    let lowlink = vIndex
    nodeIndex.set(current, vIndex)
    stack.push(current)

    const childrenDiffs: Set<Diff>[] = []
    const childValues = Array.isArray(current) ? current : Object.values(current)
    for (const child of childValues) {
      if (!isObject(child)) {
        continue
      }
      const childState = nodeIndex.get(child)
      if (childState === undefined) {
        const childLowlink = dfs(child)
        if (childLowlink < lowlink) {
          lowlink = childLowlink
        }
        if (nodeIndex.get(child) === ROLLUP_NODE_FINISHED) {
          const childRollup = rolledUp.get(child)
          if (childRollup && childRollup.size > 0) {
            childrenDiffs.push(childRollup)
          }
        }
      } else if (childState === ROLLUP_NODE_FINISHED) {
        const childRollup = rolledUp.get(child)
        if (childRollup && childRollup.size > 0) {
          childrenDiffs.push(childRollup)
        }
      } else if (childState < lowlink) {
        lowlink = childState
      }
    }

    if (lowlink !== vIndex) {
      return lowlink
    }

    if (stack[stack.length - 1] === current) {
      stack.pop()
      nodeIndex.set(current, ROLLUP_NODE_FINISHED)

      const hasOwnDiffs = hasAnyOwnDiff(current, diffProperty)
      if (hasOwnDiffs || childrenDiffs.length > 1) {
        const aggregatedDiffs = new Set<Diff>()
        for (const childDiffs of childrenDiffs) {
          childDiffs.forEach(diff => aggregatedDiffs.add(diff))
        }
        if (hasOwnDiffs) {
          addOwnDiffs(current, diffProperty, aggregatedDiffs)
        }
        if (aggregatedDiffs.size > 0) {
          current[aggregatedDiffProperty] = aggregatedDiffs
          rolledUp.set(current, aggregatedDiffs)
        } else if (aggregatedDiffProperty in current) {
          delete current[aggregatedDiffProperty]
        }
      } else if (childrenDiffs.length === 1) {
        const [singleChildDiffs] = childrenDiffs
        current[aggregatedDiffProperty] = singleChildDiffs
        rolledUp.set(current, singleChildDiffs)
      } else if (aggregatedDiffProperty in current) {
        delete current[aggregatedDiffProperty]
      }

      return lowlink
    }

    let sccStart = stack.length - 1
    while (stack[sccStart] !== current) {
      sccStart--
    }
    const sccMembers = stack.splice(sccStart)
    const sccSet = new Set<Record<PropertyKey, unknown>>(sccMembers)
    for (const member of sccMembers) {
      nodeIndex.set(member, ROLLUP_NODE_FINISHED)
    }

    const externalSets = new Set<Set<Diff>>()
    let sccHasOwnDiffs = false
    for (const member of sccMembers) {
      if (!sccHasOwnDiffs && hasAnyOwnDiff(member, diffProperty)) {
        sccHasOwnDiffs = true
      }
      const memberValues = Array.isArray(member) ? member : Object.values(member)
      for (const child of memberValues) {
        if (isObject(child) && !sccSet.has(child)) {
          const childRollup = rolledUp.get(child)
          if (childRollup && childRollup.size > 0) {
            externalSets.add(childRollup)
          }
        }
      }
    }

    let sccRollup: Set<Diff> | undefined
    if (!sccHasOwnDiffs && externalSets.size === 1) {
      const [singleExternalSet] = externalSets
      sccRollup = singleExternalSet
    } else if (sccHasOwnDiffs || externalSets.size > 1) {
      const mergedDiffs = new Set<Diff>()
      for (const externalSet of externalSets) {
        externalSet.forEach(diff => mergedDiffs.add(diff))
      }
      if (sccHasOwnDiffs) {
        for (const member of sccMembers) {
          addOwnDiffs(member, diffProperty, mergedDiffs)
        }
      }
      if (mergedDiffs.size > 0) {
        sccRollup = mergedDiffs
      }
    }

    for (const member of sccMembers) {
      if (sccRollup) {
        member[aggregatedDiffProperty] = sccRollup
        rolledUp.set(member, sccRollup)
      } else if (aggregatedDiffProperty in member) {
        delete member[aggregatedDiffProperty]
      }
    }

    return lowlink
  }

  dfs(obj)
  return rolledUp.get(obj)
}

/**
 * Extracts the base path (path after the domain) from the first server URL in an array of OpenAPI ServerObjects.
 * It replaces any URL variable placeholders (e.g. {host}) with their default values from the 'variables' property.
 * The function will return the normalized pathname (without trailing slash) or an empty string on error or if the input is empty.
 *
 * @param {OpenAPIV3.ServerObject[]} [servers] - An array of OpenAPI ServerObject definitions.
 * @returns {string} The base path (pathname) part of the URL, without a trailing slash, or an empty string if unavailable.
 */
export const extractOperationBasePath = (servers?: OpenAPIV3.ServerObject[]): string => {
  if (!Array.isArray(servers) || !servers.length) { return '' }

  try {
    const [firstServer] = servers
    let serverUrl = firstServer.url
    if (!serverUrl) {
      return ''
    }

    const { variables = {} } = firstServer

    for (const param of Object.keys(variables)) {
      serverUrl = serverUrl.replace(new RegExp(`{${param}}`, 'g'), variables[param].default)
    }

    const { pathname } = new URL(serverUrl, 'https://localhost')
    return pathname.slice(-1) === '/' ? pathname.slice(0, -1) : pathname
  } catch (error) {
    return ''
  }
}

const HTTP_METHODS_SET = new Set(Object.values(OpenAPIV3.HttpMethods) as string[])

export const isValidHttpMethod = (method: string): method is OpenAPIV3.HttpMethods => {
  return HTTP_METHODS_SET.has(method)
}

function hasAnyOwnDiff(target: Record<PropertyKey, unknown>, diffProperty: PropertyKey): boolean {
  if (!(diffProperty in target)) {
    return false
  }
  const diffs = target[diffProperty]
  if (!isObject(diffs)) {
    return false
  }
  for (const key in diffs) {
    if (Object.prototype.hasOwnProperty.call(diffs, key) && diffs[key] !== undefined) {
      return true
    }
  }
  return false
}

function addOwnDiffs(target: Record<PropertyKey, unknown>, diffProperty: PropertyKey, out: Set<Diff>): void {
  if (!(diffProperty in target)) {
    return
  }
  const diffs = target[diffProperty]
  if (!isObject(diffs)) {
    return
  }
  for (const key in diffs) {
    if (Object.prototype.hasOwnProperty.call(diffs, key)) {
      const diff = diffs[key]
      if (diff !== undefined) {
        out.add(diff as Diff)
      }
    }
  }
}

