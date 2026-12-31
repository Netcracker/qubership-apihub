import { getCatalogRoleLabel } from './catalogRoleLabel'

beforeEach(() => jest.clearAllMocks())

// The API represents private visibility with the role key "none".
test.each([['none', 'Private'], ['viewer', 'Viewer'], ['Custom approver', 'Custom approver']])(
  'displays role %s as %s',
  (key, label) => {
    expect(getCatalogRoleLabel(key)).toBe(label)
  },
)
