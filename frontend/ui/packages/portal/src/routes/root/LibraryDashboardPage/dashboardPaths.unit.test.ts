import { getDashboardPath, parseDashboardVersion } from './dashboardPaths'

// The server resolves bare names and returns exact pins.
test('keeps the returned pin intact and encodes each segment once', () => {
  expect(parseDashboardVersion('release+1')).toEqual({ name: 'release+1' })
  expect(parseDashboardVersion('release+1@2')).toEqual({ name: 'release+1', revision: 2 })
  expect(getDashboardPath('a/b', 'release+1@2')).toBe(
    '/portal/library-dashboards/a%2Fb/versions/release%2B1%402/overview',
  )
})

// Revision numbers are canonical positive int32 values.
test.each(['', '@1', 'x@0', 'x@01', 'x@2147483648', 'x@1@2', 'x@', ' x'])('rejects invalid version %s', value => {
  expect(parseDashboardVersion(value)).toBeUndefined()
})
