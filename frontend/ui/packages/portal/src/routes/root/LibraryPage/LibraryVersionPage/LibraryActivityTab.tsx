import { LoadingButton } from '@mui/lab'
import { Alert, Box, styled, Typography } from '@mui/material'
import { type FC, useMemo, useState } from 'react'
import { useParams } from 'react-router'

import { BodyCard } from '@netcracker/qubership-apihub-ui-shared/components/BodyCard'

import { ActivityListContent } from '@portal/components/ActivityList/ActivityListBody'
import { ActivityListItemContent } from '@portal/components/ActivityList/ActivityListItemContent'
import { CatalogItemKinds } from '@portal/entities/libraries'
import type { LibraryActivityItemDto, LibraryActivityType } from '@portal/entities/libraryActivities'
import { useLibraryActivityHistory } from '@portal/routes/root/LibraryPage/useLibraryActivityHistory'
import { LibraryActivityFilters } from './LibraryActivityFilters'
import { getLibraryActivityMessage, isKnownLibraryActivity } from './libraryActivityMessages'

export const LibraryActivityTab: FC = () => {
  const { libraryId } = useParams()
  const [textFilter, setTextFilter] = useState('')
  const [types, setTypes] = useState<ReadonlyArray<LibraryActivityType>>([])
  const { activities, isLoading, isFetchingNextPage, hasNextPage, fetchNextPage, error } = useLibraryActivityHistory({
    libraryId: libraryId,
    textFilter: textFilter,
    types: types,
    enabled: true,
  })
  // As in the package activity list, an event type this UI does not know is skipped, not shown as an empty row.
  const knownActivities = useMemo(() =>
    activities.filter((activity): activity is LibraryActivityItemDto => {
      if (activity.kind !== CatalogItemKinds.LIBRARY) {
        return false
      }
      if (isKnownLibraryActivity(activity)) {
        return true
      }
      console.warn(`Unknown library activity type = ${activity.eventType}`)
      return false
    }), [activities])

  return (
    <BodyCard
      header={
        <ActivityHeader>
          <Typography variant="inherit">Activity History</Typography>
          <LibraryActivityFilters
            textFilter={textFilter}
            types={types}
            onChangeText={setTextFilter}
            onChangeTypes={setTypes}
          />
        </ActivityHeader>
      }
      body={error
        ? <Alert severity="error">{error.message}</Alert>
        : (
          <ActivityListContent
            placeholderText="No activity"
            hasActivities={knownActivities.length > 0 || !!hasNextPage}
            hasFilters={!!textFilter || types.length > 0}
            isLoading={isLoading}
          >
            {knownActivities.map((activity, index) => (
              <ActivityListItemContent
                key={`${activity.date}-${activity.eventType}-${index}`}
                date={activity.date}
                principal={{ ...activity.principal, name: activity.principal.name ?? activity.principal.id }}
                message={getLibraryActivityMessage(activity)}
              />
            ))}
            {hasNextPage && (
              <LoadMoreContainer>
                <LoadingButton
                  loading={isFetchingNextPage}
                  onClick={() => fetchNextPage()}
                  data-testid="LoadMoreLibraryActivityButton"
                >
                  Load more
                </LoadingButton>
              </LoadMoreContainer>
            )}
          </ActivityListContent>
        )}
    />
  )
}
LibraryActivityTab.displayName = 'LibraryActivityTab'

const LoadMoreContainer = styled(Box)(({ theme }) => ({
  display: 'flex',
  justifyContent: 'center',
  padding: theme.spacing(2),
}))

const ActivityHeader = styled(Box)(({ theme }) => ({
  display: 'grid',
  gap: theme.spacing(1),
  gridTemplateColumns: '1fr auto',
  alignItems: 'center',
}))
