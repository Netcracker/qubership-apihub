import type { FC } from 'react'
import { memo } from 'react'
import { Box, Divider, Typography } from '@mui/material'
import { NamespaceSelector } from './NamespaceSelector'
import { WorkspaceSelector } from './WorkspaceSelector'
import { AgentsSelector } from './AgentsSelector'
import { CloudIcon } from '@netcracker/qubership-apihub-ui-shared/icons/CloudIcon'
import { LARGE_TOOLBAR_SIZE, Toolbar } from '@netcracker/qubership-apihub-ui-shared/components/Toolbar'
import type { Pixel } from '@netcracker/qubership-apihub-ui-shared/utils/types'
import {
  useIsCreateSnapshotStepRunning,
} from './ServicesPage/ServicesPageBody/CreateSnapshotStep/useCreateSnapshotStepStatus'
import {
  useIsPromoteVersionStepRunning,
} from './ServicesPage/ServicesPageBody/PromoteVersionStep/usePromoteVersionStepStatus'

const FIELD_HEIGHT: Pixel = 44

// The large toolbar is 72px high, as in the design, and leaves 14px above and below the 44px fields; the design pads
// it by 16px on the sides
export const NamespaceToolbar: FC = memo(() => {
  // Another cloud, namespace, or workspace clears the snapshots and the promotions of the wizard: the outcome of a
  // running publication would show nowhere, and a request answered later would lose its section or add it to another
  // workspace
  const isCreateSnapshotStepRunning = useIsCreateSnapshotStepRunning()
  const isPromoteVersionStepRunning = useIsPromoteVersionStepRunning()
  const areSelectorsLocked = isCreateSnapshotStepRunning || isPromoteVersionStepRunning

  return (
    <Toolbar
      size={LARGE_TOOLBAR_SIZE}
      headerHeight={FIELD_HEIGHT}
      paddingX={2}
      header={
        <Box
          gap={2}
          display="flex"
          overflow="hidden"
          alignItems="center"
          minWidth="max-content"
          data-testid="NamespaceToolbar"
        >
          <Box display="flex" alignItems="center" gap={1}>
            <CloudIcon />
            <Typography variant="subtitle4" color="grey.500">From</Typography>
            <AgentsSelector disabled={areSelectorsLocked} />
            <NamespaceSelector disabled={areSelectorsLocked} />
          </Box>

          <Divider variant="fullWidth" flexItem={false} sx={{ height: 24, borderColor: 'grey.300' }} />

          <Box display="flex" alignItems="center" gap={1}>
            <Typography variant="subtitle4" color="grey.500">To</Typography>
            <WorkspaceSelector disabled={areSelectorsLocked} />
          </Box>
        </Box>
      }
    />
  )
})
