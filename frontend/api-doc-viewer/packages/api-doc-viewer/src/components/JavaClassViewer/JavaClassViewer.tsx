import { type FC, memo, useMemo } from 'react'

import { createBuildingServiceLogger, JavaApiTreeBuilder } from '@netcracker/qubership-apihub-next-data-model'
import { JAVA_API_LOG_PREFIX } from '@netcracker/qubership-apihub-next-data-model/building-service/javaapi/shared/javaapi-spec-transformer'
import { JavaTypeReferences } from '@netcracker/qubership-apihub-next-data-model/shared/javaapi/type-references'
import type { ClassKey } from '@netcracker/qubership-apihub-next-data-model/shared/javaapi/types/class-key'
import type { JavaApiNavigationLinkBuilder } from '@netcracker/qubership-apihub-next-data-model/shared/javaapi/types/navigation-link-builder'

import { cn } from '@apihub/utils/common/cn'
import { LayoutModeContext } from '@apihub/contexts/LayoutModeContext'
import { LevelContext } from '@apihub/contexts/LevelContext'
import { DOCUMENT_LAYOUT_MODE } from '@apihub/types/LayoutMode'
import { isJavaApiClassNode } from '@apihub/utils/javaapi/node-type-checkers'
import '../../index.css'
import { ErrorBoundary } from '../services/ErrorBoundary'
import { ErrorBoundaryFallback } from '../services/ErrorBoundaryFallback'
import {
  DefaultNavigationLink,
  type NavigationLinkComponent,
} from '../shared-components/DefaultNavigationLink/DefaultNavigationLink'
import '../shared-styles/diffs/index.css'
import '../shared-styles/property-table-subheader.css'
import '../shared-styles/property-table.css'
import '../shared-styles/preceded-by.css'
import { ClassNodeViewer } from './ClassNodeViewer'
import { JavaClassViewerContext } from './JavaClassViewerContext'
import './styles/index.css'

export type JavaClassViewerProps = {
  // jdiff document (`api-report` or `api-diff` mode)
  source: unknown
  classKey: ClassKey
  // links type references to other classes of the source; plain text when omitted
  navigationLinkBuilder?: JavaApiNavigationLinkBuilder
  navigationLinkComponent?: NavigationLinkComponent
  devMode?: boolean
  noHeading?: boolean
}

export const JavaClassViewer: FC<JavaClassViewerProps> = memo<JavaClassViewerProps>(props => {
  if (props.source === null) {
    return null
  }

  return (
    <ErrorBoundary fallback={<ErrorBoundaryFallback componentName="Java Class Viewer" />}>
      <JavaClassViewerInner {...props} />
    </ErrorBoundary>
  )
})

const JavaClassViewerInner: FC<JavaClassViewerProps> = memo<JavaClassViewerProps>((props) => {
  const {
    source,
    classKey,
    navigationLinkBuilder,
    navigationLinkComponent = DefaultNavigationLink,
    devMode = false,
    noHeading = false,
  } = props

  const logger = useMemo(() => createBuildingServiceLogger(devMode), [devMode])

  const { className } = classKey
  const tree = useMemo(
    // eslint-disable-next-line no-restricted-syntax -- The tree builder needs the unprefixed Java binary name.
    () => new JavaApiTreeBuilder({ source, classKey: { className }, logger }).build(),
    [source, className, logger],
  )
  const typeReferences = useMemo(() => JavaTypeReferences.collectJavaApiTypeReferences(source), [source])

  const viewerContext = useMemo(
    () => ({ navigationLinkBuilder, navigationLinkComponent, typeReferences }),
    [navigationLinkBuilder, navigationLinkComponent, typeReferences],
  )

  logger.debug(`${JAVA_API_LOG_PREFIX} Class Key:`, classKey)
  logger.debug(`${JAVA_API_LOG_PREFIX} Tree:`, tree)

  const classNode = tree.root
  if (!classNode || !isJavaApiClassNode(classNode)) {
    return null
  }

  return (
    <JavaClassViewerContext.Provider value={viewerContext}>
      <LayoutModeContext.Provider value={DOCUMENT_LAYOUT_MODE}>
        <LevelContext.Provider value={0}>
          <div className={cn('root')} data-testid="java-class-viewer">
            <ClassNodeViewer node={classNode} noHeading={noHeading} />
          </div>
        </LevelContext.Provider>
      </LayoutModeContext.Provider>
    </JavaClassViewerContext.Provider>
  )
})
