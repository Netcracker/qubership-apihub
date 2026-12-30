import { anyArrayKeys, JsonPath } from '@netcracker/qubership-apihub-json-crawl'
import { breaking, DiffAction, METADATA_ONLY_DIFF, nonBreaking, PARENT_JUMP, strictResolveValueFromContext } from './core'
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

const NODE_AGGREGATION_FINISHED = -1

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

  let nextDiscoveryIndex = 0
  // Maps a visited node to its discovery index (>= 0) while on unresolvedNodesStack,
  // or to NODE_AGGREGATION_FINISHED (-1) once its aggregation is finalized.
  const visitStateByNode = new Map<Record<PropertyKey, unknown>, number>()
  const unresolvedNodesStack: Record<PropertyKey, unknown>[] = []
  const aggregatedDiffsByNode = new Map<Record<PropertyKey, unknown>, Set<Diff>>()

  function depthFirstSearch(currentNode: Record<PropertyKey, unknown>): number {
    const discoveryIndex = nextDiscoveryIndex++
    // Tarjan's lowlink: smallest discoveryIndex reachable from currentNode via descendants
    // and back-edges to nodes still on unresolvedNodesStack. When lowlink === discoveryIndex
    // after visiting all children, currentNode closes its strongly connected component.
    let lowlink = discoveryIndex
    visitStateByNode.set(currentNode, discoveryIndex)
    unresolvedNodesStack.push(currentNode)

    const childrenDiffSets: Set<Diff>[] = []
    for (const childValue of getDirectChildValues(currentNode)) {
      if (!isObject(childValue)) {
        continue
      }
      const childVisitState = visitStateByNode.get(childValue)
      if (childVisitState === undefined) {
        const childLowlink = depthFirstSearch(childValue)
        if (childLowlink < lowlink) {
          lowlink = childLowlink
        }
        if (visitStateByNode.get(childValue) === NODE_AGGREGATION_FINISHED) {
          const childAggregatedDiffs = aggregatedDiffsByNode.get(childValue)
          if (childAggregatedDiffs && childAggregatedDiffs.size > 0) {
            childrenDiffSets.push(childAggregatedDiffs)
          }
        }
      } else if (childVisitState === NODE_AGGREGATION_FINISHED) {
        const childAggregatedDiffs = aggregatedDiffsByNode.get(childValue)
        if (childAggregatedDiffs && childAggregatedDiffs.size > 0) {
          childrenDiffSets.push(childAggregatedDiffs)
        }
      } else if (childVisitState < lowlink) {
        lowlink = childVisitState
      }
    }

    if (lowlink !== discoveryIndex) {
      return lowlink
    }

    if (unresolvedNodesStack[unresolvedNodesStack.length - 1] === currentNode) {
      finalizeSingletonNode(currentNode, childrenDiffSets)
    } else {
      finalizeCycleGroupNodes(currentNode)
    }

    return lowlink
  }

  function finalizeSingletonNode(
    node: Record<PropertyKey, unknown>,
    childrenDiffSets: Set<Diff>[],
  ): void {
    unresolvedNodesStack.pop()
    visitStateByNode.set(node, NODE_AGGREGATION_FINISHED)

    const hasOwnDiffs = hasAnyOwnDiff(node, diffProperty)
    if (hasOwnDiffs || childrenDiffSets.length > 1) {
      const aggregatedDiffs = new Set<Diff>()
      for (const childDiffs of childrenDiffSets) {
        childDiffs.forEach(diff => aggregatedDiffs.add(diff))
      }
      if (hasOwnDiffs) {
        addOwnDiffs(node, diffProperty, aggregatedDiffs)
      }
      if (aggregatedDiffs.size > 0) {
        node[aggregatedDiffProperty] = aggregatedDiffs
        aggregatedDiffsByNode.set(node, aggregatedDiffs)
      } else if (aggregatedDiffProperty in node) {
        delete node[aggregatedDiffProperty]
      }
    } else if (childrenDiffSets.length === 1) {
      const [singleChildDiffs] = childrenDiffSets
      node[aggregatedDiffProperty] = singleChildDiffs
      aggregatedDiffsByNode.set(node, singleChildDiffs)
    } else if (aggregatedDiffProperty in node) {
      delete node[aggregatedDiffProperty]
    }
  }

  function finalizeCycleGroupNodes(cycleGroupRoot: Record<PropertyKey, unknown>): void {
    let cycleGroupStartIndex = unresolvedNodesStack.length - 1
    while (unresolvedNodesStack[cycleGroupStartIndex] !== cycleGroupRoot) {
      cycleGroupStartIndex--
    }
    const cycleGroupNodes = unresolvedNodesStack.splice(cycleGroupStartIndex)
    const cycleGroupNodeSet = new Set<Record<PropertyKey, unknown>>(cycleGroupNodes)
    for (const cycleGroupNode of cycleGroupNodes) {
      visitStateByNode.set(cycleGroupNode, NODE_AGGREGATION_FINISHED)
    }

    const externalChildrenDiffSets = new Set<Set<Diff>>()
    let cycleGroupHasOwnDiffs = false
    for (const cycleGroupNode of cycleGroupNodes) {
      if (!cycleGroupHasOwnDiffs && hasAnyOwnDiff(cycleGroupNode, diffProperty)) {
        cycleGroupHasOwnDiffs = true
      }
      for (const childValue of getDirectChildValues(cycleGroupNode)) {
        if (isObject(childValue) && !cycleGroupNodeSet.has(childValue)) {
          const externalChildAggregatedDiffs = aggregatedDiffsByNode.get(childValue)
          if (externalChildAggregatedDiffs && externalChildAggregatedDiffs.size > 0) {
            externalChildrenDiffSets.add(externalChildAggregatedDiffs)
          }
        }
      }
    }

    let cycleGroupAggregatedDiffs: Set<Diff> | undefined
    if (!cycleGroupHasOwnDiffs && externalChildrenDiffSets.size === 1) {
      const [singleExternalChildDiffs] = externalChildrenDiffSets
      cycleGroupAggregatedDiffs = singleExternalChildDiffs
    } else if (cycleGroupHasOwnDiffs || externalChildrenDiffSets.size > 1) {
      const aggregatedDiffs = new Set<Diff>()
      for (const externalChildDiffs of externalChildrenDiffSets) {
        externalChildDiffs.forEach(diff => aggregatedDiffs.add(diff))
      }
      if (cycleGroupHasOwnDiffs) {
        for (const cycleGroupNode of cycleGroupNodes) {
          addOwnDiffs(cycleGroupNode, diffProperty, aggregatedDiffs)
        }
      }
      if (aggregatedDiffs.size > 0) {
        cycleGroupAggregatedDiffs = aggregatedDiffs
      }
    }

    for (const cycleGroupNode of cycleGroupNodes) {
      if (cycleGroupAggregatedDiffs) {
        cycleGroupNode[aggregatedDiffProperty] = cycleGroupAggregatedDiffs
        aggregatedDiffsByNode.set(cycleGroupNode, cycleGroupAggregatedDiffs)
      } else if (aggregatedDiffProperty in cycleGroupNode) {
        delete cycleGroupNode[aggregatedDiffProperty]
      }
    }
  }

  depthFirstSearch(obj)
  return aggregatedDiffsByNode.get(obj)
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

function getDirectChildValues(node: Record<PropertyKey, unknown>): unknown[] {
  return Array.isArray(node) ? node : Object.values(node)
}

function isDiffIncludedInRollup(diff: unknown): boolean {
  return diff !== undefined && (!isObject(diff) || diff[METADATA_ONLY_DIFF] !== true)
}

function hasAnyOwnDiff(node: Record<PropertyKey, unknown>, diffProperty: PropertyKey): boolean {
  if (!(diffProperty in node)) {
    return false
  }
  const ownDiffs = node[diffProperty]
  if (!isObject(ownDiffs)) {
    return false
  }
  for (const key in ownDiffs) {
    if (Object.prototype.hasOwnProperty.call(ownDiffs, key) && isDiffIncludedInRollup(ownDiffs[key])) {
      return true
    }
  }
  return false
}

function addOwnDiffs(node: Record<PropertyKey, unknown>, diffProperty: PropertyKey, targetDiffs: Set<Diff>): void {
  if (!(diffProperty in node)) {
    return
  }
  const ownDiffs = node[diffProperty]
  if (!isObject(ownDiffs)) {
    return
  }
  for (const key in ownDiffs) {
    if (Object.prototype.hasOwnProperty.call(ownDiffs, key)) {
      const diff = ownDiffs[key]
      if (isDiffIncludedInRollup(diff)) {
        targetDiffs.add(diff as Diff)
      }
    }
  }
}
