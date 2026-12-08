import { GRAPHQL_FILE_EXTENSION, JSON_FILE_EXTENSION } from '../../utils/files'
import { INTROSPECTION_SPEC_VIEW_MODE } from '../SpecViewToggler'
import { transformGraphQlSpec } from './transformGraphQlSpec'

jest.mock('../../utils/files', () => ({
  GRAPHQL_FILE_EXTENSION: '.graphql',
  JSON_FILE_EXTENSION: '.json',
  findGraphQlSpecType: () => 'graphql-schema',
}))

test('converts linked federation SDL to introspection for the specification preview', () => {
  const result = transformGraphQlSpec(
    `
    extend schema @link(url: "https://specs.apollo.dev/federation/v2.9", import: ["@shareable"])
    type Query { product: String @shareable }
  `,
    GRAPHQL_FILE_EXTENSION,
    INTROSPECTION_SPEC_VIEW_MODE,
  )

  expect(result.error).toBeUndefined()
  expect(result.extension).toBe(JSON_FILE_EXTENSION)
  expect(JSON.parse(result.value).__schema.queryType.name).toBe('Query')
})

test('returns an explicit preview error for invalid SDL instead of throwing during rendering', () => {
  const result = transformGraphQlSpec(
    'type Query { product: Missing }',
    GRAPHQL_FILE_EXTENSION,
    INTROSPECTION_SPEC_VIEW_MODE,
  )

  expect(result.error).toContain('Unknown type "Missing"')
})
