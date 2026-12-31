import { type FC, memo } from 'react'
import { useParams } from 'react-router'
import { PageLayout } from '@netcracker/qubership-apihub-ui-shared/components/PageLayout'
import { Placeholder } from '@netcracker/qubership-apihub-ui-shared/components/Placeholder'
import { useDocumentTitle } from '@netcracker/qubership-apihub-ui-shared/hooks/common/useDocumentTitle'

import { NamespaceToolbar } from './NamespacePage/NamespaceToolbar'
import { PAGE_TITLES } from '../pageTitles'

export const WelcomePage: FC = memo(() => {
  const { agentId, namespaceKey } = useParams()
  useDocumentTitle(PAGE_TITLES.welcome({ agentId: agentId, namespaceKey: namespaceKey }))

  return (
    <PageLayout
      toolbar={
        <NamespaceToolbar />
      }
      body={
        <Placeholder
          title="Select source and destination"
          message="Choose cloud and namespace under From, then select a portal workspace under To."
          data-testid="SelectSourceAndDestinationState"
        />
      }
    />
  )
})
