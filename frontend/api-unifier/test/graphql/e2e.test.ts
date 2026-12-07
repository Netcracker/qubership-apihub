import { denormalize, normalize, NormalizeOptions } from '../../src'
import { graphapi, TEST_DEFAULTS_FLAG, TEST_INLINE_REFS_FLAG, TEST_ORIGINS_FLAG } from '../helpers'
import { GRAPH_API_NODE_KIND_ENUM, GRAPH_API_VERSION, isGraphApiDirectives } from '@netcracker/qubership-apihub-graphapi'

describe('GraphAPI', () => {
  it('resolves schema directive references and retains synthetic definitions through validation', () => {
    const graphApi = graphapi`
      directive @link(url: String) repeatable on SCHEMA
      schema @link(url: "first") @link(url: "second") { query: Query }
      type Query { product: String }
    `
    graphApi.components!.directives!.link.synthetic = true
    const options = { validate: true, unify: true, inlineRefsFlag: TEST_INLINE_REFS_FLAG }
    const result = normalize(graphApi, options) as typeof graphApi
    expect(isGraphApiDirectives(result.directives)).toBe(true)
    expect(result.directives?.link.definition).toMatchObject({
      synthetic: true, locations: ['SCHEMA'], [TEST_INLINE_REFS_FLAG]: ['#/components/directives/link'],
    })
    expect(denormalize(result, options)).toMatchObject({ directives: { link: { definition: { synthetic: true } } } })
  })

  it('normalize-denormalize', () => {
    const graphApi = graphapi`
      type Query {
        rpc: Shared
      }
      enum Shared {
        V
      }  
    `
    const options = {
      inlineRefsFlag: TEST_INLINE_REFS_FLAG,
      originsFlag: TEST_ORIGINS_FLAG,
      defaultsFlag: TEST_DEFAULTS_FLAG,
      unify: true,
      validate: true
    } satisfies NormalizeOptions
    const result = denormalize(normalize(graphApi, options), options)
    const expected = {
      graphapi: GRAPH_API_VERSION,
      queries: {
        rpc: {
          output: {
            typeDef: null as any,
          },
        },
      },
      components: {
        enums: {
          Shared: {
            title: 'Shared',
            type: {
              kind: GRAPH_API_NODE_KIND_ENUM,
              values: {
                V: {},
              },
            },
          },
        },
      },
    }
    expected.queries.rpc.output.typeDef = expected.components.enums.Shared
    expect(result).toEqual(expected)
  })
})
