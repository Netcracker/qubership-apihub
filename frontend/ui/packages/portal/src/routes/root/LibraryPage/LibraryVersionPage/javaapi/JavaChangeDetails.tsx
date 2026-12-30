import { type FC, useMemo } from 'react'

import { REPLACE_ACTION_TYPE } from '@netcracker/qubership-apihub-ui-shared/entities/change-severities'
import type { OperationChanges } from '@netcracker/qubership-apihub-ui-shared/entities/operation-changelog'
import { severityOrder } from '@netcracker/qubership-apihub-ui-shared/utils/api-changes'
import { ChangesSubTable } from '@netcracker/qubership-apihub-ui-shared/widgets/ChangesViewWidget/components/ChangesSubTable'

import type { LibraryChangeDto } from '@portal/entities/libraries'

import { toLibraryChangeDescriptions } from './libraryChangeDescriptions'

type Props = { className: string; rows?: readonly LibraryChangeDto[]; isLoading: boolean; columnCount: number }

export const JavaChangeDetails: FC<Props> = ({ className, rows, isLoading, columnCount }) => {
  const changeLines: OperationChanges = useMemo(() => {
    const changes = toLibraryChangeDescriptions(className, rows ?? [])
    const lines = changes.map(({ severity, description, typeChange }, index) => ({
      description: description,
      severity: severity,
      typeChange: typeChange,
      action: REPLACE_ACTION_TYPE,
      scope: `${index}`,
    } as const))
    const bySeverity = (a: (typeof lines)[number], b: (typeof lines)[number]): number =>
      severityOrder[a.severity] - severityOrder[b.severity]
    return [
      ...lines.filter(line => line.typeChange).sort(bySeverity),
      ...lines.filter(line => !line.typeChange).sort(bySeverity),
    ]
  }, [rows, className])

  return <ChangesSubTable changes={changeLines} isLoading={isLoading} columnCount={columnCount} />
}
JavaChangeDetails.displayName = 'JavaChangeDetails'
