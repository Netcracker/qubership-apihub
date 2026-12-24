import { type JavaApiModifier, JavaApiModifiers } from '../types/modifier'

const MODIFIERS: ReadonlySet<string> = new Set(Object.values(JavaApiModifiers))

export function isJavaApiModifier(value: unknown): value is JavaApiModifier {
  return typeof value === 'string' && MODIFIERS.has(value)
}
