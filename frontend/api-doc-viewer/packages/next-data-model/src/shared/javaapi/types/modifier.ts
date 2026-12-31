export const JavaApiModifiers = {
  PUBLIC: 'public',
  PROTECTED: 'protected',
  ABSTRACT: 'abstract',
  STATIC: 'static',
  FINAL: 'final',
  DEFAULT: 'default',
  SYNCHRONIZED: 'synchronized',
  TRANSIENT: 'transient',
  VOLATILE: 'volatile',
} as const

export type JavaApiModifier = typeof JavaApiModifiers[keyof typeof JavaApiModifiers]
