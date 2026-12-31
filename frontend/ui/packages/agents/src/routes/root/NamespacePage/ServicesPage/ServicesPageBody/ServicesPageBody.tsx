import { Box, styled } from '@mui/material'
import { type FC, memo, type ReactNode } from 'react'

import { ServicesPageFooter } from '../ServicesPageFooter'
import { useSnapshotPublications } from '../ServicesPageProvider/CreateSnapshotStateProvider'
import { usePromotedVersions } from '../ServicesPageProvider/PromoteVersionStateProvider'
import { useActiveStepKey } from '../ServicesPageProvider/ServicesStepsProvider'
import {
  CREATE_SNAPSHOT_STEP_KEY,
  DISCOVER_SERVICES_STEP_KEY,
  PROMOTE_VERSION_STEP_KEY,
  type StepKey,
} from '../ServicesPageProvider/servicesSteps'
import { CreateSnapshotStep } from './CreateSnapshotStep/CreateSnapshotStep'
import { DiscoverServicesStep } from './DiscoverServicesStep/DiscoverServicesStep'
import { SERVICES_DISCOVERY_VIEW, useDiscoveryView } from './DiscoverServicesStep/useDiscoveryView'
import { PromoteVersionStep } from './PromoteVersionStep/PromoteVersionStep'

const STEP_KEY_TO_CONTENT_MAP: Record<StepKey, ReactNode> = {
  [DISCOVER_SERVICES_STEP_KEY]: <DiscoverServicesStep/>,
  [CREATE_SNAPSHOT_STEP_KEY]: <CreateSnapshotStep/>,
  [PROMOTE_VERSION_STEP_KEY]: <PromoteVersionStep/>,
}

export const ServicesPageBody: FC = memo(() => {
  const activeStepKey = useActiveStepKey()
  const discoveryView = useDiscoveryView()
  const { isSnapshotCreationFailed } = useSnapshotPublications()
  const { isPromotionFailed } = usePromotedVersions()
  const isFooterShownByStepKey: Record<StepKey, boolean> = {
    [DISCOVER_SERVICES_STEP_KEY]: discoveryView === SERVICES_DISCOVERY_VIEW,
    [CREATE_SNAPSHOT_STEP_KEY]: !isSnapshotCreationFailed,
    [PROMOTE_VERSION_STEP_KEY]: !isPromotionFailed,
  }

  return (
    <>
      <StepContent>{STEP_KEY_TO_CONTENT_MAP[activeStepKey]}</StepContent>
      {isFooterShownByStepKey[activeStepKey] && <ServicesPageFooter/>}
    </>
  )
})

ServicesPageBody.displayName = 'ServicesPageBody'

const StepContent = styled(Box)({
  flex: 1,
  minHeight: 0,
  display: 'flex',
  flexDirection: 'column',
})
