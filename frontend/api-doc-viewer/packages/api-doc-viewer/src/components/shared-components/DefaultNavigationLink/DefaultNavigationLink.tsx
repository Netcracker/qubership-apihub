import { cn } from '@apihub/utils/common/cn'
import type { FC, ReactNode } from 'react'

export type NavigationLinkProps = {
  href: string
  className?: string
  title?: string
  children: ReactNode
}

export type NavigationLinkComponent = FC<NavigationLinkProps>

export const DefaultNavigationLink: NavigationLinkComponent = ({ href, className, title, children }) => (
  <a href={href} className={cn(className)} title={title}>
    {children}
  </a>
)
