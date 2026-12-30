import type { FC, ReactNode } from 'react'
import { memo } from 'react'
import { useParams } from 'react-router'
import { Box, styled } from '@mui/material'
import { NamespaceToolbar } from './NamespaceToolbar'
import { IdpUrlContextProvider } from './IdpUrlContextProvider'
import type { NamespacePageRoute } from '../../routes'
import { AUTOMATION_PAGE, SECURITY_REPORTS_PAGE, SERVICES_PAGE, SNAPSHOTS_PAGE } from '../../routes'
import { SnapshotsPage } from './SnapshotsPage/SnapshotsPage'
import { AutomationPage } from './AutomationPage/AutomationPage'
import { SecurityReportsPage } from './SecurityReportsPage/SecurityReportsPage'
import { NamespaceNavigationMenu } from './NamespaceNavigationMenu'
import { useActiveTabs } from '@netcracker/qubership-apihub-ui-shared/hooks/pathparams/useActiveTabs'
import { ServicesPageProvider } from './ServicesPage/ServicesPageProvider/ServicesPageProvider'
import { LayoutWithToolbar } from '@netcracker/qubership-apihub-ui-shared/components/PageLayouts/LayoutWithToolbar'
import { ServicesPage } from './ServicesPage/ServicesPage'
import {
  SnapshotPublicationHandler,
} from './ServicesPage/ServicesPageBody/CreateSnapshotStep/SnapshotPublicationHandler'
import { PromotedVersionHandler } from './ServicesPage/ServicesPageBody/PromoteVersionStep/PromotedVersionHandler'
import { LayoutWithTabs } from '@netcracker/qubership-apihub-ui-shared/components/PageLayouts/LayoutWithTabs'
import { WelcomePage } from '../WelcomePage'
import { EXPANDED_MENU_PAGE_MIN_WIDTH } from '../pageMinWidth'
import { useNcAgentsPageSettings } from '../../useNcAgentsPageSettings'
import { useSearchParam } from '@netcracker/qubership-apihub-ui-shared/hooks/searchparams/useSearchParam'
import { WORKSPACE_SEARCH_PARAM } from '@netcracker/qubership-apihub-ui-shared/utils/search-params'
import { useDocumentTitle } from '@netcracker/qubership-apihub-ui-shared/hooks/common/useDocumentTitle'
import { PAGE_TITLES } from '../../pageTitles'

export const NamespacePage: FC = memo(() => {
  const { namespaceKey } = useParams()
  const [namespaceMode] = useActiveTabs()

  const workspace = useSearchParam(WORKSPACE_SEARCH_PARAM)

  // The welcome page needs the provider too: its toolbar locks the selectors while Create Snapshot or Promote Version
  // runs
  return (
    <ServicesPageProvider key={namespaceKey}>
      {workspace
        ? (
          <IdpUrlContextProvider>
            {/* The end of the publications is reported also while another page of the namespace is open */}
            <SnapshotPublicationHandler />
            <PromotedVersionHandler />
            <NamespacePageLayout menuItem={namespaceMode as NamespacePageRoute} />
          </IdpUrlContextProvider>
        )
        : <WelcomePage />}
    </ServicesPageProvider>
  )
})

const PATH_PARAM_TO_SUB_PAGE_MAP: Record<NamespacePageRoute, ReactNode> = {
  [SERVICES_PAGE]: <ServicesPage />,
  [SNAPSHOTS_PAGE]: <SnapshotsPage />,
  [AUTOMATION_PAGE]: <AutomationPage />,
  [SECURITY_REPORTS_PAGE]: <SecurityReportsPage />,
}

type NamespacePageLayoutProps = {
  menuItem: NamespacePageRoute
}

// Owns the tab title, not NamespacePage: NamespacePage renders WelcomePage instead of this layout until a workspace
// is selected, and a title set in the parent would overwrite the one of WelcomePage.
const NamespacePageLayout: FC<NamespacePageLayoutProps> = memo<NamespacePageLayoutProps>(({ menuItem }) => {
  const { agentId, namespaceKey } = useParams()
  const [, subTab] = useActiveTabs()
  useDocumentTitle(PAGE_TITLES.namespace({
    mode: menuItem,
    subTab: subTab,
    namespaceKey: namespaceKey,
    agentId: agentId,
  }))

  const { expandMainMenu, toggleExpandMainMenu } = useNcAgentsPageSettings()

  return (
    <PageWithMenu menuExpanded={expandMainMenu}>
      <LayoutWithToolbar
        toolbar={<NamespaceToolbar />}
        body={
          <LayoutWithTabs
            tabs={<NamespaceNavigationMenu open={expandMainMenu} setOpen={toggleExpandMainMenu} />}
            body={PATH_PARAM_TO_SUB_PAGE_MAP[menuItem]}
          />
        }
      />
    </PageWithMenu>
  )
})

NamespacePageLayout.displayName = 'NamespacePageLayout'

type PageWithMenuProps = {
  menuExpanded: boolean
}

const PageWithMenu = styled(Box, { shouldForwardProp: prop => prop !== 'menuExpanded' })<PageWithMenuProps>(
  ({ menuExpanded }) => ({
    height: '100%',
    minWidth: menuExpanded ? EXPANDED_MENU_PAGE_MIN_WIDTH : undefined,
  }),
)

export const SERVICES_NAMESPACE_PAGE_MODE = 'services'
export const SNAPSHOTS_NAMESPACE_PAGE_MODE = 'snapshots'
export const AUTOMATION_NAMESPACE_PAGE_MODE = 'automation'
export const SECURITY_REPORTS_NAMESPACE_PAGE_MODE = 'security'

export type NamespacePageMode =
  | typeof SERVICES_NAMESPACE_PAGE_MODE
  | typeof SNAPSHOTS_NAMESPACE_PAGE_MODE
  | typeof AUTOMATION_NAMESPACE_PAGE_MODE
  | typeof SECURITY_REPORTS_NAMESPACE_PAGE_MODE
