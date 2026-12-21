import { requestJsonWithError } from '@portal/utils/requestJsonWithError'
import { getDashboardVersions } from './api/useDashboardVersions'
jest.mock('@portal/utils/requestJsonWithError', () => ({ requestJsonWithError: jest.fn() }))
jest.mock('@portal/utils/requests', () => ({ LIBRARIES_API_BASE_PATH: '/api/v1' }))
import { findPublishedRevision, getDashboardPublication } from './dashboardPublication'

const reference = { libraryId: 'w.lib', version: '1.0' }
const draft = { version: 'release+1', status: 'draft', references: [reference], labels: '', jdeps: '  ' } as const

// Optional reports must be omitted because the service rejects blank input.
test('sends a bare version and only direct references', () => {
  expect(getDashboardPublication('w.d', draft)).toStrictEqual({
    version: 'release+1',
    status: 'draft',
    references: [reference],
  })
})

// The configure table shows descendants that are owned by the pinned child.
test('omits nested references when republishing a dashboard', () => {
  const child = { dashboardId: 'w.child', version: 'v@2', references: [reference] }
  expect(getDashboardPublication('w.d', { ...draft, references: [child] }).references).toStrictEqual([{
    dashboardId: 'w.child',
    version: 'v@2',
  }])
})

// The same item cannot be referenced twice, even at different revisions.
test.each([
  { version: 'v@1' },
  { version: 'v 1' },
  { previousVersion: 'v@0' },
  { references: [reference, { ...reference, version: '2' }] },
  { references: [{ dashboardId: 'w.d', version: 'v@1' }] },
  { references: [{ dashboardId: 'other', version: 'v' }] },
  { references: [{ ...reference, libraryId: '' }] },
])('rejects invalid publication fields %j', fields => {
  expect(() => getDashboardPublication('w.d', { ...draft, ...fields })).toThrow()
})

// A decoded reference can violate the single-ID TypeScript union.
test('rejects a reference carrying both IDs', () => {
  const invalid = { ...reference }
  Object.assign(invalid, { dashboardId: 'other' })
  expect(() => getDashboardPublication('w.d', { ...draft, references: [invalid] })).toThrow()
})

// An empty list is valid, whereas a missing list is not.
test('sends an explicit empty list', () => {
  expect(getDashboardPublication('w.d', { ...draft, references: [] }).references).toEqual([])
})

test('rejects when no published revision matches the build', () => {
  expect(() => findPublishedRevision('mine', [{ buildId: 'other', version: 'v@1' }]))
    .toThrow('Published revision unavailable.')
})

// Completion can race a newer revision of the same version.
test('matches the completed build even on a later page', async () => {
  jest.mocked(requestJsonWithError).mockResolvedValueOnce({
    revisions: Array(100).fill({ buildId: 'other', version: 'v@2' }),
  }).mockResolvedValueOnce({ revisions: [{ buildId: 'mine', version: 'v@1' }] })
  expect(findPublishedRevision('mine', await getDashboardVersions('d', { name: 'v' }))).toBe('v@1')
})
