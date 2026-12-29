import type { FC, PropsWithChildren } from 'react'
import { memo } from 'react'
import { DiscoveryStartViewProvider } from './DiscoveryStartViewProvider'
import { ServicesStepsProvider } from './ServicesStepsProvider'
import { CreateSnapshotStateProvider } from './CreateSnapshotStateProvider'
import { PromoteVersionStateProvider } from './PromoteVersionStateProvider'

export const ServicesPageProvider: FC<PropsWithChildren> = memo(({ children }) => {
  return (
    <ServicesStepsProvider>
      <DiscoveryStartViewProvider>
        <PromoteVersionStateProvider>
          <CreateSnapshotStateProvider>
            {children}
          </CreateSnapshotStateProvider>
        </PromoteVersionStateProvider>
      </DiscoveryStartViewProvider>
    </ServicesStepsProvider>
  )
})
