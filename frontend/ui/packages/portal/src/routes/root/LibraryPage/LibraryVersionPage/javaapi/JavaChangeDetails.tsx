import { type FC, useMemo } from 'react'

import {
  type JavaApiChangeDescription,
  JavaApiChangesClassListBuilder,
  type JavaApiClassListItem,
} from '@netcracker/qubership-apihub-api-doc-viewer'
import { REPLACE_ACTION_TYPE } from '@netcracker/qubership-apihub-ui-shared/entities/change-severities'
import type { OperationChanges } from '@netcracker/qubership-apihub-ui-shared/entities/operation-changelog'
import { sortChanges } from '@netcracker/qubership-apihub-ui-shared/utils/api-changes'
import { ChangesSubTable } from '@netcracker/qubership-apihub-ui-shared/widgets/ChangesViewWidget/components/ChangesSubTable'

import type { LibraryChangeDto } from '@portal/entities/libraries'

type Props = { className: string; rows?: readonly LibraryChangeDto[]; isLoading: boolean; columnCount: number }

export const JavaChangeDetails: FC<Props> = ({ className, rows, isLoading, columnCount }) => {
  const changes = useMemo<readonly JavaApiChangeDescription[]>(
    () =>
      new JavaApiChangesClassListBuilder({ changes: rows ?? [] })
        .build().find((item: JavaApiClassListItem) => item.className === className)?.changes ?? [],
    [rows, className],
  )
  const changeLines: OperationChanges = useMemo(() => {
    const lines = changes.map(({ severity, description, typeChange }, index) => ({
      description: description,
      severity: severity,
      typeChange: typeChange,
      action: REPLACE_ACTION_TYPE,
      scope: `${index}`,
    } as const))
    return [
      ...lines.filter(line => line.typeChange),
      ...sortChanges(lines.filter(line => !line.typeChange)),
    ]
  }, [changes])

  return <ChangesSubTable changes={changeLines} isLoading={isLoading} columnCount={columnCount} />
}
JavaChangeDetails.displayName = 'JavaChangeDetails'
