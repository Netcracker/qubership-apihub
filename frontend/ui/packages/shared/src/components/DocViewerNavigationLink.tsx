import { Link } from '@mui/material'
import { type FC, memo } from 'react'
import { NavLink } from 'react-router'

import type { NavigationLinkProps } from '@netcracker/qubership-apihub-api-doc-viewer'

export const DocViewerNavigationLink: FC<NavigationLinkProps> = memo<NavigationLinkProps>(({
  href,
  className,
  title,
  children,
}) => (
  <Link component={NavLink} to={href} className={className} title={title}>
    {children}
  </Link>
))
DocViewerNavigationLink.displayName = 'DocViewerNavigationLink'
