import { List } from '@mui/material'
import { type FC, type ReactNode } from 'react'
import { matchPath, useLocation, useNavigate } from 'react-router'

import { BodyCard } from '@netcracker/qubership-apihub-ui-shared/components/BodyCard'
import { PageLayout } from '@netcracker/qubership-apihub-ui-shared/components/PageLayout'
import { LayoutWithTabs } from '@netcracker/qubership-apihub-ui-shared/components/PageLayouts/LayoutWithTabs'
import { SidebarPanel } from '@netcracker/qubership-apihub-ui-shared/components/Panels/SidebarPanel'
import { PageTitle } from '@netcracker/qubership-apihub-ui-shared/components/Titles/PageTitle'

import type { DashboardVersionDto } from '@portal/entities/libraryDashboards'
import { API_CHANGES_PAGE, CONTRACTS_PAGE, LIBRARY_DASHBOARD_PATH_PATTERN, OVERVIEW_PAGE } from '@portal/routes'

import { LibraryVersionMenu } from '../LibraryPage/LibraryVersionPage/LibraryVersionNavigationMenu'
import { OverviewNavigationItem } from '../PortalPage/VersionPage/VersionOverviewSubPage/OverviewNavigationItem'
import { getDashboardPath } from './dashboardPaths'

type SidebarProps = { title: string; active: string; items: { id: string; title: string; url: string }[] }

export const DashboardSidebar: FC<SidebarProps> = ({ title, active, items }) => (
  <SidebarPanel
    header={<PageTitle title={title} />}
    body={
      <List>
        {items.map(item => (
          <OverviewNavigationItem key={item.id} {...item} sidebarItem={active} hasReferenceProblems={false} />
        ))}
      </List>
    }
  />
)
DashboardSidebar.displayName = 'DashboardSidebar'

export const DashboardNavigation: FC<{ id: string; version?: DashboardVersionDto; children: ReactNode }> = (
  { id, version, children },
) => {
  const pin = version?.version
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const { section, activeTab } = resolveDashboardNavigationSection(pathname)
  const tabs = version && (
    <LibraryVersionMenu
      apiChangesDisabled={!version.previousVersion}
      activeItem={activeTab}
      onSelectItem={key => navigate(getDashboardPath(id, pin, key === CONTRACTS_PAGE ? 'classes' : key))}
    />
  )
  const items = [
    { id: 'overview', title: 'Summary', url: getDashboardPath(id, pin) },
    ...(pin
      ? [{ id: 'references', title: 'References', url: getDashboardPath(id, pin, 'references') }, {
        id: 'jdeps',
        title: 'jdeps',
        url: getDashboardPath(id, pin, 'jdeps'),
      }]
      : []),
    {
      id: 'activity',
      title: 'Activity History',
      url: `${getDashboardPath(id)}/activity${pin ? `?from=${encodeURIComponent(pin)}` : ''}`,
    },
  ]
  if (activeTab !== OVERVIEW_PAGE) {
    return <LayoutWithTabs tabs={tabs} body={children} />
  }
  const header = items.find(item => item.id === section)?.title
  const overview = (
    <PageLayout
      nestedPage
      navigation={<DashboardSidebar title="Overview" active={section} items={items} />}
      body={section === 'activity'
        ? children
        : <BodyCard header={header} overrideBodySx={{ overflow: 'auto' }} body={children} />}
    />
  )
  return tabs ? <LayoutWithTabs tabs={tabs} body={overview} /> : overview
}
DashboardNavigation.displayName = 'DashboardNavigation'

type DashboardNavigationSection = {
  section: string
  activeTab: typeof API_CHANGES_PAGE | typeof CONTRACTS_PAGE | typeof OVERVIEW_PAGE
}

export function resolveDashboardNavigationSection(pathname: string): DashboardNavigationSection {
  const match = matchPath(`${LIBRARY_DASHBOARD_PATH_PATTERN}/*`, pathname)
  const route = match ? pathname.slice(match.pathnameBase.length) : pathname
  const [page, , versionSection = OVERVIEW_PAGE, , classSection] = route.replace(/^\/+|\/+$/g, '').split('/')
  if (page === 'activity') {
    return { section: page, activeTab: OVERVIEW_PAGE }
  }
  const section = page === 'versions' ? versionSection : OVERVIEW_PAGE
  if (section === API_CHANGES_PAGE || (section === 'classes' && classSection === API_CHANGES_PAGE)) {
    return { section: section, activeTab: API_CHANGES_PAGE }
  }
  return { section: section, activeTab: section === 'classes' ? CONTRACTS_PAGE : OVERVIEW_PAGE }
}
