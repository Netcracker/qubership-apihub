import { portalRequestJson } from '@portal/utils/requests'

import { getCatalogItems } from './useCatalogItems'

jest.mock('@portal/utils/requests', () => ({ LIBRARIES_API_BASE_PATH: '/api/v1', portalRequestJson: jest.fn() }))

beforeEach(() => jest.clearAllMocks())

// Favorites span all parents and dashboards have no language or repository.
test('pages dashboard favorites before filtering by kind', async () => {
  const request = jest.mocked(portalRequestJson)
  request.mockResolvedValueOnce({ items: Array(100).fill({ kind: 'library' }) }).mockResolvedValueOnce({
    items: [{ kind: 'dashboard', catalogItemId: 'w.d' }],
  })
  expect(await getCatalogItems('dashboard', { onlyFavorite: true })).toEqual([{
    kind: 'dashboard',
    catalogItemId: 'w.d',
  }])
  const url = new URL(String(request.mock.calls[1][0]), 'http://localhost')
  expect(Object.fromEntries(url.searchParams)).toEqual({
    kind: 'dashboard',
    onlyFavorite: 'true',
    textFilter: '',
    limit: '100',
    page: '1',
  })
})
