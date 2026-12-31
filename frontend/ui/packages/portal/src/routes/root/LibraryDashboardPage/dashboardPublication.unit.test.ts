import { portalRequestJson } from '@portal/utils/requests'

import { getDashboardVersions } from './api/useDashboardVersions'
import { findPublishedRevision, getDashboardPublication } from './dashboardPublication'

jest.mock('@portal/utils/requests', () => ({ LIBRARIES_API_BASE_PATH: '/api/v1', portalRequestJson: jest.fn() }))

beforeEach(() => jest.clearAllMocks())

const reference = { libraryId: 'w.lib', version: '1.0' }
const draft = { version: 'release+1', status: 'draft', references: [reference], labels: [], jdeps: '  ' } as const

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

test.each([{ version: 'release 1' }, { previousVersion: 'release 1@1' }])(
  'preserves internal spaces in %j',
  fields => {
    expect(getDashboardPublication('w.d', { ...draft, ...fields })).toMatchObject(fields)
  },
)

test.each([' release', 'release ', '../evil', 'a/../b', 'release 1@1'])('rejects publication version %j', version => {
  expect(() => getDashboardPublication('w.d', { ...draft, version: version }))
    .toThrow('Enter a valid version without a revision suffix.')
})

// The same item cannot be referenced twice, even at different revisions.
test.each([
  { version: 'v@1' },
  { previousVersion: 'v@0' },
  { references: [reference, { ...reference, version: '2' }] },
  { references: [{ dashboardId: 'w.d', version: 'v@1' }] },
  { references: [{ dashboardId: 'other', version: 'v' }] },
  { references: [{ ...reference, libraryId: '' }] },
])('rejects invalid publication fields %j', fields => {
  expect(() => getDashboardPublication('w.d', { ...draft, ...fields })).toThrow()
})

// A decoded reference can violate the single-ID TypeScript union.
test.each(['other', ''])('rejects a reference carrying both IDs when the dashboard ID is %j', dashboardId => {
  const invalid = { ...reference }
  Object.assign(invalid, { dashboardId: dashboardId })
  expect(() => getDashboardPublication('w.d', { ...draft, references: [invalid] }))
    .toThrow('Select one item and version per reference.')
})

test.each([
  { references: [reference, { libraryId: ' w.lib ', version: '2.0' }] },
  { references: [{ dashboardId: ' w.d', version: 'v@1' }] },
])('checks trimmed IDs for duplicates and self-reference in %j', fields => {
  expect(() => getDashboardPublication('w.d', { ...draft, ...fields }))
    .toThrow('Remove duplicate references and references to this dashboard.')
})

test('trims reference IDs, reference versions, and the previous version', () => {
  const publication = getDashboardPublication('w.d', {
    ...draft,
    previousVersion: ' earlier@1 ',
    references: [{ libraryId: ' w.lib ', version: ' 1.0 ' }, { dashboardId: ' w.child ', version: ' v@2 ' }],
  })
  expect(publication.previousVersion).toBe('earlier@1')
  expect(publication.references).toEqual([reference, { dashboardId: 'w.child', version: 'v@2' }])
})

test('omits a whitespace-only previous version', () => {
  expect(getDashboardPublication('w.d', { ...draft, previousVersion: '   ' })).not.toHaveProperty('previousVersion')
})

test('keeps commas within a label and drops blank labels', () => {
  expect(getDashboardPublication('w.d', { ...draft, labels: ['a,b', '  release  ', ''] }).labels)
    .toEqual(['a,b', 'release'])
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
  jest.mocked(portalRequestJson).mockResolvedValueOnce({
    revisions: Array(100).fill({ buildId: 'other', version: 'v@2' }),
  }).mockResolvedValueOnce({ revisions: [{ buildId: 'mine', version: 'v@1' }] })
  expect(findPublishedRevision('mine', await getDashboardVersions('d', { name: 'v' }))).toBe('v@1')
})
