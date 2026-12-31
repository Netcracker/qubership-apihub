import { buildLibraryUpdatePatch } from './GeneralLibrarySettingsTabEditor'

jest.mock('@portal/routes/root/BasePage/Notification', () => ({ useShowSuccessNotification: jest.fn() }))
jest.mock('@portal/routes/root/useLibrary', () => ({ useUpdateLibrary: jest.fn() }))
jest.mock('@portal/routes/root/usePackage', () => ({ usePackage: jest.fn() }))

const library = { name: 'Library' }
const values = { name: '  New name  ', description: 'Updated description', defaultRole: 'none' }

test('trims a changed library name', () => {
  expect(buildLibraryUpdatePatch(library, values, { name: true })).toEqual({ name: 'New name' })
})

test('returns an empty patch when only surrounding whitespace changes', () => {
  expect(buildLibraryUpdatePatch(library, { ...values, name: ' Library ' }, { name: true })).toEqual({})
})

test('includes only the dirty description and default role', () => {
  expect(buildLibraryUpdatePatch(library, values, { description: true, defaultRole: true })).toEqual({
    description: 'Updated description',
    defaultRole: 'none',
  })
})
