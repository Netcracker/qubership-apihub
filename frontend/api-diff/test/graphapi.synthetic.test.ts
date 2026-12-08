import { annotation, apiDiff, breaking, CompareOptions, DiffAction } from '../src'
import { COMPARE_SCOPE_COMPONENTS, COMPARE_SCOPE_DIRECTIVE_USAGES } from '../src/graphapi'
import { TEST_DIFF_FLAG } from './helper'
import { diffsMatcher } from './helper/matchers'
import { graphapi } from './helper/utils'
import type { GraphApiSchema } from '@netcracker/qubership-apihub-graphapi'

const COMPARE_OPTIONS: CompareOptions = {
  unify: true,
  metaKey: TEST_DIFF_FLAG,
}

describe('GraphAPI federation and synthetic definitions', () => {
  it('classifies schema-level @link directive argument updates as annotation', () => {
    const before = graphapi`
      directive @link(url: String, import: [String]) repeatable on SCHEMA
      extend schema @link(url: "https://specs.apollo.dev/federation/v2.3", import: ["@shareable"])
      type Query { product: String }
    `
    const after = graphapi`
      directive @link(url: String, import: [String]) repeatable on SCHEMA
      extend schema @link(url: "https://specs.apollo.dev/federation/v2.9", import: ["@shareable"])
      type Query { product: String }
    `

    const { diffs } = apiDiff(before, after, COMPARE_OPTIONS)

    expect(diffs).toHaveLength(1) // schema @link url argument changed
    expect(diffs).toEqual(diffsMatcher([
      expect.objectContaining({
        action: DiffAction.replace,
        type: annotation,
        scope: COMPARE_SCOPE_DIRECTIVE_USAGES,
        beforeDeclarationPaths: [['directives', 'link', 'meta', 'url']],
        afterDeclarationPaths: [['directives', 'link', 'meta', 'url']],
      }),
    ]))
  })

  it('ignores internal synthetic flags on directives and scalars', () => {
    const before: GraphApiSchema = graphapi`
      directive @key(fields: String) repeatable on OBJECT
      scalar FieldSet
      type Query { product(fields: FieldSet): Product }
      type Product @key(fields: "id") { id: ID! }
    `
    const after: GraphApiSchema = graphapi`
      directive @key(fields: String) repeatable on OBJECT
      scalar FieldSet
      type Query { product(fields: FieldSet): Product }
      type Product @key(fields: "id") { id: ID! }
    `
    after.components!.directives!.key.synthetic = true
    after.components!.scalars!.FieldSet.synthetic = true

    const { diffs } = apiDiff(before, after, COMPARE_OPTIONS)

    expect(diffs).toEqual([])
  })

  it('does not report a breaking change when migrating a local schema directive to a synthetic linked directive', () => {
    const before: GraphApiSchema = graphapi`
      directive @key(fields: String) on OBJECT
      type Query { product: Product }
      type Product @key(fields: "id") { id: ID! }
    `
    const after: GraphApiSchema = graphapi`
      directive @link(url: LinkedDirectiveValue, import: LinkedDirectiveValue) repeatable on SCHEMA
      directive @key(fields: LinkedDirectiveValue) repeatable on OBJECT
      scalar LinkedDirectiveValue
      extend schema @link(url: "https://specs.apollo.dev/federation/v2.9", import: ["@key"])
      type Query { product: Product }
      type Product @key(fields: "id") { id: ID! }
    `
    after.components!.directives!.link.synthetic = true
    after.components!.directives!.key.synthetic = true
    after.components!.scalars!.LinkedDirectiveValue.synthetic = true

    const { diffs } = apiDiff(before, after, COMPARE_OPTIONS)

    expect(diffs.filter(diff => diff.type === breaking)).toEqual([])
    expect(diffs.filter(diff => diff.scope === COMPARE_SCOPE_COMPONENTS)).toEqual([])
    expect(
      diffs.filter(diff => [
        ...('beforeDeclarationPaths' in diff ? diff.beforeDeclarationPaths : []),
        ...('afterDeclarationPaths' in diff ? diff.afterDeclarationPaths : []),
      ].some(path => path.includes('synthetic'))),
    ).toEqual([])
  })

  it('suppresses synthetic component diffs when adding or removing a linked schema', () => {
    const plain: GraphApiSchema = graphapi`
      type Query { product: String }
    `
    const linked: GraphApiSchema = graphapi`
      enum LinkedDirectiveEnum_link_for { SECURITY }
      scalar LinkedDirectiveValue
      directive @link(url: LinkedDirectiveValue, for: LinkedDirectiveEnum_link_for, import: LinkedDirectiveValue) repeatable on SCHEMA
      directive @shareable repeatable on FIELD_DEFINITION
      extend schema @link(url: "https://specs.apollo.dev/federation/v2.9", for: SECURITY, import: ["@shareable"])
      type Query { product: String @shareable }
    `
    linked.components!.directives!.link.synthetic = true
    linked.components!.directives!.shareable.synthetic = true
    linked.components!.scalars!.LinkedDirectiveValue.synthetic = true
    linked.components!.enums!.LinkedDirectiveEnum_link_for.synthetic = true

    for (const [before, after, expectedAction] of [
      [plain, linked, DiffAction.add],
      [linked, plain, DiffAction.remove],
    ] as const) {
      const { diffs } = apiDiff(before, after, COMPARE_OPTIONS)

      expect(diffs.filter(diff => diff.scope === COMPARE_SCOPE_COMPONENTS)).toEqual([])
      expect(diffs.filter(diff => diff.type === breaking)).toEqual([])
      expect(diffs.some(diff => diff.scope === COMPARE_SCOPE_DIRECTIVE_USAGES && diff.action === expectedAction)).toBe(true)
    }
  })

  it('reports only an annotation diff when a synthetic enum behind @link(for:) changes values', () => {
    const before: GraphApiSchema = graphapi`
      enum LinkedDirectiveEnum_link_for { SECURITY }
      scalar LinkedDirectiveValue
      directive @link(url: LinkedDirectiveValue, for: LinkedDirectiveEnum_link_for) repeatable on SCHEMA
      extend schema @link(url: "https://specs.apollo.dev/federation/v2.9", for: SECURITY)
      type Query { product: String }
    `
    const after: GraphApiSchema = graphapi`
      enum LinkedDirectiveEnum_link_for { EXECUTION }
      scalar LinkedDirectiveValue
      directive @link(url: LinkedDirectiveValue, for: LinkedDirectiveEnum_link_for) repeatable on SCHEMA
      extend schema @link(url: "https://specs.apollo.dev/federation/v2.9", for: EXECUTION)
      type Query { product: String }
    `
    before.components!.directives!.link.synthetic = true
    before.components!.scalars!.LinkedDirectiveValue.synthetic = true
    before.components!.enums!.LinkedDirectiveEnum_link_for.synthetic = true
    after.components!.directives!.link.synthetic = true
    after.components!.scalars!.LinkedDirectiveValue.synthetic = true
    after.components!.enums!.LinkedDirectiveEnum_link_for.synthetic = true

    const { diffs } = apiDiff(before, after, COMPARE_OPTIONS)

    expect(diffs).toHaveLength(1) // only @link(for:) meta value changed
    expect(diffs).toEqual(diffsMatcher([
      expect.objectContaining({
        action: DiffAction.replace,
        type: annotation,
        scope: COMPARE_SCOPE_DIRECTIVE_USAGES,
        beforeDeclarationPaths: [['directives', 'link', 'meta', 'for']],
        afterDeclarationPaths: [['directives', 'link', 'meta', 'for']],
      }),
    ]))
  })

  it('still reports a breaking change when an operation argument changes from a synthetic imported scalar to String', () => {
    const before: GraphApiSchema = graphapi`
      scalar FieldSet
      type Query {
        product(fields: FieldSet): String
        other(fields: FieldSet): String
      }
    `
    const after: GraphApiSchema = graphapi`
      scalar FieldSet
      type Query {
        product(fields: String): String
        other(fields: FieldSet): String
      }
    `
    before.components!.scalars!.FieldSet.synthetic = true
    after.components!.scalars!.FieldSet.synthetic = true

    const { diffs } = apiDiff(before, after, COMPARE_OPTIONS)

    expect(diffs.some(diff => diff.type === breaking)).toBe(true)
  })
})
