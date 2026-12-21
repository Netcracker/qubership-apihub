import { type CatalogItemDto, toLibraryCatalogItems, toLibrarySearchResults } from './libraries'

const library: CatalogItemDto = {
  catalogItemId: 'w.lib',
  kind: 'library',
  name: 'Library',
  alias: 'lib',
  parentPackageId: 'w',
  isFavorite: true,
  defaultRole: 'viewer',
  createdAt: '2026-01-01T00:00:00Z',
  createdBy: 'user',
}
const dashboard: CatalogItemDto = { ...library, kind: 'dashboard', catalogItemId: 'w.dashboard' }

// Catalog rows need no Maven coordinates and retain release data in server order.
test('maps sparse libraries and skips dashboards', () => {
  const details = { version: '1', summary: { breaking: 0, annotation: 2 } }
  const rows = toLibraryCatalogItems([library, dashboard, {
    ...library,
    catalogItemId: 'w.next',
    lastReleaseVersionDetails: details,
  }])
  expect(rows.map(row => row.libraryId)).toEqual(['w.lib', 'w.next'])
  expect(rows[1].lastReleaseVersionDetails).toEqual(details)
})

// Search also exposes libraries outside the Java catalog.
test('keeps dashboards and non-Java search metadata in server order', () => {
  const hit = { ...library, language: 'go', repository: 'modules', coordinatesKey: 'example.org/lib' } as const
  expect(toLibrarySearchResults([dashboard, hit])).toEqual([{
    kind: 'dashboard',
    libraryId: 'w.dashboard',
    name: 'Library',
    alias: 'lib',
  }, {
    kind: 'library',
    libraryId: 'w.lib',
    name: 'Library',
    alias: 'lib',
    language: 'go',
    repository: 'modules',
    coordinatesKey: 'example.org/lib',
  }])
})
