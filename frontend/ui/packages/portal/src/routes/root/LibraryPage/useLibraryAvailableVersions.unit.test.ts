import { QueryClient, QueryObserver, type UseQueryOptions, type UseQueryResult } from '@tanstack/react-query'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import type { LibraryAvailableVersionsDto } from '@portal/entities/libraries'
import { requestJsonWithError } from '@portal/utils/requestJsonWithError'
import { LIBRARIES_API_BASE_PATH } from '@portal/utils/requests'
import { useLibraryAvailableVersions } from './useLibraryAvailableVersions'

jest.mock('@tanstack/react-query', () => ({
  ...jest.requireActual('@tanstack/react-query'),
  useQuery: (options: UseQueryOptions<LibraryAvailableVersionsDto, Error>) => mockQuery(options),
}))
jest.mock('@portal/utils/requestJsonWithError', () => ({
  requestJsonWithError: jest.fn(),
}))
jest.mock('@portal/utils/requests', () => ({
  LIBRARIES_API_BASE_PATH: '/libraries-backend/api/v1',
}))

type QueryOptions = UseQueryOptions<LibraryAvailableVersionsDto, Error>
type QueryResult = Pick<UseQueryResult<LibraryAvailableVersionsDto, Error>, 'data' | 'isFetching' | 'error'>

const mockQuery = jest.fn<QueryResult, [QueryOptions]>()

beforeEach(() => {
  mockQuery.mockReset()
  jest.mocked(requestJsonWithError).mockReset()
})

// Changing the text filter keeps the previous version list visible until the new request completes.
test('preserves available versions while a new text filter is fetching', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, cacheTime: 0 } } })
  const observer = new QueryObserver<LibraryAvailableVersionsDto, Error>(client, {
    queryKey: ['idle'], enabled: false,
  })
  mockQuery.mockImplementation(options => {
    observer.setOptions(options)
    return observer.getCurrentResult()
  })
  jest.mocked(requestJsonWithError)
    .mockResolvedValueOnce({ versions: [{ version: '1.0' }, { version: '2.0' }] })
    .mockImplementationOnce(() => new Promise(() => undefined))
  renderVersions('')
  const unsubscribe = observer.subscribe(() => undefined)
  try {
    await observer.refetch()
    expect(renderVersions('').versions).toEqual(['1.0', '2.0'])

    const result = renderVersions('1')
    expect(result.isLoading).toBe(true)
    expect(result.versions).toEqual(['1.0', '2.0'])
    expect(mockQuery.mock.calls.at(-1)![0].keepPreviousData).toBe(true)
  } finally {
    unsubscribe()
    client.clear()
  }
})

// The first page encodes the library ID and filter and uses a signal that aborts with query cancellation.
test('requests the text filter and first page of 100 versions with the query cancellation signal', async () => {
  mockQuery.mockReturnValue({ data: undefined, isFetching: false, error: null })
  renderVersions('1 & 2', 'group/library')
  const [[options]] = mockQuery.mock.calls
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, cacheTime: 0 } } })
  const observer = new QueryObserver(client, options)
  jest.mocked(requestJsonWithError).mockImplementationOnce(() => new Promise(() => undefined))
  try {
    const fetching = observer.refetch()
    expect(requestJsonWithError).toHaveBeenCalledTimes(1)
    const [[path, init, requestOptions, signal]] = jest.mocked(requestJsonWithError).mock.calls
    const url = new URL(String(path), 'http://localhost')
    expect(url.pathname).toBe('/libraries/group%2Flibrary/available-versions')
    expect(Object.fromEntries(url.searchParams)).toEqual({ textFilter: '1 & 2', limit: '100', page: '0' })
    expect(init).toEqual({ method: 'GET' })
    expect(requestOptions).toEqual({ basePath: LIBRARIES_API_BASE_PATH })
    expect(signal).toBeInstanceOf(AbortSignal)
    await client.cancelQueries()
    await fetching
    expect(signal?.aborted).toBe(true)
  } finally {
    client.clear()
  }
})

function renderVersions(textFilter: string, libraryId = 'library'): ReturnType<typeof useLibraryAvailableVersions> {
  let result: ReturnType<typeof useLibraryAvailableVersions> | undefined
  renderToStaticMarkup(createElement(() => {
    result = useLibraryAvailableVersions(libraryId, textFilter)
    return null
  }))
  return result!
}
