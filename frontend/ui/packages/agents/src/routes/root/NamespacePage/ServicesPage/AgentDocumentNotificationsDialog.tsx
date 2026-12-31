import { type FC, memo } from 'react'

import {
  DocumentNotificationsDialog,
} from '@netcracker/qubership-apihub-ui-shared/components/DocumentNotificationsDialog/DocumentNotificationsDialog'
import { PopupDelegate, type PopupProps } from '@netcracker/qubership-apihub-ui-shared/components/PopupDelegate'

import { SHOW_DOCUMENT_NOTIFICATIONS_DIALOG, type ShowDocumentNotificationsDetail } from '../../../EventBusProvider'
import { useShowErrorNotification } from '../../BasePage/NotificationHandler'

export const AgentDocumentNotificationsDialog: FC = memo(() => (
  <PopupDelegate
    type={SHOW_DOCUMENT_NOTIFICATIONS_DIALOG}
    render={props => <AgentDocumentNotificationsPopup {...props} />}
  />
))

AgentDocumentNotificationsDialog.displayName = 'AgentDocumentNotificationsDialog'

const AgentDocumentNotificationsPopup: FC<PopupProps> = memo<PopupProps>(({ open, setOpen, detail }) => {
  const { packageKey, versionKey, documents, documentId, documentTitle } = detail as ShowDocumentNotificationsDetail
  const showErrorNotification = useShowErrorNotification()

  return (
    <DocumentNotificationsDialog
      open={open}
      onClose={() => setOpen(false)}
      packageKey={packageKey}
      versionKey={versionKey}
      documents={documents}
      initialSelection={documentId}
      fallbackTitle={documentTitle}
      onExportError={error => showErrorNotification({ message: error?.message })}
    />
  )
})

AgentDocumentNotificationsPopup.displayName = 'AgentDocumentNotificationsPopup'
