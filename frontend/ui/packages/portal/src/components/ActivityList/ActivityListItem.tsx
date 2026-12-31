import type { FC } from 'react'
import { useState } from 'react'
import { useEffectOnce } from 'react-use'
import type { Activity } from '../../entities/activities'
import type { ActivityMessage } from '../../utils/activities'
import { EMPTY_ACTIVITY_MESSAGE, getActivityMessageServiceInstance } from '../../utils/activities'
import { ActivityListItemContent } from './ActivityListItemContent'

type ActivitiesListItemProps = {
  activity: Activity
}

// First Order Component //
export const ActivityListItem: FC<ActivitiesListItemProps> = ({ activity }) => {
  const [content, setContent] = useState<ActivityMessage>(EMPTY_ACTIVITY_MESSAGE)
  useEffectOnce(() => {
    const messageService = getActivityMessageServiceInstance(activity)
    setContent(messageService.mapActivityToMessage())
  })

  return <ActivityListItemContent date={activity.date} principal={activity.principal} message={content}/>
}
