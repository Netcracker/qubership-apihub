import type { FC, ReactNode } from 'react'
import React, { memo } from 'react'

import { ActivityListItem } from './ActivityListItem'
import { ActivityListSkeleton } from './ActivityListSkeleton'
import type { Activity } from '../../entities/activities'
import type { ActivityType } from '../../entities/activity-enums'
import { AVAILABLE_EVENT_TYPES } from '../../entities/activity-enums'
import {
  CONTENT_PLACEHOLDER_AREA,
  NO_SEARCH_RESULTS,
  Placeholder,
} from '@netcracker/qubership-apihub-ui-shared/components/Placeholder'
import { isNotEmpty } from '@netcracker/qubership-apihub-ui-shared/utils/arrays'
import { Box } from '@mui/material'

export type ActivityListBodyProps = Partial<{
  activities: ReadonlyArray<Activity>
  textFilter: string
  types: ReadonlyArray<ActivityType>
  placeholderText: string
  isLoading: boolean
}>

// First Order Component //
export const ActivityListBody: FC<ActivityListBodyProps> = memo((props) => {
  const {
    activities = [],
    isLoading = false,
    types = [],
    textFilter,
    placeholderText,
  } = props

  return (
    <ActivityListContent
      hasActivities={isNotEmpty(activities)}
      hasFilters={!!textFilter || isNotEmpty(types)}
      placeholderText={placeholderText}
      isLoading={isLoading}
    >
      {!isLoading && activities.map((activity, index) => {
        if (!AVAILABLE_EVENT_TYPES.includes(activity.activityType)) {
          console.warn(`Unknown activity type = ${activity.activityType}`)
          return null
        }
        return <ActivityListItem key={`activity-${index}`} activity={activity}/>
      })}
    </ActivityListContent>
  )
})

type ActivityListContentProps = {
  hasActivities: boolean
  hasFilters: boolean
  placeholderText?: string
  isLoading?: boolean
  children: ReactNode
}

export const ActivityListContent: FC<ActivityListContentProps> = ({
  hasActivities,
  hasFilters,
  placeholderText,
  isLoading,
  children,
}) => {
  return (
    <Box overflow="auto">
      {isLoading
        ? <ActivityListSkeleton/>
        : <Placeholder
          invisible={hasActivities}
          area={CONTENT_PLACEHOLDER_AREA}
          message={hasFilters ? NO_SEARCH_RESULTS : placeholderText}
        >
          {children}
        </Placeholder>
      }
    </Box>
  )
}
ActivityListContent.displayName = 'ActivityListContent'
