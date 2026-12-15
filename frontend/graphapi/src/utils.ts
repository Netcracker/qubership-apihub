import { DIRECTIVE_OCCURRENCE_SEPARATOR } from './constants'

export function getDirectiveName(key: string): string {
  return key.split(DIRECTIVE_OCCURRENCE_SEPARATOR)[0]
}
