import { apiDiff, breaking, nonBreaking } from '../src'
import { reverseClassifyRuleTransformer, transformCompareRules } from '../src/core'
import { CompareRules, CompareRulesTransformer } from '../src/types'

describe('transformCompareRules', () => {
  it('reuses cached static child rules across repeated calls with the same transformer', () => {
    const staticChild: CompareRules = {
      $: [breaking, nonBreaking, breaking],
      '/nested': { $: [nonBreaking, breaking, breaking] },
    }
    const dynamicChild = () => ({ $: [breaking, nonBreaking, breaking] })
    const baseRules: CompareRules = {
      '/field': staticChild,
      '/dynamic': dynamicChild,
    }

    const spyTransformer = jest.fn<CompareRules, [CompareRules]>((value) =>
      reverseClassifyRuleTransformer(value),
    )

    const first = transformCompareRules({ ...baseRules, $: [breaking, nonBreaking, breaking] }, spyTransformer)
    const second = transformCompareRules({ ...baseRules, $: [nonBreaking, breaking, nonBreaking] }, spyTransformer)

    expect(first).not.toBe(second)
    expect(first.$).toEqual([nonBreaking, breaking, nonBreaking])
    expect(second.$).toEqual([breaking, nonBreaking, breaking])
    expect(first['/field']).toBe(second['/field'])
    expect(first['/dynamic']).toBe(second['/dynamic'])
    expect((first['/field'] as CompareRules).$).toEqual([nonBreaking, breaking, nonBreaking])
    // 2 fresh roots + 1 staticChild + 1 /nested = 4 calls total
    expect(spyTransformer).toHaveBeenCalledTimes(4)
  })

  it('isolates cached child transformations per transformer instance', () => {
    const child: CompareRules = { $: [breaking, nonBreaking, breaking] }
    const rules: CompareRules = { '/field': child }
    const identityTransformer: CompareRulesTransformer = (value) => value

    const reversed = transformCompareRules(rules, reverseClassifyRuleTransformer)
    const untouched = transformCompareRules(rules, identityTransformer)

    expect(reversed['/field']).not.toBe(untouched['/field'])
    expect((reversed['/field'] as CompareRules).$).toEqual([nonBreaking, breaking, nonBreaking])
    expect((untouched['/field'] as CompareRules).$).toEqual([breaking, nonBreaking, breaking])
  })

  it('preserves single and double reversal across /not in request and response schemas', () => {
    const createOpenApiWithNot = (location: 'request' | 'response', schema: Record<string, unknown>) => ({
      openapi: '3.0.3',
      info: { title: 'Not test', version: '1.0.0' },
      paths: {
        '/items': {
          post: location === 'request'
            ? {
              requestBody: {
                content: { 'application/json': { schema } },
              },
              responses: { '200': { description: 'ok' } },
            }
            : {
              responses: {
                '200': {
                  description: 'ok',
                  content: { 'application/json': { schema } },
                },
              },
            },
        },
      },
    })

    const beforeSchema = {
      not: {
        type: 'string',
      },
    }
    const afterSchema = {
      not: {
        type: 'string',
        pattern: '^[a-z]+$',
      },
    }

    // Request /not (single reversal): adding pattern inside /not relaxes the outer request schema -> non-breaking
    const requestResult = apiDiff(
      createOpenApiWithNot('request', beforeSchema),
      createOpenApiWithNot('request', afterSchema),
    )
    expect(requestResult.diffs).toHaveLength(1) // added pattern inside /not
    expect(requestResult.diffs[0].type).toBe(nonBreaking)

    // Response /not (double reversal): response reversal + /not reversal returns to request polarity -> breaking
    const responseResult = apiDiff(
      createOpenApiWithNot('response', beforeSchema),
      createOpenApiWithNot('response', afterSchema),
    )
    expect(responseResult.diffs).toHaveLength(1) // added pattern inside response /not
    expect(responseResult.diffs[0].type).toBe(breaking)

    // Nested /not inside /not in request (double reversal): returns to request polarity -> breaking
    const nestedNotResult = apiDiff(
      createOpenApiWithNot('request', { not: beforeSchema }),
      createOpenApiWithNot('request', { not: afterSchema }),
    )
    expect(nestedNotResult.diffs).toHaveLength(1) // added pattern inside nested /not
    expect(nestedNotResult.diffs[0].type).toBe(breaking)

    // Repeated call with cached OpenAPI rule tree produces the same classification
    const repeatedResponseResult = apiDiff(
      createOpenApiWithNot('response', beforeSchema),
      createOpenApiWithNot('response', afterSchema),
    )
    expect(repeatedResponseResult.diffs).toHaveLength(1) // added pattern inside response /not
    expect(repeatedResponseResult.diffs[0].type).toBe(breaking)
  })

  it('reuses cached root transformation when transformCompareRules receives the same root object again', () => {
    const rootRules: CompareRules = {
      $: [breaking, nonBreaking, breaking],
      '/nested': { $: [nonBreaking, breaking, breaking] },
    }
    const spyTransformer = jest.fn<CompareRules, [CompareRules]>((value) =>
      reverseClassifyRuleTransformer(value),
    )

    const first = transformCompareRules(rootRules, spyTransformer)
    const second = transformCompareRules(rootRules, spyTransformer)

    expect(second).toBe(first)
    expect(spyTransformer).toHaveBeenCalledTimes(2) // root + /nested, computed once
  })
})
