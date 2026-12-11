import { cn } from '@apihub/utils/common/cn'
import {
  toJavaBaseTypeName,
  toJavaCanonicalTypeName,
  toJavaSimpleTypeName,
} from '@netcracker/qubership-apihub-next-data-model/shared/javaapi/type-names'
import { FC, memo, useMemo } from 'react'
import { useJavaClassViewerContext } from './JavaClassViewerContext'
import { JavaElementIcon } from './JavaElementIcon'

type TypeReferenceProps = {
  // binary type name, e.g. `org.example.Outer$Inner[]`
  type: string
  showIcon?: boolean
}

// Renders a simple type name; a class of the same artifact becomes a navigation link
export const TypeReference: FC<TypeReferenceProps> = memo<TypeReferenceProps>(({ type, showIcon = true }) => {
  const { navigationLinkBuilder, navigationLinkComponent: NavigationLink, typeReferences } =
    useJavaClassViewerContext()
  const baseName = toJavaBaseTypeName(type)
  const typeReference = typeReferences.get(baseName)
  const targetClassName = typeReference?.className
  const targetTypeKind = typeReference?.typeKind
  const hasIcon = Boolean(showIcon && targetTypeKind)
  const displayType = targetClassName ? `${targetClassName}${type.slice(baseName.length)}` : type
  const label = toJavaSimpleTypeName(displayType)
  const title = toJavaCanonicalTypeName(displayType)
  const href = useMemo(
    () => navigationLinkBuilder && targetClassName ? navigationLinkBuilder(targetClassName, targetTypeKind) : undefined,
    [navigationLinkBuilder, targetClassName, targetTypeKind],
  )

  if (!href) {
    return <span className={cn('java-type-reference')} title={title}>{label}</span>
  }
  return (
    <NavigationLink
      href={href}
      title={title}
      className={cn('java-type-reference java-type-reference_link', hasIcon && 'java-type-reference_with-icon')}
    >
      {hasIcon && targetTypeKind && <JavaElementIcon kind={targetTypeKind} size="compact" />}
      {label}
    </NavigationLink>
  )
})
