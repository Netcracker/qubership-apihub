import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import postcss, { type Rule } from 'postcss'
import { JAVA_ELEMENT_ICONS } from '../src/utils/javaapi/element-icon-config'

const cssPath = resolve(__dirname, '../src/components/shared-styles/colors/javaapi.css')
const css = postcss.parse(readFileSync(cssPath, 'utf8'), { from: cssPath })
const rules: Rule[] = []
css.walkRules(rule => {
  rules.push(rule)
})

describe('Java API viewer colors', () => {
  it.each(Object.entries(JAVA_ELEMENT_ICONS))('defines a hex background color for %s', (_kind, { iconClass }) => {
    const rule = rules.find(rule => rule.selectors.includes(`.${iconClass}`))
    let background: string | undefined
    rule?.walkDecls('background-color', declaration => {
      background = declaration.value
    })
    expect(background).toMatch(/^#(?:[\da-f]{3}|[\da-f]{4}|[\da-f]{6}|[\da-f]{8})$/i)
  })

  it.each(['.java-type-reference-link', '.java-type-reference-link:hover'])('defines the %s rule', selector => {
    expect(rules.flatMap(rule => rule.selectors)).toContain(selector)
  })
})
