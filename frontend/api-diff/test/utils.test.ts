import {
  aggregateDiffsWithRollup,
  annotation,
  Diff,
  DiffAction,
  DIFFS_AGGREGATED_META_KEY,
  extractOperationBasePath,
} from '../src'

const TEST_DIFF_META_KEY = Symbol('$diff')

function createTestDiff(description: string): Diff {
  return {
    type: annotation,
    action: DiffAction.replace,
    scope: 'root',
    description,
    beforeValue: 'before',
    afterValue: 'after',
    beforeDeclarationPaths: [],
    afterDeclarationPaths: [],
  }
}

function getAggregatedDiffs(target: unknown): Set<Diff> | undefined {
  if (typeof target !== 'object' || target === null) {
    return undefined
  }
  return (target as Record<symbol, Set<Diff> | undefined>)[DIFFS_AGGREGATED_META_KEY]
}

describe('Unit test for extractOperationBasePath', () => {
  test('Should handle Servers with parameters correctly', () => {
    const servers = [{
      url: '{protocol}://{host}/api',
      description: 'Remote server',
      variables: {
        protocol: {
          description: 'Request protocol.',
          enum: ['http', 'https'],
          default: 'https',
        },
        host: {
          description: 'Name of the server, for remote development.',
          enum: ['billing-ui-api.com'],
          default: 'billing-ui-api.com',
        },
      },
    }]

    expect(extractOperationBasePath(servers)).toEqual('/api')
  })

  test('Should handle Servers with absolute url correctly', () => {
    expect(extractOperationBasePath([{ url: 'https://example.com/v1' }])).toEqual('/v1')
    expect(extractOperationBasePath([{ url: 'https://example.com/v1/' }])).toEqual('/v1')
  })

  test('Should handle Servers with relative url correctly', () => {
    expect(extractOperationBasePath([{ url: '/v1' }])).toEqual('/v1')
    expect(extractOperationBasePath([{ url: 'v1' }])).toEqual('/v1')
    expect(extractOperationBasePath([{ url: 'v1/' }])).toEqual('/v1')
    expect(extractOperationBasePath([{ url: '/v1/' }])).toEqual('/v1')
    expect(extractOperationBasePath([{ url: '/' }])).toEqual('')
  })

  // todo: should really handle this case in api-unifier, it returns incorrect object in this case,
  // since url is required for server object
  test('Should handle Servers with empty url correctly', () => {
    // @ts-expect-error - Testing edge case with missing url property
    expect(extractOperationBasePath([{ }])).toEqual('')
  })
})

describe('aggregateDiffsWithRollup', () => {
  test('reuses single-child diff set on non-cyclic chains and unions multiple branches', () => {
    const diffA = createTestDiff('diff-a')
    const diffB = createTestDiff('diff-b')
    const leafA: Record<string | symbol, unknown> = {
      type: 'string',
      [TEST_DIFF_META_KEY]: { type: diffA },
    }
    const chainParent: Record<string | symbol, unknown> = { child: leafA }
    const leafB: Record<string | symbol, unknown> = {
      type: 'number',
      [TEST_DIFF_META_KEY]: { type: diffB },
    }
    const unchangedBranch: Record<string | symbol, unknown> = { type: 'boolean' }
    const root: Record<string | symbol, unknown> = {
      first: chainParent,
      second: leafB,
      unchanged: unchangedBranch,
    }

    const rootDiffs = aggregateDiffsWithRollup(root, TEST_DIFF_META_KEY, DIFFS_AGGREGATED_META_KEY)

    expect(getAggregatedDiffs(chainParent)).toBe(getAggregatedDiffs(leafA))
    expect(rootDiffs).toEqual(new Set([diffA, diffB]))
    expect(DIFFS_AGGREGATED_META_KEY in unchangedBranch).toBe(false)
  })

  test('propagates ancestor diffs to intermediate nodes along a deeper cycle back-edge', () => {
    const variantDiff = createTestDiff('variant-title-changed')
    const offering: Record<string | symbol, unknown> = {
      type: 'object',
      properties: {
        top: { type: 'string' },
      },
    }
    const box: Record<string | symbol, unknown> = {
      type: 'object',
      properties: { offering },
    }
    const holder: Record<string | symbol, unknown> = {
      type: 'object',
      properties: { box },
    }
    const changedVariant: Record<string | symbol, unknown> = {
      type: 'object',
      title: 'Changed',
      [TEST_DIFF_META_KEY]: { title: variantDiff },
    }
    ;(offering.properties as Record<string, unknown>).oneOf = [holder, changedVariant]

    aggregateDiffsWithRollup({ root: offering }, TEST_DIFF_META_KEY, DIFFS_AGGREGATED_META_KEY)

    expect(getAggregatedDiffs(offering)).toEqual(new Set([variantDiff]))
    expect(getAggregatedDiffs(holder)).toEqual(new Set([variantDiff]))
    expect(getAggregatedDiffs(box)).toEqual(new Set([variantDiff]))
  })

  test('rolls up diffs across mutually cyclic schemas regardless of entry order', () => {
    const fieldDiff = createTestDiff('schema-a-field-changed')
    const schemaA: Record<string | symbol, unknown> = {
      type: 'object',
      properties: {
        name: {
          type: 'integer',
          [TEST_DIFF_META_KEY]: { type: fieldDiff },
        },
      },
    }
    const schemaB: Record<string | symbol, unknown> = {
      type: 'object',
      properties: { a: schemaA },
    }
    ;(schemaA.properties as Record<string, unknown>).b = schemaB

    const document = {
      operationA: { response: schemaA },
      operationB: { response: schemaB },
    }

    aggregateDiffsWithRollup(document, TEST_DIFF_META_KEY, DIFFS_AGGREGATED_META_KEY)

    expect(getAggregatedDiffs(document.operationA)).toEqual(new Set([fieldDiff]))
    expect(getAggregatedDiffs(document.operationB)).toEqual(new Set([fieldDiff]))
  })

  test('shares the own diffs of cycle members and their external children with every member of the cycle', () => {
    const descriptionDiff = createTestDiff('schema-a-description-changed')
    const fieldDiff = createTestDiff('schema-b-field-changed')
    const field: Record<string | symbol, unknown> = {
      type: 'integer',
      [TEST_DIFF_META_KEY]: { type: fieldDiff },
    }
    const schemaA: Record<string | symbol, unknown> = {
      type: 'object',
      description: 'after',
      [TEST_DIFF_META_KEY]: { description: descriptionDiff },
    }
    const schemaB: Record<string | symbol, unknown> = {
      type: 'object',
      properties: { a: schemaA, field },
    }
    schemaA.properties = { b: schemaB }

    aggregateDiffsWithRollup({ response: schemaA }, TEST_DIFF_META_KEY, DIFFS_AGGREGATED_META_KEY)

    expect(getAggregatedDiffs(schemaA)).toEqual(new Set([descriptionDiff, fieldDiff]))
    expect(getAggregatedDiffs(schemaB)).toBe(getAggregatedDiffs(schemaA))
  })

  test('leaves zero-diff cycles unmarked and ignores stale pre-existing rollups on re-run', () => {
    const staleDiff = createTestDiff('stale-diff')
    const nodeA: Record<string | symbol, unknown> = { name: 'a' }
    const nodeB: Record<string | symbol, unknown> = {
      name: 'b',
      next: nodeA,
      [DIFFS_AGGREGATED_META_KEY]: new Set([staleDiff]),
    }
    nodeA.next = nodeB

    const result = aggregateDiffsWithRollup(nodeA, TEST_DIFF_META_KEY, DIFFS_AGGREGATED_META_KEY)

    expect(result).toBeUndefined()
    expect(DIFFS_AGGREGATED_META_KEY in nodeA).toBe(false)
    expect(DIFFS_AGGREGATED_META_KEY in nodeB).toBe(false)
  })
})


