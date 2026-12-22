import KeyboardArrowDownOutlinedIcon from '@mui/icons-material/KeyboardArrowDownOutlined'
import { TabContext, TabList, TabPanel } from '@mui/lab'
import { Alert, Box, Button, styled, Tab } from '@mui/material'
import { type FC, memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router'

import { MenuButtonItems } from '@netcracker/qubership-apihub-ui-shared/components/Buttons/MenuButton'
import {
  NAVIGATION_PLACEHOLDER_AREA,
  NO_SEARCH_RESULTS,
  Placeholder,
} from '@netcracker/qubership-apihub-ui-shared/components/Placeholder'
import { SearchBar } from '@netcracker/qubership-apihub-ui-shared/components/SearchBar'
import { VersionTitle } from '@netcracker/qubership-apihub-ui-shared/components/Titles/VersionTitle'
import { VersionsTable } from '@netcracker/qubership-apihub-ui-shared/components/VersionsTable'
import {
  DRAFT_VERSION_STATUS,
  RELEASE_VERSION_STATUS,
  type VersionStatus,
} from '@netcracker/qubership-apihub-ui-shared/entities/version-status'
import type { PackageVersion } from '@netcracker/qubership-apihub-ui-shared/entities/versions'
import { useIntersectionObserver } from '@netcracker/qubership-apihub-ui-shared/hooks/common/useIntersectionObserver'
import { SORT_BY_FIRST_PUBLISHED_AT, SORT_BY_VERSION } from '@netcracker/qubership-apihub-ui-shared/types/sorting'

import { type LibraryVersion, LibraryVersionSortBy, LibraryVersionSortOrder } from '@portal/entities/libraries'
import { usePagedLibraryVersions } from '../useLibraryVersions'
import { getLibraryVersionPath } from './libraryVersion'
import { toLibraryVersionOption } from './libraryVersionOptions'

export const LibraryVersionSelector: FC<Readonly<{ version: LibraryVersion }>> = memo(({ version }) => {
  const [anchor, setAnchor] = useState<HTMLElement>()
  const [searchValue, setSearchValue] = useState('')
  const [activeTab, setActiveTab] = useState<VersionStatus>(RELEASE_VERSION_STATUS)
  const textFilter = searchValue.trim()
  const { versions, isLoading, error, hasNextPage, isFetching, isFetchingNextPage, fetchNextPage } = usePagedLibraryVersions({
    libraryId: version.libraryId,
    status: activeTab,
    textFilter: textFilter,
    sortBy: activeTab === RELEASE_VERSION_STATUS ? LibraryVersionSortBy.VERSION : LibraryVersionSortBy.CREATED_AT,
    sortOrder: LibraryVersionSortOrder.DESC,
    enabled: !!anchor,
  })
  const panelRef = useRef<HTMLDivElement>(null)
  const canLoadMore = !!anchor && !!hasNextPage && !error

  useEffect(() => {
    if (panelRef.current) {
      panelRef.current.scrollTop = 0
    }
  }, [activeTab, version.libraryId, searchValue])

  const navigate = useNavigate()
  const options = useMemo(() => versions.map(toLibraryVersionOption), [versions])
  const onClose = useCallback(() => {
    setAnchor(undefined)
    setSearchValue('')
  }, [])
  const onClickVersion = useCallback((selected: PackageVersion | undefined) => {
    if (!selected) {
      return
    }
    navigate(getLibraryVersionPath(version.libraryId, selected.key))
    onClose()
  }, [navigate, version.libraryId, onClose])

  return (
    <Selector data-testid="VersionSelector">
      <SelectorButton
        aria-label="Select library version"
        aria-haspopup="menu"
        aria-expanded={!!anchor}
        variant="text"
        onClick={event => setAnchor(event.currentTarget)}
        endIcon={<KeyboardArrowDownOutlinedIcon />}
      >
        <VersionTitle version={version.version} revision={undefined} latestRevision />
      </SelectorButton>
      <MenuButtonItems
        anchorEl={anchor}
        open={!!anchor}
        onClose={onClose}
      >
        <SelectorContent>
          <TabContext value={activeTab}>
            <TabList sx={{ mb: 1, gridArea: 'tabs' }} onChange={(_, value) => setActiveTab(value)}>
              <Tab label="Release" value={RELEASE_VERSION_STATUS} data-testid="ReleaseButton" />
              <Tab label="Draft" value={DRAFT_VERSION_STATUS} data-testid="DraftButton" />
            </TabList>
            <VersionsPanel value={activeTab} ref={panelRef}>
              {error && (
                <Alert
                  severity="error"
                  action={hasNextPage && (
                    <Button
                      color="inherit"
                      size="small"
                      disabled={isFetching}
                      onClick={() => void fetchNextPage()}
                    >
                      Retry
                    </Button>
                  )}
                >
                  {error.message}
                </Alert>
              )}
              {(!error || options.length > 0) && (
                <Placeholder
                  invisible={options.length > 0 || isLoading}
                  area={NAVIGATION_PLACEHOLDER_AREA}
                  message={textFilter ? NO_SEARCH_RESULTS : 'No versions to display'}
                >
                  <VersionsTable
                    value={options}
                    sortBy={activeTab === RELEASE_VERSION_STATUS ? SORT_BY_VERSION : SORT_BY_FIRST_PUBLISHED_AT}
                    onClickVersion={onClickVersion}
                    isLoading={isLoading || isFetchingNextPage}
                  />
                  {canLoadMore && (
                    <VersionsSentinel isFetching={isFetching} fetchNextPage={fetchNextPage} />
                  )}
                </Placeholder>
              )}
            </VersionsPanel>
          </TabContext>
          <Box gridArea="searchbar" sx={{ mb: 1 }}>
            <SearchBar value={searchValue} onValueChange={setSearchValue} data-testid="VersionSearchBar" />
          </Box>
        </SelectorContent>
      </MenuButtonItems>
    </Selector>
  )
})
LibraryVersionSelector.displayName = 'LibraryVersionSelector'

type VersionsSentinelProps = Readonly<{
  isFetching: boolean
  fetchNextPage: () => void
}>

const VersionsSentinel: FC<VersionsSentinelProps> = ({ isFetching, fetchNextPage }) => {
  const sentinelRef = useRef<HTMLDivElement>(null)
  useIntersectionObserver(sentinelRef, isFetching, true, fetchNextPage)
  return <Box ref={sentinelRef} height="1px" />
}
VersionsSentinel.displayName = 'VersionsSentinel'

const Selector = styled(Box)(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  gap: theme.spacing(2),
  overflow: 'hidden',
  marginLeft: theme.spacing(1),
}))
const SelectorButton = styled(Button)(({ theme }) => ({
  minWidth: theme.spacing(0.5),
  height: 20,
  padding: 0,
  boxShadow: 'none',
  '&:hover': { boxShadow: 'none' },
}))
const SelectorContent = styled(Box)(({ theme }) => ({
  padding: theme.spacing(0, 2, 2),
  width: 600,
  overflow: 'hidden',
  display: 'grid',
  gap: theme.spacing(1),
  gridTemplateAreas: '\'tabs\' \'searchbar\' \'content\'',
}))
const VersionsPanel = styled(TabPanel)(({ theme }) => ({
  maxHeight: 300,
  overflowY: 'auto',
  width: '100%',
  paddingRight: theme.spacing(1),
  gridArea: 'content',
}))
