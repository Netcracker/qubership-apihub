import { HttpError } from '@netcracker/qubership-apihub-ui-shared/utils/responses'
import { getCatalogError } from '../catalog/catalogErrors'
import {
  getClassInventory,
  getClassQuery,
  getSourceKey,
  matchesDashboardChange,
  normalizeSource,
} from './dashboardSources'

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

// A missing class can still be available outside the usage filter.
test('suggests widening the filter for missing details', () => {
  expect(getCatalogError(new HttpError('Missing', '3413', 404), 'class')).toContain('all classes')
})
// Search narrows rows across sources and selected severities are alternatives.
test('combines class or reference search with positive severity counts', () => {
  const row = { ...source, changeCounts: { breaking: 0, annotation: 1 } }
  expect(matchesDashboardChange(row, ' LIB ', ['breaking', 'annotation'])).toBe(true)
  expect(matchesDashboardChange(row, 'A', ['breaking'])).toBe(false)
  expect(matchesDashboardChange(row, 'other', [])).toBe(false)
  expect(matchesDashboardChange({ ...row, paths: [['nested']] }, 'NEST', [])).toBe(true)
})
