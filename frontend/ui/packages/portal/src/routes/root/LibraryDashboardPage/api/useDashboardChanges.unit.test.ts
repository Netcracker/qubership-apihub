import { HttpError } from '@netcracker/qubership-apihub-ui-shared/utils/responses'
import { requestJsonWithError } from '@portal/utils/requestJsonWithError'
import { groupSourceChanges } from '../dashboardSources'
import { getDashboardChanges, getDashboardSummary } from './useDashboardChanges'

jest.mock('@portal/utils/requestJsonWithError', () => ({ requestJsonWithError: jest.fn() }))
jest.mock('@portal/utils/requests', () => ({ LIBRARIES_API_BASE_PATH: '/api/v1' }))
const request = jest.mocked(requestJsonWithError)

// Only missing content means there is no comparison.
test('keeps a missing comparison separate from an unavailable revision', async () => {
  request.mockResolvedValueOnce({ comparisonId: 'c' }).mockRejectedValueOnce(new HttpError('missing', '3413', 404))
    .mockRejectedValueOnce(new HttpError('revision', '3410', 404))
  expect(await getDashboardSummary('d', 'v@1')).toEqual({ comparisonId: 'c' })
  expect(await getDashboardSummary('d', 'v@1')).toBeNull()
  await expect(getDashboardSummary('d', 'v@1')).rejects.toMatchObject({ code: '3410' })
})

// The lists page on the raw envelope before grouping.
test.each(['references', 'classes', 'changes'] as const)('reads all %s pages', async key => {
  request.mockResolvedValueOnce({ comparison: {}, [key]: Array(100).fill({ libraryId: 'a' }) }).mockResolvedValueOnce({
    comparison: {},
    [key]: [{ libraryId: 'b' }],
  })
  expect(await getDashboardChanges('d', 'v@1', key, key === 'changes' ? 'A+B' : undefined)).toHaveLength(101)
  if (key === 'changes') {
    expect(request.mock.calls.at(-1)?.[0]).toBe('/dashboards/d/versions/v%401/classes/A%2BB/changes?limit=100&page=1')
  }
})

// Removed sources lack a current version and remain distinct by owner.
test('groups class changes by the full source identity', () => {
  const row = { libraryId: 'lib', dashboardId: 'a', previousVersion: '1', paths: null }
  expect([...groupSourceChanges([row, { ...row, dashboardId: 'b' }, row]).values()].map(group => group.length)).toEqual(
    [2, 1],
  )
})
