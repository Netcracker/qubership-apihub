import type { JavaApiTypeKind } from '../../../model/javaapi/tree/node-value'

// builds the href of another class of the same artifact, by its binary name
export type JavaApiNavigationLinkBuilder = (className: string, typeKind?: JavaApiTypeKind) => string
