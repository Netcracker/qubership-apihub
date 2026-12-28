import { HttpError } from '@netcracker/qubership-apihub-ui-shared/utils/responses'

import { portalRequestJson } from '@portal/utils/requests'

import { getDashboardChanges, getDashboardChangesPage, getDashboardSummary } from './useDashboardChanges'

jest.mock('@portal/utils/requests', () => ({ LIBRARIES_API_BASE_PATH: '/api/v1', portalRequestJson: jest.fn() }))
const request = jest.mocked(portalRequestJson)

beforeEach(() => jest.clearAllMocks())

// Only missing content means there is no comparison.
test('keeps a missing comparison separate from an unavailable revision', async () => {
  request.mockResolvedValueOnce({ comparisonId: 'c' }).mockRejectedValueOnce(new HttpError('missing', '3413', 404))
    .mockRejectedValueOnce(new HttpError('revision', '3410', 404))
  expect(await getDashboardSummary('d', 'v@1')).toEqual({ comparisonId: 'c' })
  expect(await getDashboardSummary('d', 'v@1')).toBeNull()
  await expect(getDashboardSummary('d', 'v@1')).rejects.toMatchObject({ code: '3410' })
})

test('reads all pages of changes for one class', async () => {
  request.mockResolvedValueOnce({ comparison: {}, changes: Array(100).fill({ libraryId: 'a' }) }).mockResolvedValueOnce(
    {
      comparison: {},
      changes: [{ libraryId: 'b' }],
    },
  )
  expect(await getDashboardChanges('d', 'v@1', 'changes', 'A+B')).toHaveLength(101)
  expect(request.mock.calls.at(-1)?.[0]).toBe('/dashboards/d/versions/v%401/classes/A%2BB/changes?limit=100&page=1')
})

test.each([['classes', 'changes'], ['references', 'changes/references']] as const)(
  'loads separate %s pages and normalizes a null list',
  async (key, path) => {
    request.mockResolvedValueOnce({ comparison: {}, [key]: [{ libraryId: 'a' }] })
      .mockResolvedValueOnce({ comparison: {}, [key]: null })
    const { signal } = new AbortController()

    await expect(getDashboardChangesPage('d', 'v@1', key, 0, signal)).resolves.toEqual([{ libraryId: 'a' }])
    await expect(getDashboardChangesPage('d', 'v@1', key, 1, signal)).resolves.toEqual([])
    expect(request.mock.calls.map(([url]) => url)).toEqual([
      `/dashboards/d/versions/v%401/${path}?limit=100&page=0`,
      `/dashboards/d/versions/v%401/${path}?limit=100&page=1`,
    ])
    expect(request.mock.calls[1][3]).toBe(signal)
  },
)

test.each(['classes', 'references'] as const)('returns null for missing %s comparison rows', async key => {
  request.mockRejectedValueOnce(new HttpError('Missing content', '3413', 404))
  await expect(getDashboardChangesPage('d', 'v@1', key, 0)).resolves.toBeNull()
})

test.each(['classes', 'references'] as const)('propagates an unavailable revision for %s', async key => {
  const error = new HttpError('Unavailable revision', '3410', 404)
  request.mockRejectedValueOnce(error)
  await expect(getDashboardChangesPage('d', 'v@1', key, 1)).rejects.toBe(error)
})

test('rejects a class changes request without a class ID', async () => {
  await expect(getDashboardChanges('d', 'v@1', 'changes')).rejects.toThrow('class ID')
  expect(request).not.toHaveBeenCalled()
})
