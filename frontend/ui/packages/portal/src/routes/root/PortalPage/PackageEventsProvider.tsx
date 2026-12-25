import type { FC } from 'react'
import { memo } from 'react'
import { Outlet, useParams } from 'react-router'
import { usePackage } from '../usePackage'
import { usePackageEvents } from './usePackageEvents'

export const PackageEventsProvider: FC = memo(() => {
  const { packageId } = useParams()
  const [packageObject] = usePackage({ showParents: true })

  usePackageEvents(packageId, packageObject)

  return <Outlet/>
})
