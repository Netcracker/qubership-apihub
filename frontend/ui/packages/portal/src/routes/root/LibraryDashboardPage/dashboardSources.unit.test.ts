import {
  formatSource,
  getClassInventory,
  getClassQuery,
  getSourceKey,
  groupSourceChanges,
  matchesDashboardChange,
  normalizeSource,
  shouldFetchMoreFilteredRows,
} from './dashboardSources'

beforeEach(() => jest.clearAllMocks())

const emptyFilteredPage = { filteredCount: 0, hasNextPage: true, isFetchingNextPage: false, error: null }

test('loads the next page when the current pages contain no matching rows', () => {
  expect(shouldFetchMoreFilteredRows(emptyFilteredPage)).toBe(true)
})

test.each([
  { filteredCount: 1 },
  { hasNextPage: false },
  { hasNextPage: undefined },
  { isFetchingNextPage: true },
  { error: new Error('Next page is unavailable') },
])('pauses automatic loading when the pagination state includes %o', state => {
  expect(shouldFetchMoreFilteredRows({ ...emptyFilteredPage, ...state })).toBe(false)
})

const source = {
  classId: 'A',
  dashboardId: 'd',
  dashboardVersion: 'v@1',
  libraryId: 'lib',
  version: '1',
  paths: null,
  usedBy: null,
}

// Navigation groups names while the detail picker distinguishes owners.
test('keeps two sources behind one class link', () => {
  const other = { ...source, dashboardId: 'child', paths: [['d', 'child']], usedBy: ['B'] }
  expect(getClassInventory([source, other])).toEqual([source])
  expect(getSourceKey(source)).not.toBe(getSourceKey(other))
  expect(normalizeSource(source)).toMatchObject({ paths: [], usedBy: [] })
  expect(normalizeSource(other)).toEqual(other)
})

// The server defaults to used classes, so false must also be explicit.
test.each([true, false])('sends usedOnly=%s on every page', usedOnly => {
  expect(getClassQuery(2, 100, usedOnly).get('usedOnly')).toBe(String(usedOnly))
})

// Removed sources lack a current version and remain distinct by owner.
test('groups class changes by the full source identity', () => {
  const row = { libraryId: 'lib', dashboardId: 'a', previousVersion: '1', paths: null }
  const groups = groupSourceChanges([row, { ...row, dashboardId: 'b' }, row])
  expect(Object.values(groups).map(group => group.length)).toEqual([2, 1])
})

// Search narrows rows across sources and selected severities are alternatives.
test('combines class or reference search with positive severity counts', () => {
  const row = { ...source, changeCounts: { breaking: 0, annotation: 1 } }
  expect(matchesDashboardChange(row, ' LIB ', ['breaking', 'annotation'])).toBe(true)
  expect(matchesDashboardChange(row, 'A', ['breaking'])).toBe(false)
  expect(matchesDashboardChange(row, 'other', [])).toBe(false)
  expect(matchesDashboardChange({ ...row, paths: [['nested']] }, 'NEST', [])).toBe(true)
})

test('matches both current and previous dashboard revisions', () => {
  const row = {
    ...source,
    dashboardVersion: 'release@2',
    previousDashboardVersion: 'baseline@1',
    changeCounts: { breaking: 1 },
  }

  expect(matchesDashboardChange(row, ' RELEASE@2 ', ['breaking'])).toBe(true)
  expect(matchesDashboardChange(row, 'baseline@1', ['breaking'])).toBe(true)
})

test('uses single spacing when a source has no dashboard revision', () => {
  expect(formatSource({
    dashboardId: 'ws.dash',
    libraryId: 'ws.lib',
    previousVersion: '1.0',
    version: '2.0',
    paths: null,
  })).toBe('ws.dash · ws.lib 1.0 → 2.0')
})
