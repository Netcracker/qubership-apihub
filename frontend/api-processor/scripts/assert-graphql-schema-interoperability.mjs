import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { graphqlSync, getIntrospectionQuery, introspectionFromSchema } from 'graphql'

const scriptDir = path.dirname(fileURLToPath(import.meta.url))
const esmDir = path.resolve(scriptDir, '../dist/esm')

// Bundlers resolve 'graphql' to its ESM entry while explicit 'graphql/*.js' subpaths load CJS,
// splitting graphql into two runtime instances in browser builds.
for (const entry of readdirSync(esmDir)) {
  if (!entry.endsWith('.js')) { continue }
  const content = readFileSync(path.join(esmDir, entry), 'utf8')
  assert.doesNotMatch(
    content,
    /['"]graphql\//,
    `${entry} must import only from 'graphql' to avoid ESM/CJS dual-package splits in browser bundles`,
  )
}

// The ES bundle targets browsers; its bundled dependencies resolve their global object through self.
globalThis.self = globalThis
const { buildGraphQLSchema } = await import('../dist/esm/api-processor.es.js')

const require = createRequire(import.meta.url)
const { buildGraphQLSchema: buildCommonJsSchema } = require('../dist/cjs/src/index.js')
const source = `
  extend schema @link(url: "https://specs.apollo.dev/federation/v2.9", import: ["@shareable"])
  type Query { product: String @shareable }
`

// Hosts pass schemas to their own graphql instance, including GraphiQL's introspection helpers.
for (const buildSchema of [buildGraphQLSchema, buildCommonJsSchema]) {
  const schema = buildSchema(source)
  assert.equal(introspectionFromSchema(schema).__schema.queryType.name, 'Query')
  const result = graphqlSync({ schema, source: getIntrospectionQuery() })
  assert.equal(result.errors, undefined)
  assert.equal(result.data.__schema.queryType.name, 'Query')
}
