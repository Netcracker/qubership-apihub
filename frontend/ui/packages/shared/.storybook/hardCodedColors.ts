import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import { normalizePath } from 'vite'

export type HardCodedColor = Readonly<{
  /** The color as the code writes it. */
  value: string
  /** The path from `frontend/ui/packages`. */
  file: string
  line: number
}>

const PACKAGES = ['shared', 'portal', 'agents']
const SOURCE_FILE = /\.(tsx?|css)$/
// The color constants have a story of their own; the rest never reaches the users of the applications
const IGNORED_FILE = /\/src\/(stories|mocks)\/|\.stories\.tsx$|\.test\.tsx?$|\/themes\/colors\.ts$/

const COMMENT = /(?<=^|[\s{(])\/\*[\s\S]*?\*\/|(?<=^|\s)\/\/.*$/gm
const COLOR = new RegExp(
  [
    /#(?:[\da-f]{8}|[\da-f]{6}|[\da-f]{3,4})\b/,
    /(?:rgb|hsl)a?\([\d\s.,/%]+\)/,
    // A color name counts only as a whole string, since the same words stand in texts and identifiers
    /(?<=(["'`]))(?:white|black|gr[ae]y|red|green|blue|orange|yellow)(?=\1)/,
  ].map(({ source }) => source).join('|'),
  'gi',
)

/** Finds the colors written as literals in the sources of the UI packages, comments left out. */
export function findHardCodedColors(packagesDir: string): HardCodedColor[] {
  return PACKAGES.flatMap(packageName => {
    const sourceDir = join(packagesDir, packageName, 'src')
    return readdirSync(sourceDir, { recursive: true, encoding: 'utf8' })
      .map(path => `${packageName}/src/${normalizePath(path)}`)
      .filter(file => SOURCE_FILE.test(file) && !IGNORED_FILE.test(file))
      .flatMap(file => findColorsInFile(packagesDir, file))
  })
}

function findColorsInFile(packagesDir: string, file: string): HardCodedColor[] {
  return readFileSync(join(packagesDir, file), 'utf8')
    // Keeps the line breaks, so that the line numbers stay correct
    .replace(COMMENT, comment => comment.replace(/[^\n]/g, ''))
    .split('\n')
    .flatMap((text, index) => {
      const matches = [...text.matchAll(COLOR)]
      return matches.map(([value]) => ({ value: value, file: file, line: index + 1 }))
    })
}
