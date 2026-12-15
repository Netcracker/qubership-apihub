import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { useQuery, type UseQueryOptions } from '@tanstack/react-query'

import type { Package } from '@netcracker/qubership-apihub-ui-shared/entities/packages'

import { useLibraries } from './useLibraries'

jest.mock('@tanstack/react-query', () => ({ useQuery: jest.fn() }))
jest.mock('./useLibrariesEnabled', () => ({ useLibrariesEnabled: () => true }))
jest.mock('./usePackages', () => ({ PACKAGES_QUERY_KEY: 'packages' }))
jest.mock('@netcracker/qubership-apihub-ui-shared/hooks/packages/usePackages', () => ({ getPackages: jest.fn() }))
jest.mock('@portal/utils/requests', () => ({ LIBRARIES_API_BASE_PATH: '/libraries-backend/api/v1' }))

test('reflects group renames without changing the libraries query key, and keys membership changes', () => {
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
        .mockReturnValueOnce({
          data: { libraries: libraries, groups: originalGroups }, isInitialLoading: false, error: null,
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
