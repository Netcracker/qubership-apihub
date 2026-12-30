import type { FC } from 'react'
import { useState } from 'react'
import { useEffectOnce } from 'react-use'
import { Box, Typography } from '@mui/material'
import type { Activity } from '../../entities/activities'
import type { ActivityMessage } from '../../utils/activities'
import { EMPTY_ACTIVITY_MESSAGE, getActivityMessageServiceInstance } from '../../utils/activities'
import { ActivityMessageContent } from '../ActivityMessageContent'
import { FormattedDate } from '@netcracker/qubership-apihub-ui-shared/components/FormattedDate'
import { PrincipalView } from '@netcracker/qubership-apihub-ui-shared/components/PrincipalView'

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

  return (
    <Box mb={2} data-testid="ActivityListItem">
      <Box display="flex" mb={1} alignItems="center">
        <Box mr={1} minWidth={85} data-testid="ActivityDate">
          <FormattedDate
            value={activity.date}
            color="#8992A1"
          />
        </Box>
        <PrincipalView value={activity.principal}/>
      </Box>
      <Box overflow="auto" data-testid="ActivityMessage">
        <Typography variant="body2">
          <ActivityMessageContent message={content}/>
        </Typography>
      </Box>
    </Box>
  )
}
