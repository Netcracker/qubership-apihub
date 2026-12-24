import { existsSync, globSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import postcss, { type Rule } from 'postcss'

it('keeps parent-relative imports out of component stylesheets', () => {
  const componentsPath = resolve(__dirname, '../src/components')
  const files = globSync('*/styles/*.css', { cwd: componentsPath, exclude: ['shared-styles/**'] })
  const parentImports: string[] = []

  for (const file of files) {
    const path = resolve(componentsPath, file)
    const css = postcss.parse(readFileSync(path, 'utf8'), { from: path })
    css.walkAtRules(/^import$/i, rule => {
      if (/^(?:url\(\s*)?['"]?(?:\.\/)*\.\.\//i.test(rule.params)) {
        parentImports.push(file + ': @import ' + rule.params)
      }
    })
  }

  expect(parentImports).toEqual([])
})

const stylePath = resolve(__dirname, '../dist/style.css')
const describeBuiltBundle = existsSync(stylePath) ? describe : describe.skip

describeBuiltBundle('dist/style.css', () => {
  let fontFaceCount = 0
  const rules: Rule[] = []

  beforeAll(() => {
    const css = postcss.parse(readFileSync(stylePath, 'utf8'), { from: stylePath })
    css.walkAtRules('font-face', () => {
      fontFaceCount++
    })
    css.walkRules(rule => {
      rules.push(rule)
    })
  })

  it('includes five font-face declarations', () => {
    expect(fontFaceCount).toBe(5)
  })

  it('includes the muted diff selector once', () => {
    const selector = '.api-doc-viewer-diffs-font-muted'
    expect(rules.filter(rule => rule.selectors.includes(selector)).length).toBe(1)
  })

  it('includes the standalone property-table title rule once', () => {
    // The grouped spacing rule in preceded-by.css is separate from the property-table rule.
    const selector = '.api-doc-viewer-property-table-entry .api-doc-viewer-title-row-content'
    expect(rules.filter(rule => rule.selector === selector).length).toBe(1)
  })

  it('gives the empty string placeholder color priority over the muted diff color', () => {
    expect(rules.flatMap(rule => rule.selectors)).toContain(
      '.api-doc-viewer-additional-info-piece > .api-doc-viewer-additional-info-piece_empty-string-placeholder',
    )
  })
})
