import type { JavaApiTypeKind } from '../../../model/javaapi/tree/node-value'

export type JavaApiTypeReference = {
  readonly qualifiedName: string
  readonly className?: string
  readonly typeKind?: JavaApiTypeKind
}
