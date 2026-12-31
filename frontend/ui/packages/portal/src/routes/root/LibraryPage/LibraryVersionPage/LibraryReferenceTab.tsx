import MenuOutlinedIcon from '@mui/icons-material/MenuOutlined'
import { Alert } from '@mui/material'
import type { ResizeCallback } from 're-resizable'
import { type FC, memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { type Path, useSearchParams } from 'react-router'

import { LoadingIndicator } from '@netcracker/qubership-apihub-ui-shared/components/LoadingIndicator'
import { RichFiltersLayout } from '@netcracker/qubership-apihub-ui-shared/components/PageLayouts/RichFiltersLayout'
import { ListBox } from '@netcracker/qubership-apihub-ui-shared/components/Panels/ListBox'
import { PageTitle } from '@netcracker/qubership-apihub-ui-shared/components/Titles/PageTitle'
import type { Key } from '@netcracker/qubership-apihub-ui-shared/entities/keys'
import { useResizeObserver } from '@netcracker/qubership-apihub-ui-shared/hooks/common/useResizeObserver'
import { SegmentItemIcon } from '@netcracker/qubership-apihub-ui-shared/icons/SegmentItemIcon'
import {
  DETAILED_OPERATIONS_VIEW_MODE,
  LIST_OPERATIONS_VIEW_MODE,
} from '@netcracker/qubership-apihub-ui-shared/types/views'
import { NAVIGATION_MAX_WIDTH } from '@netcracker/qubership-apihub-ui-shared/utils/page-layouts'

import type { LibraryVersion } from '@portal/entities/libraries'
import { usePortalPageSettingsContext } from '@portal/routes/PortalPageSettingsProvider'
import {
  getJavaReferenceLink,
  getPreviousLibraryVersion,
  isJavaReferenceTargetHidden,
  JAVA_TYPE_FILTER_SEARCH_PARAM,
  toLibraryClassKinds,
} from './javaapi/javaApi'
import { JavaClassListView } from './javaapi/JavaClassListView'
import { JavaClassListWithPreview } from './javaapi/JavaClassListWithPreview'
import { JavaTypeFilter, useJavaTypeFilter } from './javaapi/JavaTypeFilter'
import { toLibraryClassListItems } from './javaapi/libraryClassDocument'
import { JAVA_CLASS_SEARCH_PARAM } from './javaapi/useSelectedJavaClass'
import { useLibraryClassPages } from './useLibraryClasses'
import { useLibraryClassDetails } from './useLibraryJavaClass'
import type { LibraryClassListItem } from './javaapi/libraryClassListItem'

const VIEW_OPTIONS = [
  { icon: <MenuOutlinedIcon fontSize="small" />, value: LIST_OPERATIONS_VIEW_MODE, tooltip: 'List view' },
  { icon: <SegmentItemIcon />, value: DETAILED_OPERATIONS_VIEW_MODE, tooltip: 'Detailed view' },
]
const SUBPAGE_MARGIN = 24

type LibraryReferenceTabProps = Readonly<{ version: LibraryVersion }>

type LibraryReferenceBodyProps = Readonly<{
  version: LibraryVersion
  isLoading: boolean
  error: Error | null
  viewMode: Key
  classes: ReadonlyArray<LibraryClassListItem>
  fetchNextPage: () => void
  hasNextPage: boolean | undefined
  isNextPageFetching: boolean
  prepareLinkFn: (javaClass: LibraryClassListItem) => Partial<Path>
  previewSize: number
  onResize: ResizeCallback
  maxPreviewWidth: number
}>

export const LibraryReferenceTab: FC<LibraryReferenceTabProps> = memo(({ version }) => {
  const [searchValue, setSearchValue] = useState('')
  const [searchParams, setSearchParams] = useSearchParams()
  const selectedName = searchParams.get(JAVA_CLASS_SEARCH_PARAM)?.trim() || null
  const { previousLibraryId, previousVersion } = getPreviousLibraryVersion(searchParams)
  const [javaType] = useJavaTypeFilter()
  const {
    hideFiltersPanel,
    toggleHideFiltersPanel,
    operationsViewMode,
    toggleOperationsViewMode,
    previewSize,
    togglePreviewSize,
  } = usePortalPageSettingsContext()
  // A type in the URL (a click on a type name or link) shows the detailed view for that navigation only; the saved
  // mode, shared with the package Operations tab, changes only through the view toggle
  const viewMode = selectedName !== null ? DETAILED_OPERATIONS_VIEW_MODE : operationsViewMode
  const {
    data: pagedClasses,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    isLoading,
    error,
  } = useLibraryClassPages(version.libraryId, version.version, {
    textFilter: searchValue.trim() || undefined,
    kinds: toLibraryClassKinds(javaType),
  })
  const classes = useMemo(() => toLibraryClassListItems(pagedClasses ?? []), [pagedClasses])
  const bodyRef = useRef<HTMLDivElement | null>(null)
  const [bodyWidth, setBodyWidth] = useState<number>()
  useResizeObserver(bodyRef, setBodyWidth)
  // Only a new target (a link to a type) may clear the search and the type filter. Otherwise picking a filter that
  // hides the type in the URL would clear itself: the type stays in the URL while the filters change.
  const [revealedName, setRevealedName] = useState<string | null>(null)
  const targetName = selectedName !== revealedName ? selectedName : null
  const loadedTarget = classes.find(({ className }) => className === selectedName)
  const { data: targetDetails } = useLibraryClassDetails(
    loadedTarget || !targetName ? undefined : version.libraryId,
    version.version,
    targetName ?? undefined,
  )
  const target = useMemo(
    () => loadedTarget ?? (targetDetails ? toLibraryClassListItems([targetDetails])[0] : undefined),
    [loadedTarget, targetDetails],
  )
  const resetFilters = isJavaReferenceTargetHidden(targetName ? target : undefined, searchValue, javaType)

  useEffect(() => {
    if (!resetFilters && (target || targetDetails === null || selectedName === null)) {
      setRevealedName(selectedName)
    }
  }, [target, targetDetails, resetFilters, selectedName])

  useEffect(() => {
    if (!resetFilters) {
      return
    }
    setSearchValue('')
    setSearchParams(params => {
      params.delete(JAVA_TYPE_FILTER_SEARCH_PARAM)
      return params
    }, { replace: true })
  }, [resetFilters, setSearchParams])

  const prepareLinkFn = useCallback(
    (javaClass: LibraryClassListItem) =>
      getJavaReferenceLink(version.libraryId, version.version, javaClass.className, javaType, undefined, {
        previousLibraryId,
        previousVersion,
      }),
    [version.libraryId, version.version, javaType, previousLibraryId, previousVersion],
  )
  const onViewChange = (value: Key | undefined): void => {
    if (!value) {
      return
    }
    if (value === LIST_OPERATIONS_VIEW_MODE) {
      setSearchParams(params => {
        params.delete(JAVA_CLASS_SEARCH_PARAM)
        return params
      }, { replace: true })
    }
    toggleOperationsViewMode(value)
  }
  // Save the drawn width: the list bounds can clamp the preview away from its saved size
  const onResize: ResizeCallback = useCallback(
    (_, __, element) => togglePreviewSize(element.offsetWidth),
    [togglePreviewSize],
  )
  const maxPreviewWidth = bodyWidth !== undefined
    ? Math.max(0, bodyWidth - SUBPAGE_MARGIN)
    : NAVIGATION_MAX_WIDTH

  return (
    <RichFiltersLayout
      title={<PageTitle title="API Reference" />}
      searchPlaceholder="Search Java types"
      searchValue={searchValue}
      setSearchValue={setSearchValue}
      hideFiltersPanel={hideFiltersPanel}
      onClickFilterButton={toggleHideFiltersPanel}
      filtersApplied={!!javaType}
      filters={<JavaTypeFilter />}
      viewMode={viewMode}
      viewOptions={VIEW_OPTIONS}
      onOperationsViewChange={onViewChange}
      hideExport
      bodyRef={bodyRef}
      body={
        <LibraryReferenceBody
          version={version}
          isLoading={isLoading}
          error={error}
          viewMode={viewMode}
          classes={classes}
          fetchNextPage={fetchNextPage}
          hasNextPage={hasNextPage}
          isNextPageFetching={isFetchingNextPage}
          prepareLinkFn={prepareLinkFn}
          previewSize={previewSize}
          onResize={onResize}
          maxPreviewWidth={maxPreviewWidth}
        />
      }
      data-testid="LibraryReferenceTab"
    />
  )
})
LibraryReferenceTab.displayName = 'LibraryReferenceTab'

const LibraryReferenceBody: FC<LibraryReferenceBodyProps> = ({
  version,
  isLoading,
  error,
  viewMode,
  classes,
  fetchNextPage,
  hasNextPage,
  isNextPageFetching,
  prepareLinkFn,
  previewSize,
  onResize,
  maxPreviewWidth,
}) => {
  if (isLoading) {
    return <LoadingIndicator />
  }
  if (error) {
    return <Alert severity="error">{error.message}</Alert>
  }
  if (viewMode === DETAILED_OPERATIONS_VIEW_MODE) {
    return (
      <JavaClassListWithPreview
        libraryId={version.libraryId}
        version={version.version}
        classes={classes}
        fetchNextPage={fetchNextPage}
        hasNextPage={hasNextPage}
        isNextPageFetching={isNextPageFetching}
        prepareLinkFn={prepareLinkFn}
        initialSize={previewSize}
        handleResize={onResize}
        maxPreviewWidth={maxPreviewWidth}
      />
    )
  }
  return (
    <ListBox>
      <JavaClassListView
        classes={classes}
        prepareLinkFn={prepareLinkFn}
        fetchNextPage={fetchNextPage}
        hasNextPage={hasNextPage}
        isNextPageFetching={isNextPageFetching}
      />
    </ListBox>
  )
}
LibraryReferenceBody.displayName = 'LibraryReferenceBody'
