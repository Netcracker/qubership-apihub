import { LoadingButton } from '@mui/lab'
import { Box, styled, Typography } from '@mui/material'
import { type FC, useMemo, useState } from 'react'

import { BodyCard } from '@netcracker/qubership-apihub-ui-shared/components/BodyCard'
import type { Key } from '@netcracker/qubership-apihub-ui-shared/entities/keys'

import { ActivityListContent } from '@portal/components/ActivityList/ActivityListBody'
import { ActivityListItemContent } from '@portal/components/ActivityList/ActivityListItemContent'
import type { CatalogItemKind } from '@portal/entities/libraries'
import type { CatalogActivityItemDto, LibraryActivityType } from '@portal/entities/libraryActivities'
import { LibraryErrorAlert } from '@portal/routes/root/LibraryPage/LibraryErrorAlert'
import type { ActivityMessage } from '@portal/utils/activities'

import { CatalogActivityFilters } from './CatalogActivityFilters'
import { useCatalogActivity } from './useCatalogActivity'

export const CatalogActivityList: FC<
  { catalogItemId: Key; kind: CatalogItemKind; getMessage: (item: CatalogActivityItemDto) => ActivityMessage }
> = ({ catalogItemId, kind, getMessage }) => {
  const [textFilter, setTextFilter] = useState('')
  const [types, setTypes] = useState<ReadonlyArray<LibraryActivityType>>([])
  const {
    activities,
    isLoading,
    isFetching,
    isFetchingNextPage,
    isFetchNextPageError,
    hasNextPage,
    fetchNextPage,
    refetch,
    error,
  } = useCatalogActivity({
    catalogItemId: catalogItemId,
    textFilter: textFilter,
    types: types,
    enabled: true,
  })
  const knownActivities = useMemo(() =>
    activities.filter(item => item.kind === kind).map(item => ({
      ...item,
      message: getMessage(item),
    })).filter(item => item.message.messageTemplate), [activities, kind, getMessage])

  return (
    <BodyCard
      header={
        <ActivityHeader>
          <Typography variant="inherit">Activity History</Typography>
          <CatalogActivityFilters
            kind={kind}
            textFilter={textFilter}
            types={types}
            onChangeText={setTextFilter}
            onChangeTypes={setTypes}
          />
        </ActivityHeader>
      }
      body={
        <>
          {error && (
            <LibraryErrorAlert
              message={error.message}
              onRetry={() => (isFetchNextPageError ? fetchNextPage() : refetch())}
              retryDisabled={isFetching}
            />
          )}
          {(!error || knownActivities.length > 0) && (
            <ActivityListContent
              placeholderText="No activity"
              hasActivities={knownActivities.length > 0 || !!hasNextPage}
              hasFilters={!!textFilter || types.length > 0}
              isLoading={isLoading}
            >
              {knownActivities.map(activity => (
                <ActivityListItemContent
                  key={JSON.stringify([activity.date, activity.eventType, activity.principal.id, activity.params])}
                  date={activity.date}
                  principal={{ ...activity.principal, name: activity.principal.name ?? activity.principal.id }}
                  message={activity.message}
                />
              ))}
              {hasNextPage && !error && (
                <LoadMoreContainer>
                  <LoadingButton
                    loading={isFetchingNextPage}
                    onClick={fetchNextPage}
                    data-testid="LoadMoreLibraryActivityButton"
                  >
                    Load more
                  </LoadingButton>
                </LoadMoreContainer>
              )}
            </ActivityListContent>
          )}
        </>
      }
    />
  )
}
CatalogActivityList.displayName = 'CatalogActivityList'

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
