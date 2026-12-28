import { toDashboardCreate } from './dashboardCreation'

beforeEach(() => jest.clearAllMocks())

// The package form supplies parentGroup and visibility but the dashboard service expects a parent ID and default role.
test('maps the selected group and private visibility without package fields', () => {
  expect(
    toDashboardCreate({
      name: ' Team ',
      alias: 'team',
      parentGroup: 'w.group',
      description: 'Sample',
      packageVisibility: true,
    }, 'w'),
  ).toEqual({
    name: 'Team',
    alias: 'team',
    parentPackageId: 'w.group',
    description: 'Sample',
    defaultRole: 'none',
  })
})

// A public dashboard inherits the backend default.
test('uses the current parent and omits a public role override', () => {
  expect(toDashboardCreate({ name: 'Team', alias: 'team' }, 'w')).toStrictEqual({
    name: 'Team',
    alias: 'team',
    parentPackageId: 'w',
  })
})
