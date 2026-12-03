import { useQuery, useQueryClient } from '@tanstack/react-query'

import type { Key } from '@netcracker/qubership-apihub-ui-shared/entities/keys'
import { optionalSearchParams } from '@netcracker/qubership-apihub-ui-shared/utils/search-params'

import type {
  LibraryActivityHistoryDto,
  LibraryActivityItemDto,
  LibraryActivityType,
} from '@portal/entities/libraryActivities'
import { LIBRARIES_API_BASE_PATH, portalRequestJson } from '@portal/utils/requests'

const LIBRARY_ACTIVITY_HISTORY_QUERY_KEY = 'library-activity-history-query-key'

type LibraryActivityHistoryOptions = {
  libraryId: Key | undefined
  textFilter?: string
  types?: ReadonlyArray<LibraryActivityType>
  enabled: boolean
}

type LibraryActivityHistoryResult = {
  activities: ReadonlyArray<LibraryActivityItemDto>
  isLoading: boolean
  error: Error | null
}

type InvalidateLibraryActivityHistory = (libraryId: Key) => Promise<void>

export function useLibraryActivityHistory(options: LibraryActivityHistoryOptions): LibraryActivityHistoryResult {
  const { libraryId, textFilter = '', types = [], enabled = false } = options
  const { data, isLoading, error } = useQuery<LibraryActivityHistoryDto, Error>({
    queryKey: [LIBRARY_ACTIVITY_HISTORY_QUERY_KEY, libraryId, textFilter, types.join(',')],
    queryFn: ({ signal }) => fetchLibraryActivityHistory({ ...options, libraryId: libraryId! }, signal),
    enabled: !!libraryId && enabled,
    cacheTime: 1000,
    refetchOnMount: true,
  })

  return { activities: data?.events ?? [], isLoading: isLoading, error: error }
}

export function useInvalidateLibraryActivityHistory(): InvalidateLibraryActivityHistory {
  const queryClient = useQueryClient()
  return async libraryId => {
    await queryClient.invalidateQueries({ queryKey: [LIBRARY_ACTIVITY_HISTORY_QUERY_KEY, libraryId] })
  }
}

async function fetchLibraryActivityHistory(
  options: LibraryActivityHistoryOptions & { libraryId: Key },
  signal?: AbortSignal,
): Promise<LibraryActivityHistoryDto> {
  const searchParams = optionalSearchParams({
    textFilter: { value: options.textFilter ?? '' },
    types: { value: options.types },
  })
  return portalRequestJson<LibraryActivityHistoryDto>(
    `/libraries/${encodeURIComponent(options.libraryId)}/activity?${searchParams}`,
    { method: 'GET' },
    { basePath: LIBRARIES_API_BASE_PATH },
    signal,
  )
}
