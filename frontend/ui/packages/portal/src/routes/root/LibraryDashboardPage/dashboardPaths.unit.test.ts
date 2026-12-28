import { getDashboardPath, getDashboardSettingsPath, parseDashboardVersion } from './dashboardPaths'

beforeEach(() => jest.clearAllMocks())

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

test.each(['.', '..', '.@1', '..@1'])('rejects dot-segment version %s', value => {
  expect(parseDashboardVersion(value)).toBeUndefined()
})

test('encodes the dashboard ID once and defaults settings to General', () => {
  expect(getDashboardSettingsPath('ws/dash%1', 'general')).toBe(
    '/portal/library-dashboards/ws%2Fdash%251/settings/general',
  )
  expect(getDashboardSettingsPath('ws/dash%1')).toBe('/portal/library-dashboards/ws%2Fdash%251/settings/general')
})
