import type { Spec } from '@netcracker/qubership-apihub-ui-shared/entities/specs'
import { YAML_FILE_EXTENSION } from '@netcracker/qubership-apihub-ui-shared/utils/files'
import { OPENAPI_3_0_SPEC_TYPE } from '@netcracker/qubership-apihub-ui-shared/utils/specs'

import type { Service } from '@agents/entities/services'
import { NO_PREVIOUS_VERSION_OPTION } from '@agents/entities/snapshots'
import {
  getSnapshotBaselineOptions,
  getSnapshotVersionError,
  SNAPSHOT_VERSION_EQUALS_BASELINE_ERROR,
  SNAPSHOT_VERSION_EXISTS_ERROR,
  splitByBaselineVersion,
} from './snapshotForm'

const DOCUMENT: Spec = { key: 'spec', name: 'Spec', extension: YAML_FILE_EXTENSION, type: OPENAPI_3_0_SPEC_TYPE }
const FLAGS_WITH_ERRORS = { hasErrors: true, changelogHasErrors: false, apiProcessorVersion: undefined }
const SERVICES_WITH_ERRORS = [
  createService('service-a', 'PKG-A', ['2025.3'], ['2025.3']),
  createService('service-b', 'PKG-B', ['2025.3', '2025.2'], ['2025.2']),
]

describe('snapshotForm', () => {
  test('accepts a snapshot version with a dot that differs from the baseline version and the created snapshots', () => {
    expect(getSnapshotVersionError('2025.4', '2025.3', ['2025.4-a'])).toBeUndefined()
  })

  test('rejects a snapshot version with a restricted symbol', () => {
    expect(getSnapshotVersionError('2025#4', '2025.3', [])).toBe('Only \'A-Za-z0-9_.~-\' characters are allowed')
  })

  test('rejects a snapshot version equal to the baseline version', () => {
    expect(getSnapshotVersionError('2025.3', '2025.3', [])).toBe(SNAPSHOT_VERSION_EQUALS_BASELINE_ERROR)
  })

  test('accepts an empty snapshot version while no baseline version is selected', () => {
    expect(getSnapshotVersionError('', '', [])).toBeUndefined()
  })

  test('rejects the option text as a snapshot version while the baseline is that option', () => {
    expect(getSnapshotVersionError('No previous version', NO_PREVIOUS_VERSION_OPTION, []))
      .toBe(SNAPSHOT_VERSION_EQUALS_BASELINE_ERROR)
  })

  test('rejects the version of a created snapshot', () => {
    expect(getSnapshotVersionError('2025.4', '2025.3', ['2025.4'])).toBe(SNAPSHOT_VERSION_EXISTS_ERROR)
  })

  test('matches only the services whose baseline package holds the baseline version', () => {
    const holding = createService('service-a', 'PKG-A', ['2025.3'])
    const lacking = createService('service-b', 'PKG-B', ['2025.2'])
    const withoutPackage = createService('service-c')

    expect(splitByBaselineVersion([holding, lacking, withoutPackage], '2025.3')).toEqual({
      matching: [holding],
      notMatching: [lacking, withoutPackage],
    })
  })

  test('matches every service with "No previous version"', () => {
    const withPackage = createService('service-a', 'PKG-A', ['2025.3'])
    const withoutPackage = createService('service-b')

    expect(splitByBaselineVersion([withPackage, withoutPackage], NO_PREVIOUS_VERSION_OPTION)).toEqual({
      matching: [withPackage, withoutPackage],
      notMatching: [],
    })
  })

  test('compares a version named as the option text like any other baseline version', () => {
    const holding = createService('service-a', 'PKG-A', ['No previous version'])
    const lacking = createService('service-b', 'PKG-B', ['2025.3'])

    expect(splitByBaselineVersion([holding, lacking], 'No previous version')).toEqual({
      matching: [holding],
      notMatching: [lacking],
    })
  })

  test('takes the flags of a version from the selected services that hold it', () => {
    expect(getSnapshotBaselineOptions(SERVICES_WITH_ERRORS, ['service-b'], undefined)).toEqual({
      versionKeys: ['2025.3', '2025.2'],
      flagsByVersionKey: new Map([['2025.2', FLAGS_WITH_ERRORS]]),
    })
  })

  test('takes the flags from every service while none is selected', () => {
    expect(getSnapshotBaselineOptions(SERVICES_WITH_ERRORS, [], undefined).flagsByVersionKey)
      .toEqual(new Map([['2025.3', FLAGS_WITH_ERRORS], ['2025.2', FLAGS_WITH_ERRORS]]))
  })

  test('takes the flags from every service while no selected one holds the version', () => {
    const services = [
      createService('service-a', 'PKG-A', ['2025.3'], ['2025.3']),
      createService('service-c', 'PKG-C', ['2025.1']),
    ]

    expect(getSnapshotBaselineOptions(services, ['service-c'], undefined).flagsByVersionKey)
      .toEqual(new Map([['2025.3', FLAGS_WITH_ERRORS]]))
  })
})

function createService(
  key: string,
  packageKey?: string,
  versionKeys: ReadonlyArray<string> = [],
  versionKeysWithErrors: ReadonlyArray<string> = [],
): Service {
  return {
    key: key,
    specs: [DOCUMENT],
    baseline: packageKey === undefined
      ? undefined
      : {
        packageKey: packageKey,
        name: packageKey,
        versions: versionKeys.map(versionKey => ({
          versionKey: versionKey,
          hasErrors: versionKeysWithErrors.includes(versionKey),
          changelogHasErrors: false,
        })),
        url: '',
        releaseVersionPattern: '.*',
      },
  }
}
