import ArrowBackIcon from '@mui/icons-material/ArrowBack'
import { Alert, Box, IconButton, Link, Skeleton, styled, Typography } from '@mui/material'
import { type FC, useCallback, useMemo } from 'react'
import { createPath, Navigate, NavLink, useNavigate, useParams, useSearchParams } from 'react-router'

import { useDocumentTitle } from '@netcracker/qubership-apihub-ui-shared/hooks/common/useDocumentTitle'
import {
  type ClassKey,
  type JavaApiNavigationLinkBuilder,
  type JavaApiTypeKind,
  JavaClassViewer,
} from '@netcracker/qubership-apihub-api-doc-viewer'
import { DocViewerNavigationLink } from '@netcracker/qubership-apihub-ui-shared/components/DocViewerNavigationLink'
import { ErrorPage } from '@netcracker/qubership-apihub-ui-shared/components/ErrorPage'
import { LoadingIndicator } from '@netcracker/qubership-apihub-ui-shared/components/LoadingIndicator'
import { PageLayout } from '@netcracker/qubership-apihub-ui-shared/components/PageLayout'
import { JsonRawSpecView } from '@netcracker/qubership-apihub-ui-shared/components/SpecificationDialog/JsonRawSpecView'
import {
  DOC_SPEC_VIEW_MODE,
  RAW_SPEC_VIEW_MODE,
  type SpecViewMode,
} from '@netcracker/qubership-apihub-ui-shared/components/SpecViewToggler'
import { Toolbar } from '@netcracker/qubership-apihub-ui-shared/components/Toolbar'
import { ToolbarTitle } from '@netcracker/qubership-apihub-ui-shared/components/ToolbarTitle'

import type { LibraryNestedClassChangeDto } from '@portal/entities/libraries'
import { API_CHANGES_PAGE } from '@portal/routes'
import { useBackwardLocationContext } from '@portal/routes/BackwardLocationProvider'
import { PAGE_TITLES } from '@portal/routes/pageTitles'
import { LibraryBreadcrumbs } from '@portal/routes/root/LibraryPage/LibraryBreadcrumbs'
import { getLibraryPath, getLibraryVersionPath } from '@portal/routes/root/LibraryPage/LibraryVersionPage/libraryVersion'
import { useLibraryJavaClass } from '@portal/routes/root/LibraryPage/LibraryVersionPage/useLibraryJavaClass'
import { useLibraryVersion } from '@portal/routes/root/LibraryPage/useLibraryVersions'
import { useSpecViewMode } from '@portal/routes/root/PortalPage/VersionPage/DocumentPreviewPage/useSpecViewMode'
import { useLibrary } from '@portal/routes/root/useLibrary'

import {
  getJavaClassPageLink,
  getJavaReferenceLink,
  getPreviousLibraryVersion,
  JAVA_DOCUMENT_SEARCH_PARAM,
  type PreviousLibraryVersion,
  setPreviousLibraryVersion,
} from './javaApi'
import { ViewerBox, ViewerScrollBox } from './JavaClassStyled'
import { JavaClassViewModeToggler } from './JavaClassViewModeToggler'
import { useJavaClassNavigationLinkBuilder } from './useJavaClassNavigationLinkBuilder'

type JavaClassCompareBodyProps = ReturnType<typeof useLibraryJavaClass> & {
  viewMode: SpecViewMode
  classKey: ClassKey
  navigationLinkBuilder: JavaApiNavigationLinkBuilder
}

type JavaClassCompareLinkOptions = PreviousLibraryVersion & {
  libraryId: string
  versionId: string
  targetClassName: string
  targetTypeKind?: JavaApiTypeKind
  nestedChanges?: readonly LibraryNestedClassChangeDto[]
  hasClassDetails: boolean
  referenceLinkBuilder: JavaApiNavigationLinkBuilder
}

export const JavaClassPage: FC = () => {
  const { libraryId = '', versionId = '', className = '' } = useParams()
  const [query] = useSearchParams()
  if (query.get(JAVA_DOCUMENT_SEARCH_PARAM) !== 'diff') {
    const previous = getPreviousLibraryVersion(query)
    return <Navigate replace to={getJavaReferenceLink(libraryId, versionId, className, undefined, undefined, previous)} />
  }
  return <JavaClassComparePage />
}
JavaClassPage.displayName = 'JavaClassPage'

const JavaClassComparePage: FC = () => {
  const { libraryId = '', versionId = '', className = '' } = useParams()
  const [query] = useSearchParams()
  const { previousLibraryId, previousVersion } = getPreviousLibraryVersion(query)
  const { library, isLoading: isLibraryLoading, error: libraryError } = useLibrary(libraryId)
  useDocumentTitle(PAGE_TITLES.libraryClass(className, library?.name, versionId))
  const { version, isLoading: isVersionLoading, error: versionError } = useLibraryVersion(libraryId, versionId)
  const { data, isLoading, error } = useLibraryJavaClass(libraryId, versionId, className, 'diff', {
    previousLibraryId,
    previousVersion,
  })
  const classKey = useMemo(() => ({ className }), [className])
  const rawData = data?.raw
  const [viewMode, setViewMode] = useSpecViewMode(DOC_SPEC_VIEW_MODE)
  const navigate = useNavigate()
  const backwardLocation = useBackwardLocationContext()
  const handleBackClick = (): void => {
    const origin = backwardLocation.fromOperation
    const versionPath = getLibraryVersionPath(libraryId, versionId, '')
    const tabPath = getLibraryVersionPath(libraryId, versionId, API_CHANGES_PAGE)
    const params = new URLSearchParams()
    setPreviousLibraryVersion(params, { previousLibraryId, previousVersion })
    const search = params.toString()
    navigate(origin?.pathname.startsWith(versionPath) ? origin : {
      pathname: tabPath,
      ...(search ? { search: `?${search}` } : {}),
    })
  }
  const referenceLinkBuilder = useJavaClassNavigationLinkBuilder()
  const navigationLinkBuilder = useCallback<JavaApiNavigationLinkBuilder>((targetClassName, targetTypeKind) =>
    resolveJavaClassCompareLink({
      libraryId: libraryId,
      versionId: versionId,
      previousLibraryId: previousLibraryId,
      previousVersion: previousVersion,
      targetClassName: targetClassName,
      targetTypeKind: targetTypeKind,
      nestedChanges: rawData?.nestedChanges,
      hasClassDetails: !!rawData?.class,
      referenceLinkBuilder: referenceLinkBuilder,
    }), [rawData, libraryId, versionId, previousLibraryId, previousVersion, referenceLinkBuilder])

  if (isLibraryLoading || isVersionLoading) {
    return <LoadingIndicator />
  }
  if (!library || !version) {
    return (
      <ErrorPage
        title={libraryError || versionError ? 'Unable to load library version' : 'Library version not found'}
        message={libraryError?.message ?? versionError?.message}
        homePath="/portal"
      />
    )
  }

  return (
    <PageLayout
      toolbar={
        <Toolbar
          breadcrumbs={
            <LibraryBreadcrumbs library={library}>
              <Link component={NavLink} to={getLibraryPath(libraryId)}>
                {library.name}
              </Link>
              <Link component={NavLink} to={getLibraryVersionPath(libraryId, versionId)}>{versionId}</Link>
            </LibraryBreadcrumbs>
          }
          header={
            <ToolbarHeaderRow>
              <IconButton color="primary" onClick={handleBackClick} aria-label="Back" data-testid="BackButton">
                <ArrowBackIcon />
              </IconButton>
              <ToolbarTitle
                value={
                  <Typography component="span" variant="h5" data-testid="ToolbarTitle">
                    Compare JavaAPI
                  </Typography>
                }
              />
            </ToolbarHeaderRow>
          }
          action={!isLoading && !error && data && (
            <JavaClassViewModeToggler mode={viewMode} onChange={setViewMode} />
          )}
        />
      }
      body={
        <BodyBox data-testid="JavaClassPage">
          <JavaClassCompareBody
            data={data}
            isLoading={isLoading}
            error={error}
            viewMode={viewMode}
            classKey={classKey}
            navigationLinkBuilder={navigationLinkBuilder}
          />
        </BodyBox>
      }
    />
  )
}
JavaClassComparePage.displayName = 'JavaClassComparePage'

const JavaClassCompareBody: FC<JavaClassCompareBodyProps> = ({
  data,
  isLoading,
  error,
  viewMode,
  classKey,
  navigationLinkBuilder,
}) => {
  if (isLoading) {
    return <Skeleton variant="rectangular" height="100%" />
  }
  if (error) {
    return <Alert severity="error">{error.message}</Alert>
  }
  if (!data) {
    return <Alert severity="info">No comparison has been computed for this version pair.</Alert>
  }
  if (viewMode === RAW_SPEC_VIEW_MODE) {
    return <JsonRawSpecView data={data.raw} />
  }
  if (!data.hasClass) {
    const { class: details, nestedChanges } = data.raw
    const nestedOnly = details === null && !!nestedChanges?.length
    return (
      <Alert severity="info">
        {nestedOnly ? 'Only nested-class changes are available for this type.' : 'Java type not found.'}
      </Alert>
    )
  }
  return (
    <ViewerBox>
      <ViewerScrollBox>
        <JavaClassViewer
          source={data.document}
          classKey={classKey}
          navigationLinkBuilder={navigationLinkBuilder}
          navigationLinkComponent={DocViewerNavigationLink}
        />
      </ViewerScrollBox>
    </ViewerBox>
  )
}
JavaClassCompareBody.displayName = 'JavaClassCompareBody'

const ToolbarHeaderRow = styled(Box)(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  gap: theme.spacing(1),
}))
const BodyBox = styled(Box)({ height: '100%', minHeight: 0, overflow: 'hidden' })

export function resolveJavaClassCompareLink({
  libraryId,
  versionId,
  previousLibraryId,
  previousVersion,
  targetClassName,
  targetTypeKind,
  nestedChanges,
  hasClassDetails,
  referenceLinkBuilder,
}: JavaClassCompareLinkOptions): string {
  if (nestedChanges?.some(change => change.classId === targetClassName)) {
    return createPath(getJavaClassPageLink(libraryId, versionId, targetClassName, 'diff', {
      previousLibraryId,
      previousVersion,
    }))
  }
  return hasClassDetails ? referenceLinkBuilder(targetClassName, targetTypeKind) : ''
}
