import type { ClassKey } from '@netcracker/qubership-apihub-next-data-model/shared/javaapi/types/class-key'

const sampleFiles = import.meta.glob(
  '../../../../samples/javaapi/*.json',
  { query: '?raw', import: 'default', eager: true },
) as Record<string, string>

function loadSample(fileName: string): unknown {
  const entry = Object.entries(sampleFiles).find(([path]) => path.endsWith(`/${fileName}`))
  if (!entry) {
    throw new Error(`Sample not found: ${fileName}`)
  }
  return JSON.parse(entry[1])
}

export const API_REPORT = loadSample('api-report.json')
export const API_DIFF = loadSample('api-diff.json')
export const API_REPORT_ENRICHED = loadSample('api-report-enriched.json')
export const API_DIFF_ENRICHED = loadSample('api-diff-enriched.json')

// The key names a Java class. It lives in a .ts file because the CSS-isolation lint rule reads any `className`
// property in a .tsx file as a CSS class.
export function javaClassKey(className: string): ClassKey {
  return { className: className }
}
