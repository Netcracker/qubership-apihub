import { existsSync, globSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import postcss, { type Rule } from 'postcss'
import ts from 'typescript'

it('keeps parent-relative imports out of component stylesheets', () => {
  const componentsPath = resolve(__dirname, '../src/components')
  const files = globSync('**/*.css', { cwd: componentsPath, exclude: ['shared-styles/**'] })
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
const declarationsPath = resolve(__dirname, '../dist/index.d.ts')

describe('dist/style.css', () => {
  let fontFaceCount = 0
  const rules: Rule[] = []

  beforeAll(() => {
    expect(existsSync(stylePath)).toBe(true)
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

describe('dist/index.d.ts', () => {
  it('bundles public declarations without internal or workspace module specifiers', () => {
    expect(existsSync(declarationsPath)).toBe(true)
    const dts = readFileSync(declarationsPath, 'utf8')
    const info = ts.preProcessFile(dts, true, true)
    const importSpecifiers = info.importedFiles.map(file => file.fileName)
    expect(importSpecifiers.length).toBeGreaterThan(0)
    expect(importSpecifiers.every(specifier => specifier === 'react')).toBe(true)
    expect(info.referencedFiles).toEqual([])
    expect(info.typeReferenceDirectives).toEqual([])
    expect(info.libReferenceDirectives).toEqual([])
    expect(dts).toContain('export declare type JavaElementIconProps')
    expect(dts).toContain('export declare type JavaElementIconSize')
  })
})
