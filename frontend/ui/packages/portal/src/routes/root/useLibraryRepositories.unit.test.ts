import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import type { LibraryRepository } from '@portal/entities/libraries'
import { portalRequestJson } from '@portal/utils/requests'
import { useLibraryRepositories } from './useLibraryRepositories'

type RepositoryQuery = {
  queryFn: (context: { signal: AbortSignal }) => Promise<LibraryRepository[]>
}

jest.mock('@tanstack/react-query', () => ({
  useQuery: (options: RepositoryQuery) => mockQuery(options),
}))
jest.mock('@portal/utils/requests', () => ({
  LIBRARIES_API_BASE_PATH: '/libraries-backend/api/v1',
  portalRequestJson: jest.fn(),
}))

const mockQuery = jest.fn<object, [RepositoryQuery]>(() => ({}))

test('loads repositories for each registry with the same signal and falls back to the registry ID', async () => {
  const releases = { registryId: 'team/a b', repository: 'releases' }
  const snapshots = { registryId: 'local', repository: 'snapshots' }
  jest.mocked(portalRequestJson)
    .mockResolvedValueOnce({ registries: [{ registryId: 'team/a b', name: 'Team' }, { registryId: 'local' }] })
    .mockResolvedValueOnce({ repositories: [releases] })
    .mockResolvedValueOnce({ repositories: [snapshots] })
  renderToStaticMarkup(createElement(() => {
    useLibraryRepositories()
    return null
  }))
  const [[{ queryFn }]] = mockQuery.mock.calls
  const { signal } = new AbortController()
  const repositories = await queryFn({ signal })

  const requests = jest.mocked(portalRequestJson).mock.calls
  expect(requests.map(([path]) => path)).toEqual([
    '/registries',
    '/registries/team%2Fa%20b/repositories',
    '/registries/local/repositories',
  ])
  for (const request of requests) {
    expect(request[3]).toBe(signal)
  }
  expect(repositories).toEqual([
    { ...releases, registryName: 'Team' },
    { ...snapshots, registryName: 'local' },
  ])
})
