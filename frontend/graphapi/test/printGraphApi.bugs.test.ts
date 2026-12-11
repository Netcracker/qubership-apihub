import { buildSchema, DirectiveLocation, getDirectiveValues, GraphQLDeprecatedDirective } from "graphql"
import { GRAPH_API_VERSION } from "../src/constants"
import { printGraphApi } from "../src/print-graph-api"
import { GraphApiSchema } from "../src/types"
import { buildGraphApi, GRAPH_API_BUILD_MODE_INTROSPECTION, GRAPH_API_BUILD_MODE_SCHEMA } from "./helpers/build-graphApi"
import { DEFAULT_DIRECTIVES } from "./resources/default-directives"

describe('bugs in printing GraphAPI', () => {
  describe('built-in directive definitions', () => {
    const PLAIN_SCHEMA = 'type Query { ok: String }'
    const DEPRECATED_LOCATIONS = GraphQLDeprecatedDirective.locations.join(' | ')
    const OVERRIDDEN_DEPRECATED_HEADER = 'directive @deprecated(reason: String = "No longer supported") on OBJECT | FIELD_DEFINITION'
    const ALL_OVERRIDDEN_BUILT_INS = `
      ${OVERRIDDEN_DEPRECATED_HEADER}
      directive @specifiedBy(url: String!) on SCALAR | OBJECT
      directive @include(if: Boolean!) on FIELD_DEFINITION
      directive @skip(if: Boolean!) on FIELD_DEFINITION
      directive @oneOf on OBJECT
      ${PLAIN_SCHEMA}
    `

    it('should preserve deprecated overrides after building an unrelated plain schema', () => {
      const overridden = buildGraphApi(`
        directive @deprecated(reason: String = "No longer supported") on
          FIELD_DEFINITION | ARGUMENT_DEFINITION | INPUT_FIELD_DEFINITION | ENUM_VALUE | OBJECT | INPUT_OBJECT | UNION
        type Product @deprecated(reason: "Use Item") { id: ID }
        input ProductInput @deprecated(reason: "Use ItemInput") { id: ID }
        union SearchResult @deprecated(reason: "Use Result") = Product
        type Query { search(input: ProductInput): SearchResult }
      `)
      buildGraphApi(PLAIN_SCHEMA)

      const printed = printGraphApi(overridden)

      expect(printed).toContain('type Product @deprecated(reason: "Use Item")')
      expect(printed).toContain('input ProductInput @deprecated(reason: "Use ItemInput")')
      expect(printed).toContain('union SearchResult @deprecated(reason: "Use Result")')
      expect(printed).toContain('directive @deprecated')
      expect(() => buildGraphApi(printed)).not.toThrow()
    })

    it('should print a deprecated override from a standalone GraphAPI document', () => {
      buildGraphApi(PLAIN_SCHEMA)
      const standaloneGraphApi: GraphApiSchema = {
        graphapi: GRAPH_API_VERSION,
        components: {
          directives: {
            deprecated: {
              ...DEFAULT_DIRECTIVES.deprecated,
              locations: [...DEFAULT_DIRECTIVES.deprecated.locations, DirectiveLocation.OBJECT],
            },
          },
        },
      }

      expect(printGraphApi(standaloneGraphApi)).toContain('directive @deprecated')
    })

    // Explicit declarations must survive printing even when their signature matches a built-in.
    // The standard-description case checks that preservation does not depend on custom text.
    it.each([
      ['custom', 'Use this directive for legacy fields.', 'Explain what callers should use instead.'],
      ['standard', GraphQLDeprecatedDirective.description!, GraphQLDeprecatedDirective.args[0].description!],
    ])('should preserve an explicit deprecated declaration with %s descriptions', (_, description, reasonDescription) => {
      const schema = buildGraphApi(`
        ${JSON.stringify(description)}
        directive @deprecated(${JSON.stringify(reasonDescription)} reason: String = "No longer supported")
          on ${GraphQLDeprecatedDirective.locations.join(' | ')}
        type Query { old: String @deprecated }
      `)

      const printed = printGraphApi(schema)
      const declaration = buildSchema(printed).getDirective('deprecated')

      expect(declaration?.astNode).toBeDefined()
      expect(declaration?.description).toBe(description)
      expect(declaration?.args[0].description).toBe(reasonDescription)
    })

    it('should print a standalone deprecated declaration with no reason argument', () => {
      const schema: GraphApiSchema = {
        graphapi: GRAPH_API_VERSION,
        components: {
          directives: {
            deprecated: { title: 'deprecated', locations: [...GraphQLDeprecatedDirective.locations] },
          },
        },
      }

      expect(printGraphApi(schema)).toContain('directive @deprecated')
    })

    it('should omit the standard deprecated declaration after building another schema with an override', () => {
      const standardSchema = buildGraphApi('type Query { old: String @deprecated(reason: "legacy") }')
      buildGraphApi(`${OVERRIDDEN_DEPRECATED_HEADER}\n${PLAIN_SCHEMA}`)

      const printed = printGraphApi(standardSchema)

      expect(printed).toContain('old: String @deprecated(reason: "legacy")')
      expect(printed).not.toContain('directive @deprecated')
    })

    it('should omit normalized standard built-in directive definitions after building overrides', () => {
      const normalizedGraphApi: GraphApiSchema = {
        graphapi: GRAPH_API_VERSION,
        components: {
          directives: Object.fromEntries(Object.entries(DEFAULT_DIRECTIVES).map(([directiveName, directive]) => [
            directiveName,
            {
              ...directive,
              description: 'Normalized directive description',
              repeatable: false,
              directives: {},
              locations: [...directive.locations].reverse(),
              args: Object.fromEntries(Object.entries(directive.args ?? {}).map(([argName, arg]) => [
                argName,
                {
                  ...arg,
                  description: 'Normalized argument description',
                  nullable: arg.nullable ?? true,
                  directives: {},
                },
              ])),
            },
          ])),
        },
      }
      buildGraphApi(ALL_OVERRIDDEN_BUILT_INS)

      expect(printGraphApi(normalizedGraphApi)).toBe('')
    })

    it('should omit a synthetic built-in directive definition even after building a built-in override', () => {
      buildGraphApi(`${OVERRIDDEN_DEPRECATED_HEADER}\n${PLAIN_SCHEMA}`)
      const syntheticGraphApi: GraphApiSchema = {
        graphapi: GRAPH_API_VERSION,
        components: {
          directives: {
            deprecated: { title: 'deprecated', locations: [DirectiveLocation.OBJECT], synthetic: true },
          },
        },
      }

      expect(printGraphApi(syntheticGraphApi)).toBe('')
    })

    it.each([
      {
        change: 'narrowed locations',
        name: 'deprecated',
        definition: 'directive @deprecated(reason: String = "No longer supported") on FIELD_DEFINITION',
      },
      {
        change: 'repeatability',
        name: 'deprecated',
        definition: `directive @deprecated(reason: String = "No longer supported") repeatable on ${DEPRECATED_LOCATIONS}`,
      },
      {
        change: 'argument default',
        name: 'deprecated',
        definition: `directive @deprecated(reason: String = "Custom") on ${DEPRECATED_LOCATIONS}`,
      },
      {
        change: 'argument directives',
        name: 'deprecated',
        definition: `
          directive @custom on ARGUMENT_DEFINITION
          directive @deprecated(reason: String = "No longer supported" @custom) on ${DEPRECATED_LOCATIONS}
        `,
      },
      {
        change: 'argument nullability',
        name: 'specifiedBy',
        definition: 'directive @specifiedBy(url: String) on SCALAR',
      },
      {
        change: 'argument type',
        name: 'include',
        definition: 'directive @include(if: String!) on FIELD | FRAGMENT_SPREAD | INLINE_FRAGMENT',
      },
      {
        change: 'different location',
        name: 'skip',
        definition: 'directive @skip(if: Boolean!) on FIELD_DEFINITION',
      },
      {
        change: 'extra argument',
        name: 'oneOf',
        definition: 'directive @oneOf(enabled: Boolean) on INPUT_OBJECT',
      },
    ])('should print standalone @$name with $change', ({ name, definition }) => {
      const overridden = buildGraphApi(definition)
      // Exercise signature matching without the explicit declaration marker.
      delete overridden.components!.directives![name].explicitBuiltIn

      expect(printGraphApi(overridden)).toContain(`directive @${name}`)
    })
  })

  it('should print schema directives when no root operation types are defined', () => {
    const original = `
      directive @link(url: String, import: [String]) repeatable on SCHEMA
      directive @key(fields: String) repeatable on OBJECT
      extend schema @link(url: "https://specs.apollo.dev/federation/v2.9", import: ["@key"])
      type Product @key(fields: "id") { id: ID! }
    `
    const actual = printGraphApi(buildGraphApi(original))

    expect(actual).toContain('extend schema @link')
    expect(buildGraphApi(actual).directives).toEqual({
      link: {
        definition: { $ref: '#/components/directives/link' },
        meta: { url: 'https://specs.apollo.dev/federation/v2.9', import: ['@key'] },
      },
    })
  })

  it('should print enum, enum list, and nested input-object enum directive arguments unquoted while keeping strings quoted', () => {
    const original = `
      enum Mode {
        UPPER
        LOWER
      }
      input FormatOptions {
        mode: Mode
        label: String
      }
      directive @format(value: Mode, values: [Mode], options: FormatOptions, text: String) on FIELD_DEFINITION
      type Query {
        product: String @format(value: UPPER, values: [UPPER, LOWER], options: { mode: UPPER, label: "hello" }, text: "UPPER")
      }
    `
    const actual = printGraphApi(buildGraphApi(original))

    expect(actual).toContain('value: UPPER')
    expect(actual).not.toContain('value: "UPPER"')
    expect(actual).toContain('values: [UPPER, LOWER]')
    expect(actual).toContain('options: {mode: UPPER, label: "hello"}')
    expect(actual).toContain('text: "UPPER"')

    const reparsed = buildSchema(actual)
    const fieldNode = reparsed.getQueryType()!.getFields().product.astNode!
    const directiveDef = reparsed.getDirective('format')!
    expect(getDirectiveValues(directiveDef, fieldNode)).toEqual({
      value: 'UPPER',
      values: ['UPPER', 'LOWER'],
      options: { mode: 'UPPER', label: 'hello' },
      text: 'UPPER',
    })
  })

  it('should print a singleton enum argument for a list type unquoted and round-trip it', () => {
    const original = `
      enum Mode { UPPER LOWER }
      directive @format(values: [Mode]) on FIELD_DEFINITION
      type Query { product: String @format(values: UPPER) }
    `
    const actual = printGraphApi(buildGraphApi(original))

    expect(actual).toContain('values: UPPER')
    expect(actual).not.toContain('values: "UPPER"')

    const reparsed = buildSchema(actual)
    const fieldNode = reparsed.getQueryType()!.getFields().product.astNode!
    expect(getDirectiveValues(reparsed.getDirective('format')!, fieldNode)).toEqual({ values: ['UPPER'] })
  })

  it('should omit synthetic enum definitions while printing their directive arguments unquoted', () => {
    const schema = buildGraphApi(`
      enum SyntheticPurpose {
        SECURITY
        EXECUTION
      }
      directive @link(url: String, for: SyntheticPurpose) repeatable on SCHEMA
      extend schema @link(url: "https://specs.apollo.dev/federation/v2.9", for: SECURITY)
      type Query { product: String }
    `)
    schema.components!.enums!.SyntheticPurpose.synthetic = true
    schema.components!.directives!.link.synthetic = true

    const actual = printGraphApi(schema)

    expect(actual).not.toContain('enum SyntheticPurpose')
    expect(actual).toContain('for: SECURITY')
    expect(actual).not.toContain('for: "SECURITY"')
    expect(actual).toContain('url: "https://specs.apollo.dev/federation/v2.9"')
  })

  it('directive "specifiedBy" is not duplicated when other directives are present', () => {
    const expected = (
      'directive @foo on SCALAR\n' +
      '\n' +
      'scalar MyScalar @specifiedBy(url: "https://example.com/")'
    )
    const graphApi = buildGraphApi(expected)
    const actual = printGraphApi(graphApi)
    expect(actual).toBe(expected)
  })

  it('scalar description with double quotes should escape quotes properly during print', () => {
    const original = `"""
A monetary value string without a currency symbol or code. Example value: \`"100.57"\`.
"""
scalar Money`
    
    const graphApi = buildGraphApi(original)
    const actual = printGraphApi(graphApi)
    
    // The printed GraphQL should be valid and parseable
    expect(() => buildGraphApi(actual)).not.toThrow()
    
    // Verify the generated GraphQL contains properly formatted quotes
    expect(actual).toContain('`"100.57"`')
    expect(actual).toContain('scalar Money')
  })

  it('should print an input-object default value without throwing and round-trip it', () => {
    const original = `input Point {
      x: Int
      y: Int
    }
    
    type Query {
      near(p: Point = {x: 1, y: 2}): String
    }`
    const graphApi = buildGraphApi(original)

    expect(() => printGraphApi(graphApi)).not.toThrow()
    const actual = printGraphApi(graphApi)
    expect(actual).toContain('p: Point = {x: 1, y: 2}')
    expect(() => buildGraphApi(actual)).not.toThrow()
  })

  // Enum defaults lose the enum-vs-string distinction once coerced; the printer re-derives the type
  // from the schema components so enum values print unquoted (`ASC`, not `"ASC"`). Verified for both
  // build paths: of-schema stores a coerced value, of-introspection parses the literal string.
  it.each([GRAPH_API_BUILD_MODE_SCHEMA, GRAPH_API_BUILD_MODE_INTROSPECTION] as const)(
    'should print enum default values unquoted (top-level and nested), built from %s',
    (mode) => {
      const original = `enum OrderDirection {
        ASC
        DESC
      }
      
      input RepositoryOrder {
        field: String
        direction: OrderDirection
      }
      
      type Query {
        repositories(orderBy: RepositoryOrder = {field: "NAME", direction: ASC}, direction: OrderDirection = DESC): String
      }`
      const actual = printGraphApi(buildGraphApi(original, mode))

      expect(actual).toContain('orderBy: RepositoryOrder = {field: "NAME", direction: ASC}')
      expect(actual).toContain('direction: OrderDirection = DESC')
      expect(() => buildGraphApi(actual)).not.toThrow()
    }
  )

  it('should coerce scalar, wrapped and list default values from introspection instead of leaving literal strings', () => {
    const original = `type Query {
  search(count: Int = 42, rate: Float = 3.14, flag: Boolean = true, req: Int! = 7, tags: [String!] = ["a", "b"], nums: [Int!] = [1, 2]): String
}`
    const actual = printGraphApi(buildGraphApi(original, GRAPH_API_BUILD_MODE_INTROSPECTION))

    expect(actual).toBe(original)
  })

  it('should print input-object field defaults for every kind (scalar, enum, list, nested-object, list-of-list)', () => {
    const original = `enum Role {
  ADMIN
  USER
}

input Inner {
  role: Role
}

input Outer {
  inner: Inner
}

input Filter {
  id: Int
  role: Role
}

input User {
  name: String = "any"
  limit: Int = 10
  role: Role = ADMIN
  names: [String!] = ["a", "b"]
  roles: [Role!] = [ADMIN, USER]
  filter: Filter = {id: 5, role: ADMIN}
  nested: Outer = {inner: {role: ADMIN}}
  matrix: [[Filter]] = [[{id: 1, role: USER}]]
}

type Query {
  create(user: User): String
}`
    const actual = printGraphApi(buildGraphApi(original))

    // The schema is already in canonical printed form, so the dump must reproduce it verbatim.
    // One exact match pins every default kind at once — scalar, enum, list, nested-object and
    // list-of-list — plus field order and formatting, which `toContain` can't catch.
    expect(actual).toBe(original)
  })

  it('directive arguments with special characters should print correctly', () => {
    const original = `type PrivateMetafield {
  id: ID
}

type Query {
  """
  Returns a private metafield by namespace and key that belongs to the resource.
  """
  privateMetafield(
    """The namespace for the private metafield."""
    namespace: String!

    """The key for the private metafield."""
    key: String!
  ): PrivateMetafield @deprecated(reason: "Metafields created using a reserved namespace are private by default. \\n")
}`
    
    const graphApi = buildGraphApi(original)
    const actual = printGraphApi(graphApi)
    
    // The printed GraphQL should be valid and parseable
    expect(() => buildGraphApi(actual)).not.toThrow()
  })

})
