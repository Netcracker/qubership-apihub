import type { FC, ReactNode } from 'react'
import { useMemo } from 'react'
import { Link } from '@mui/material'
import { NavLink } from 'react-router'
import type { ActivityMessage, ActivityMessageLink } from '../utils/activityMessages'
import { LINK_PLACEHOLDER } from '../utils/activityMessages'

export type ActivityMessageContentProps = {
  message: ActivityMessage
  onLinkClick?: (link: ActivityMessageLink, index: number) => void
}

// Renders an Activity message template with {link} placeholders replaced by navigation links.
// The optional onLinkClick callback is invoked before navigation for publication notifications dismissal.
export const ActivityMessageContent: FC<ActivityMessageContentProps> = ({ message, onLinkClick }) => {
  return useMemo(() => {
    const { messageTemplate, links } = message
    if (!links) {
      return messageTemplate
    }

    const templateAsArray = messageTemplate.split(LINK_PLACEHOLDER)

    let element: ReactNode = <></>
    for (let i = 0, linksHandled = 0; i < templateAsArray.length; i++) {
      const templateItem = templateAsArray[i]
      let linkElement = null
      if (i > 0) {
        const link = links?.[linksHandled]
        if (!link) {
          throw new Error('Links array is incompatible with message template')
        }
        linkElement = (
          <Link component={NavLink} to={{ pathname: link.path }} style={{}} onClick={() => onLinkClick?.(link, linksHandled)}>
            {link.displayName}
          </Link>
        )
        linksHandled++
      }
      element = (
        <>
          {element}
          {linkElement}
          {templateItem}
        </>
      )
    }
    return element
  }, [message, onLinkClick])
}
