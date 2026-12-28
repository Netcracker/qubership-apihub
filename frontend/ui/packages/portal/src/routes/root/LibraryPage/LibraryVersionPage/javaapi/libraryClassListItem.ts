import type { JavaModifier, LibraryChangeSeverity, LibraryChangeStatus } from '@portal/entities/libraries'

import type { LIBRARY_CLASS_TYPE_KINDS } from './libraryClassPresentation'

export type LibraryChangeAction = LibraryChangeStatus

export type LibraryChangeDescription = Readonly<{
  severity: LibraryChangeSeverity
  description: string
  typeChange?: true
}>

export type LibraryClassListItem = Readonly<{
  className: string
  displayName: string
  packageName: string
  typeKind: typeof LIBRARY_CLASS_TYPE_KINDS[keyof typeof LIBRARY_CLASS_TYPE_KINDS]
  modifiers?: readonly JavaModifier[]
  deprecated?: boolean
  memberCount: number
  memberKindCounts: Readonly<Record<'FIELD' | 'CONSTRUCTOR' | 'METHOD', number>>
  changeCounts: Readonly<Record<LibraryChangeSeverity, number>>
  changeAction?: LibraryChangeAction
  changes: readonly LibraryChangeDescription[]
}>
