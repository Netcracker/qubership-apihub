import type { JavaApiTypeKind } from '@netcracker/qubership-apihub-api-doc-viewer'

import type { LibraryClassKind } from '@portal/entities/libraries'

export const LIBRARY_CLASS_TYPE_KINDS: Readonly<Record<LibraryClassKind, JavaApiTypeKind>> = {
  class: 'CLASS',
  interface: 'INTERFACE',
  enum: 'ENUM',
  annotation: 'ANNOTATION',
  record: 'RECORD',
}

export function splitLibraryClassName(classId: string): { displayName: string; packageName: string } {
  const packageEnd = classId.lastIndexOf('.')
  return {
    displayName: classId.slice(packageEnd + 1).replace(/(?<=[^.$])\$(?=.)/g, '.'),
    packageName: classId.slice(0, Math.max(packageEnd, 0)),
  }
}
