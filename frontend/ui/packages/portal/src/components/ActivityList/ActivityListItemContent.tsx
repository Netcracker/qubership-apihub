import { Box, Link, Typography } from '@mui/material'
import { type FC, Fragment, useMemo } from 'react'
import { NavLink } from 'react-router'

import { FormattedDate } from '@netcracker/qubership-apihub-ui-shared/components/FormattedDate'
import { PrincipalView } from '@netcracker/qubership-apihub-ui-shared/components/PrincipalView'
import type { Principal } from '@netcracker/qubership-apihub-ui-shared/entities/principals'

import { type ActivityMessage, LINK_PLACEHOLDER } from '@portal/utils/activities'

type ActivityListItemContentProps = {
  date: string
  principal: Principal
  message: ActivityMessage
}

export const ActivityListItemContent: FC<ActivityListItemContentProps> = ({ date, principal, message }) => {
  const activityMessageElement = useMemo(() => {
    const { messageTemplate, links } = message
    if (!links) {
      return messageTemplate
    }

    return messageTemplate.split(LINK_PLACEHOLDER).map((templateItem, index) => {
      if (index === 0) {
        return <Fragment key={index}>{templateItem}</Fragment>
      }

      const link = links[index - 1]
      if (!link) {
        throw new Error('Links array is incompatible with message template')
      }

      return (
        <Fragment key={index}>
          <Link component={NavLink} to={{ pathname: link.path }}>
            {link.displayName}
          </Link>
          {templateItem}
        </Fragment>
      )
    })
  }, [message])

  return (
    <Box mb={2} data-testid="ActivityListItem">
      <Box display="flex" mb={1} alignItems="center">
        <Box mr={1} minWidth={85} data-testid="ActivityDate">
          <FormattedDate
            value={date}
            color="#8992A1"
          />
        </Box>
        <PrincipalView value={principal} />
      </Box>
      <Box overflow="auto" data-testid="ActivityMessage">
        <Typography variant="body2">
          {activityMessageElement}
        </Typography>
      </Box>
    </Box>
  )
}

ActivityListItemContent.displayName = 'ActivityListItemContent'
