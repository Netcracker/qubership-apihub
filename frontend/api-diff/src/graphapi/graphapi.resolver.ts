import { GRAPH_API_PROPERTY_SYNTHETIC, GRAPH_API_PROPERTY_TITLE } from '@netcracker/qubership-apihub-api-unifier'
import { createDiffEntry, diffFactory } from '../core'
import { CompareResolver } from '../types/rules'
import { isObject, isString } from '../utils'

export const isSyntheticNode = (value: unknown): value is Record<string | symbol, unknown> =>
  isObject(value) && value[GRAPH_API_PROPERTY_SYNTHETIC] === true

export const syntheticDirectiveCompareResolver: CompareResolver = ({ before, after }) => {
  if (isSyntheticNode(before.value) || isSyntheticNode(after.value)) {
    return { diffs: [], ownerDiffEntry: undefined, merged: after.value }
  }
  return undefined
}

export const syntheticTypeCompareResolver: CompareResolver = ({ before, after }) => {
  if (
    isSyntheticNode(before.value) &&
    isSyntheticNode(after.value) &&
    before.value[GRAPH_API_PROPERTY_TITLE] === after.value[GRAPH_API_PROPERTY_TITLE]
  ) {
    return { diffs: [], ownerDiffEntry: undefined, merged: after.value }
  }
  return undefined
}

export const complexTypeCompareResolver: CompareResolver = (ctx) => {
  const { before, after } = ctx

  const beforeValue = before.value
  const afterValue = after.value

  if (!isObject(beforeValue) || !isObject(afterValue) || !isString(beforeValue.kind) || !isString(afterValue.kind)) {
    const diffEntry = createDiffEntry(ctx, diffFactory.replaced(ctx))
    // actually we don't make deep copy here and create "way to modify" original source. But fix not so trivial and expensive for performance
    return { diffs: [diffEntry.diff], ownerDiffEntry: diffEntry, merged: after.value }
  }

  if (beforeValue.kind === afterValue.kind) {
    return undefined
  }

  //TODO add more better way to compare interface vs type 

  const diffEntry = createDiffEntry(ctx, diffFactory.replaced(ctx))
  return { diffs: [diffEntry.diff], ownerDiffEntry: diffEntry, merged: after.value }
}
