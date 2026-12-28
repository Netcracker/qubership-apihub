import {
  JAVA_API_MEMBER_KIND_TITLES,
  JAVA_API_TYPE_KIND_TITLES,
  type JavaApiMemberKind,
  JavaApiMemberKinds,
  type JavaApiTypeKind,
  JavaApiTypeKinds,
} from '@netcracker/qubership-apihub-next-data-model/model/javaapi/tree/node-value'

export type JavaElementIconKind = JavaApiTypeKind | JavaApiMemberKind
export type JavaElementIconSize = 'default' | 'compact'

type JavaElementIconConfig = Readonly<{
  letter: string
  iconClass: string
  title: string
}>

export const JAVA_ELEMENT_ICONS: Readonly<Record<JavaElementIconKind, JavaElementIconConfig>> = {
  [JavaApiTypeKinds.CLASS]: {
    letter: 'C',
    iconClass: 'java-element-icon-class',
    title: JAVA_API_TYPE_KIND_TITLES.CLASS,
  },
  [JavaApiTypeKinds.INTERFACE]: {
    letter: 'I',
    iconClass: 'java-element-icon-interface',
    title: JAVA_API_TYPE_KIND_TITLES.INTERFACE,
  },
  [JavaApiTypeKinds.ENUM]: {
    letter: 'E',
    iconClass: 'java-element-icon-enum',
    title: JAVA_API_TYPE_KIND_TITLES.ENUM,
  },
  [JavaApiTypeKinds.ANNOTATION]: {
    letter: '@',
    iconClass: 'java-element-icon-annotation',
    title: JAVA_API_TYPE_KIND_TITLES.ANNOTATION,
  },
  [JavaApiTypeKinds.RECORD]: {
    letter: 'R',
    iconClass: 'java-element-icon-record',
    title: JAVA_API_TYPE_KIND_TITLES.RECORD,
  },
  [JavaApiMemberKinds.NESTED_CLASS]: {
    letter: 'C',
    iconClass: 'java-element-icon-class',
    title: JAVA_API_MEMBER_KIND_TITLES.NESTED_CLASS,
  },
  [JavaApiMemberKinds.ENUM_CONSTANT]: {
    letter: 'e',
    iconClass: 'java-element-icon-enum',
    title: JAVA_API_MEMBER_KIND_TITLES.ENUM_CONSTANT,
  },
  [JavaApiMemberKinds.FIELD]: {
    letter: 'f',
    iconClass: 'java-element-icon-field',
    title: JAVA_API_MEMBER_KIND_TITLES.FIELD,
  },
  [JavaApiMemberKinds.CONSTRUCTOR]: {
    letter: 'c',
    iconClass: 'java-element-icon-method',
    title: JAVA_API_MEMBER_KIND_TITLES.CONSTRUCTOR,
  },
  [JavaApiMemberKinds.METHOD]: {
    letter: 'm',
    iconClass: 'java-element-icon-method',
    title: JAVA_API_MEMBER_KIND_TITLES.METHOD,
  },
}
