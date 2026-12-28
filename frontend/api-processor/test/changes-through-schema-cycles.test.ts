import { buildChangelogFromContent } from './helpers'

const ref = (name: string): object => ({ $ref: `#/components/schemas/${name}` })

const operation = (id: string, schemaName: string): object => ({
  post: {
    operationId: id,
    responses: { 200: { description: 'ok', content: { 'application/json': { schema: ref(schemaName) } } } },
  },
})

const SCHEMA_BY_PATH: Record<string, string> = { node: 'Node', value: 'Value' }

const createSpec = (minimum: number, paths: string[]): string => JSON.stringify({
  openapi: '3.0.3',
  info: { title: 'Test API', version: '1.0.0' },
  paths: Object.fromEntries(paths.map(path => [`/${path}`, operation(path, SCHEMA_BY_PATH[path])])),
  components: {
    schemas: {
      Node: {
        oneOf: [
          { type: 'array', items: ref('Value') },
          { type: 'object', properties: { size: { type: 'integer', minimum } } },
        ],
      },
      Value: {
        oneOf: [
          { type: 'integer', minimum: 0 },
          { type: 'object', properties: { node: ref('Node') } },
        ],
      },
    },
  },
})

describe('Changes that an operation reaches through a cycle of combiners', () => {
  it.each([
    [['value']],
    [['node', 'value']],
    [['value', 'node']],
  ])('reports every operation in the changelog for the paths %j', async (paths) => {
    const { comparisons } = await buildChangelogFromContent(
      `changes-through-schema-cycles-${paths.join('-')}`,
      { before: createSpec(2, paths), after: createSpec(12, paths) },
      { extension: 'json' },
    )

    const operationIds = comparisons.flatMap(({ data }) => data ?? []).map(({ operationId }) => operationId)
    expect(operationIds.sort()).toEqual(paths.map(path => `${path}-post`).sort())
  })
})
