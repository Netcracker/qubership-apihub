import {
  getDiscoveredServiceGroup,
  WITH_BASELINE_PACKAGE_GROUP,
  WITHOUT_API_DOCUMENTS_GROUP,
  WITHOUT_BASELINE_PACKAGE_GROUP,
} from './discoveredServiceGroups'

const DOCUMENT = { name: 'Linter Service API' }
const BASELINE_PACKAGE = { packageKey: 'QS.LINT', name: 'API Linter Service' }

describe('discoveredServiceGroups', () => {
  test('puts a service with API documents and a baseline package into the group with a baseline package', () => {
    expect(getDiscoveredServiceGroup({ specs: [DOCUMENT], baseline: BASELINE_PACKAGE }))
      .toBe(WITH_BASELINE_PACKAGE_GROUP)
  })

  test('puts a service with API documents and no baseline package into the group without one', () => {
    expect(getDiscoveredServiceGroup({ specs: [DOCUMENT] })).toBe(WITHOUT_BASELINE_PACKAGE_GROUP)
  })

  test('puts a service without API documents into its own group, whatever its baseline package', () => {
    expect(getDiscoveredServiceGroup({ specs: [], baseline: BASELINE_PACKAGE })).toBe(WITHOUT_API_DOCUMENTS_GROUP)
    // A response without a list of documents leaves `specs` undefined
    expect(getDiscoveredServiceGroup({ baseline: BASELINE_PACKAGE })).toBe(WITHOUT_API_DOCUMENTS_GROUP)
  })
})
