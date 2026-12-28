import { useEffect, useMemo } from 'react'
import { useSetSelectedOperationTags } from '../SelectedOperationTagsProvider'
import type { Operation } from '@netcracker/qubership-apihub-ui-shared/entities/operations'
import { DEFAULT_TAG } from '@netcracker/qubership-apihub-ui-shared/entities/operations'
import { deduplicate } from '@netcracker/qubership-apihub-ui-shared/utils/arrays'

export function useSelectOperationTags(
  originOperation: Operation | null | undefined,
  changedOperation: Operation | null | undefined,
): void {
  const operationsTags = useMemo(() => {
    const tagSet = new Set<string>([...(originOperation?.tags ?? []), ...(changedOperation?.tags ?? [])])

    return tagSet.size === 0 ? [DEFAULT_TAG] : Array.from(tagSet)
  }, [originOperation?.tags, changedOperation?.tags])

  const setSelectedOperationTags = useSetSelectedOperationTags()

  useEffect(() => {
    setSelectedOperationTags(prevState => deduplicate([...prevState, ...operationsTags]))
  }, [setSelectedOperationTags, operationsTags])
}
