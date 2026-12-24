import type { FC } from 'react'
import { memo, useCallback } from 'react'

import CloseOutlinedIcon from '@mui/icons-material/CloseOutlined'
import { Box, CardHeader, Dialog, DialogContent, DialogTitle, IconButton } from '@mui/material'
import { ChangesViewAgentWidget } from './ChangesViewAgentWidget'
import type { Service } from '@agents/entities/services'
import type { PopupProps } from '@netcracker/qubership-apihub-ui-shared/components/PopupDelegate'
import { PopupDelegate } from '@netcracker/qubership-apihub-ui-shared/components/PopupDelegate'
import {
  useSnapshotPublications,
} from '../../routes/root/NamespacePage/ServicesPage/ServicesPageProvider/ServicesPublicationOptionsProvider'
import {
  getSnapshotServiceConfigs,
} from '../../routes/root/NamespacePage/ServicesPage/ServicesPageBody/CreateSnapshotStep/snapshotPublications'
import type { ServiceConfig } from '@agents/entities/publish-config'
import type { ApiType } from '@netcracker/qubership-apihub-ui-shared/entities/api-types'

export const SHOW_CHANGE_VIEW_DIALOG = 'show-change-view-dialog'

export type ChangeViewDialogDetail = {
  service: Service
  viewChangesUrl?: string
  apiType?: ApiType
}

export const ChangeViewContent: FC<PopupProps> = memo<PopupProps>(({ open, setOpen, detail }) => {
  const { service, apiType } = detail as ChangeViewDialogDetail
  const { snapshotPublications } = useSnapshotPublications()
  const {
    version,
    packageId,
  } = getSnapshotServiceConfigs(snapshotPublications)
    .find(({ serviceId }) => serviceId === service.key) as ServiceConfig

  const onClose = useCallback(() => {
    setOpen(false)
  }, [setOpen])

  return (
    <Dialog
      maxWidth="lg"
      fullWidth
      open={open}
      onClose={onClose}
    >
      <DialogTitle display="flex">
        <CardHeader
          sx={{ p: 0 }}
          title="Changelog"
        />
        <Box display="flex" marginLeft="auto" alignItems="center" gap={3}>
          <IconButton
            sx={{ color: 'text.primary' }}
            onClick={onClose}
          >
            <CloseOutlinedIcon/>
          </IconButton>
        </Box>
      </DialogTitle>

      <DialogContent sx={{ width: '100%' }}>
        <ChangesViewAgentWidget
          versionKey={version}
          packageKey={packageId}
          apiType={apiType}
        />
      </DialogContent>
    </Dialog>
  )
})

export const ChangeViewDialog: FC = memo(() => {
  return (
    <PopupDelegate
      type={SHOW_CHANGE_VIEW_DIALOG}
      render={props => <ChangeViewContent {...props}/>}
    />
  )
})
