import { type FC, memo } from 'react'

import {
  DocumentNotificationsDialog,
} from '@netcracker/qubership-apihub-ui-shared/components/DocumentNotificationsDialog/DocumentNotificationsDialog'
import { PopupDelegate, type PopupProps } from '@netcracker/qubership-apihub-ui-shared/components/PopupDelegate'

import {
  SHOW_DOCUMENT_NOTIFICATIONS_DIALOG,
  type ShowDocumentNotificationsDetail,
} from '@portal/routes/EventBusProvider'
import { useShowErrorNotification } from '@portal/routes/root/BasePage/Notification'
import { useDocuments } from '../useDocuments'

export const PortalDocumentNotificationsDialog: FC = memo(() => (
  <PopupDelegate
    type={SHOW_DOCUMENT_NOTIFICATIONS_DIALOG}
    render={props => <PortalDocumentNotificationsPopup {...props} />}
  />
))

PortalDocumentNotificationsDialog.displayName = 'PortalDocumentNotificationsDialog'

const PortalDocumentNotificationsPopup: FC<PopupProps> = memo<PopupProps>(({ open, setOpen, detail }) => {
  const { packageKey, versionKey, documentId, documentTitle } = detail as ShowDocumentNotificationsDetail
  const showErrorNotification = useShowErrorNotification()

  const { documents } = useDocuments({
    packageKey: packageKey,
    versionKey: versionKey,
    enabled: true,
  })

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

PortalDocumentNotificationsPopup.displayName = 'PortalDocumentNotificationsPopup'
