import type { Service } from '@agents/entities/services'
import {
  COMPLETE_DISCOVERY_STATUS,
  ERROR_DISCOVERY_STATUS,
  NONE_DISCOVERY_STATUS,
  RUNNING_DISCOVERY_STATUS,
} from '@agents/entities/statuses'
import {
  FAILED_DISCOVERY_VIEW,
  getDiscoveryView,
  LOADING_DISCOVERY_VIEW,
  NO_SERVICES_DISCOVERY_VIEW,
  NOT_RUN_DISCOVERY_VIEW,
  SERVICES_DISCOVERY_VIEW,
} from './useDiscoveryView'

const SERVICE: Service = { key: 'api-linter-service', specs: [] }

describe('getDiscoveryView', () => {
  test('shows the loading view until the first answer arrives', () => {
    expect(getDiscoveryView({ status: NONE_DISCOVERY_STATUS, services: [] }, true, false)).toBe(LOADING_DISCOVERY_VIEW)
  })

  test('offers to run a discovery when none has run', () => {
    expect(getDiscoveryView({ status: NONE_DISCOVERY_STATUS, services: [] }, false, false)).toBe(NOT_RUN_DISCOVERY_VIEW)
  })

  test('keeps the view of the start until a running discovery finds a service', () => {
    expect(getDiscoveryView({ status: RUNNING_DISCOVERY_STATUS, services: [] }, false, false, FAILED_DISCOVERY_VIEW))
      .toBe(FAILED_DISCOVERY_VIEW)
    expect(getDiscoveryView({ status: RUNNING_DISCOVERY_STATUS, services: [] }, false, false, SERVICES_DISCOVERY_VIEW))
      .toBe(SERVICES_DISCOVERY_VIEW)
  })

  test('offers to run a discovery while one runs with no known start and no service found', () => {
    expect(getDiscoveryView({ status: RUNNING_DISCOVERY_STATUS, services: [] }, false, false))
      .toBe(NOT_RUN_DISCOVERY_VIEW)
  })

  test('shows the services of a running discovery once it finds one', () => {
    expect(
      getDiscoveryView({ status: RUNNING_DISCOVERY_STATUS, services: [SERVICE] }, false, false, NOT_RUN_DISCOVERY_VIEW),
    )
      .toBe(SERVICES_DISCOVERY_VIEW)
  })

  test('shows the failed state when the discovery failed', () => {
    expect(getDiscoveryView({ status: ERROR_DISCOVERY_STATUS, services: [] }, false, false)).toBe(FAILED_DISCOVERY_VIEW)
  })

  test('shows the failed state when the services request fails', () => {
    expect(getDiscoveryView({ status: NONE_DISCOVERY_STATUS, services: [] }, false, true)).toBe(FAILED_DISCOVERY_VIEW)
  })

  test('shows that no service was found when a finished discovery found none', () => {
    expect(getDiscoveryView({ status: COMPLETE_DISCOVERY_STATUS, services: [] }, false, false))
      .toBe(NO_SERVICES_DISCOVERY_VIEW)
  })

  test('shows the services that a finished discovery found', () => {
    expect(getDiscoveryView({ status: COMPLETE_DISCOVERY_STATUS, services: [SERVICE] }, false, false))
      .toBe(SERVICES_DISCOVERY_VIEW)
  })
})
