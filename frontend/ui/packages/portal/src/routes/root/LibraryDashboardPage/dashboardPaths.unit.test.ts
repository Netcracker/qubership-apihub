import { getDashboardClassPath, getDashboardPath, getDashboardSettingsPath, parseDashboardVersion } from './dashboardPaths'

beforeEach(() => jest.clearAllMocks())

test('encodes the selected source in a dashboard class link', () => {
  const source = '["d","v@1",null,"lib","2.0",null]'
  expect(getDashboardClassPath('d', 'v@1', 'example.Foo', true, source)).toBe(
    `/portal/library-dashboards/d/versions/v%401/classes/example.Foo?usedOnly=true&source=${encodeURIComponent(source)}`,
  )
})

test.each([undefined, null, ''])('omits the source parameter when the source is %j', source => {
  expect(getDashboardClassPath('d', 'v@1', 'example.Foo', false, source)).toBe(
    '/portal/library-dashboards/d/versions/v%401/classes/example.Foo?usedOnly=false',
  )
})

// The server resolves bare names and returns exact pins.
test('keeps the returned pin intact and encodes each segment once', () => {
  expect(parseDashboardVersion('release+1')).toEqual({ name: 'release+1' })
  expect(parseDashboardVersion('release+1@2')).toEqual({ name: 'release+1', revision: 2 })
  expect(getDashboardPath('a/b', 'release+1@2')).toBe(
    '/portal/library-dashboards/a%2Fb/versions/release%2B1%402/overview',
  )
})

test.each(['release 1', '1.0/rc'])('accepts the bare version %s', name => {
  expect(parseDashboardVersion(name)).toEqual({ name })
})

test.each([
  { name: 'release 1', revision: 2 },
  { name: '1.0/rc', revision: 1 },
])('accepts the exact revision $name@$revision', ({ name, revision }) => {
  expect(parseDashboardVersion(`${name}@${revision}`)).toEqual({ name, revision })
})

// Revision numbers are canonical positive int32 values.
test.each(['', '@1', 'x@0', 'x@01', 'x@2147483648', 'x@1@2', 'x@'])('rejects invalid version %s', value => {
  expect(parseDashboardVersion(value)).toBeUndefined()
})

test.each([
  ' release', 'release ', 'release @1', 'release\t1', 'release\n1', 'release\r1', 'release\u00a01',
  'release\u00001', 'release\u007f1',
])('rejects invalid whitespace or control characters in %j', value => {
  expect(parseDashboardVersion(value)).toBeUndefined()
})

test.each([
  '.', '..', '.@1', '..@1', '../../ws.victim/versions/1.0@1', 'foo/../bar', 'foo/./bar@1', '../a', 'a/..',
])('rejects dot-segment version %s', value => {
  expect(parseDashboardVersion(value)).toBeUndefined()
})

test('encodes the dashboard ID once and defaults settings to General', () => {
  expect(getDashboardSettingsPath('ws/dash%1', 'general')).toBe(
    '/portal/library-dashboards/ws%2Fdash%251/settings/general',
  )
  expect(getDashboardSettingsPath('ws/dash%1')).toBe('/portal/library-dashboards/ws%2Fdash%251/settings/general')
})
