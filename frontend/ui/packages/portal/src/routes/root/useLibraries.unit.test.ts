import { useQuery, type UseQueryOptions } from '@tanstack/react-query'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import type { Package } from '@netcracker/qubership-apihub-ui-shared/entities/packages'
import { FETCH_ERROR_EVENT } from '@netcracker/qubership-apihub-ui-shared/utils/requests'

import { useLibraries } from './useLibraries'

jest.mock('@tanstack/react-query', () => ({ useQuery: jest.fn() }))
jest.mock('./useLibrariesEnabled', () => ({ useLibrariesEnabled: () => true }))
jest.mock('./usePackages', () => ({ PACKAGES_QUERY_KEY: 'packages' }))
jest.mock('@netcracker/qubership-apihub-ui-shared/hooks/packages/usePackages', () => ({ getPackages: jest.fn() }))
jest.mock('@netcracker/qubership-apihub-ui-shared/utils/security', () => ({
  handleAuthentication: jest.fn(),
  isTokenRefreshed: () => false,
}))

// Renames update the returned groups under the same query key; membership changes produce a new key.
test('updates group names and changes the libraries query key only when membership changes', () => {
  const originalGroups = [{ key: 'w.group', name: 'Original' }] as Package[]
  const renamedGroups = [{ key: 'w.group', name: 'Renamed' }] as Package[]
  const addedGroups = [...renamedGroups, { key: 'w.added', name: 'Added' }] as Package[]
  const libraries = [{ libraryId: 'w.lib' }]
  const keys: unknown[] = []
  const returnedGroups: Package[][] = []
  function Harness(): null {
    const result = useLibraries({ parentPackageId: 'w', includeDescendants: true })
    returnedGroups.push(result.groups)
    expect(result.libraries).toBe(libraries)
    return null
  }
  try {
    for (const groups of [originalGroups, renamedGroups, addedGroups]) {
      jest.mocked(useQuery)
        .mockReturnValueOnce({ data: groups, isInitialLoading: false, error: null } as ReturnType<typeof useQuery>)
        .mockReturnValueOnce({ data: [], isInitialLoading: false, error: null } as ReturnType<typeof useQuery>)
        .mockReturnValueOnce({
          data: { libraries: libraries },
          isInitialLoading: false,
          error: null,
        } as ReturnType<typeof useQuery>)
      renderToStaticMarkup(createElement(Harness))
      keys.push((jest.mocked(useQuery).mock.calls.at(-1)![0] as UseQueryOptions).queryKey)
    }
    expect(keys[1]).toEqual(keys[0])
    expect(keys[2]).not.toEqual(keys[1])
    expect(returnedGroups[1]).toBe(renamedGroups)
    expect(returnedGroups[2]).toBe(addedGroups)
  } finally {
    jest.mocked(useQuery).mockReset()
  }
})

// The server page size includes items that the Library UI filters out.
test('loads the next catalog page before filtering favorite libraries', async () => {
  const fetchMock = jest.spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(Response.json({ items: Array(100).fill({ kind: 'dashboard' }) }))
    .mockResolvedValueOnce(Response.json({ items: [{ catalogItemId: 'w.lib', kind: 'library', name: 'Library' }] }))
  try {
    jest.mocked(useQuery).mockReturnValue({ isInitialLoading: false, error: null } as ReturnType<typeof useQuery>)
    renderToStaticMarkup(createElement(() => {
      useLibraries({ onlyFavorite: true, lastReleaseVersionDetails: true })
      return null
    }))
    const options = jest.mocked(useQuery).mock.calls.at(-1)![0] as UseQueryOptions
    const queryFn = options.queryFn as (context: { signal: AbortSignal }) => Promise<unknown>
    await expect(queryFn({ signal: new AbortController().signal })).resolves.toMatchObject({
      libraries: [{ libraryId: 'w.lib', name: 'Library' }],
    })
    const url = new URL(String(fetchMock.mock.calls[1][0]), 'http://localhost')
    expect(url.pathname).toBe('/libraries-backend/api/v1/catalog')
    expect(Object.fromEntries(url.searchParams)).toEqual({
      kind: 'library',
      language: 'java',
      onlyFavorite: 'true',
      textFilter: '',
      lastReleaseVersionDetails: 'true',
      page: '1',
      limit: '100',
    })
  } finally {
    fetchMock.mockRestore()
    jest.mocked(useQuery).mockReset()
  }
})

// Library service failures remain available inline instead of dispatching the global fetch error event.
test.each([404, 500])('keeps a libraries %s response inline without dispatching FETCH_ERROR_EVENT', async status => {
  const dispatch = jest.fn()
  const originalDispatch = Object.getOwnPropertyDescriptor(globalThis, 'dispatchEvent')
  Object.defineProperty(globalThis, 'dispatchEvent', { configurable: true, value: dispatch })
  const fetchMock = jest.spyOn(globalThis, 'fetch').mockResolvedValue(
    new Response(
      JSON.stringify({ message: 'Libraries unavailable', status: status }),
      { status: status, headers: { 'Content-Type': 'application/json' } },
    ),
  )
  function Harness(): null {
    useLibraries({ parentPackageId: 'w' })
    return null
  }
  try {
    jest.mocked(useQuery).mockReturnValue(
      { data: undefined, isInitialLoading: false, error: null } as ReturnType<typeof useQuery>,
    )
    renderToStaticMarkup(createElement(Harness))
    const options = jest.mocked(useQuery).mock.calls.at(-1)![0] as UseQueryOptions
    const queryFn = options.queryFn as (context: { signal: AbortSignal }) => Promise<unknown>
    await expect(queryFn({ signal: new AbortController().signal })).rejects.toMatchObject({
      message: 'Libraries unavailable',
      status: status,
    })
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/libraries-backend/api/v1/catalog?'),
      expect.anything(),
    )
    expect(dispatch.mock.calls.filter(([event]) => event.type === FETCH_ERROR_EVENT)).toEqual([])
  } finally {
    fetchMock.mockRestore()
    jest.mocked(useQuery).mockReset()
    if (originalDispatch) {
      Object.defineProperty(globalThis, 'dispatchEvent', originalDispatch)
    } else {
      Reflect.deleteProperty(globalThis, 'dispatchEvent')
    }
  }
})
