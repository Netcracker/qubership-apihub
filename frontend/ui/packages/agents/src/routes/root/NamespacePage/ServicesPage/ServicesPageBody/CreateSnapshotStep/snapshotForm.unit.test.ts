import type { Service } from '@agents/entities/services'
import { NO_PREVIOUS_VERSION_OPTION } from '@agents/entities/snapshots'
import {
  getSnapshotVersionError,
  SNAPSHOT_VERSION_EQUALS_BASELINE_ERROR,
  SNAPSHOT_VERSION_EXISTS_ERROR,
  splitByBaselineVersion,
} from './snapshotForm'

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
    expect(getSnapshotVersionError(NO_PREVIOUS_VERSION_OPTION, NO_PREVIOUS_VERSION_OPTION, []))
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
})

function createService(key: string, packageKey?: string, versionKeys: ReadonlyArray<string> = []): Service {
  return {
    key: key,
    specs: [],
    baseline: packageKey === undefined
      ? undefined
      : {
        packageKey: packageKey,
        name: packageKey,
        versions: versionKeys.map(versionKey => ({
          versionKey: versionKey,
          hasErrors: false,
          changelogHasErrors: false,
        })),
        url: '',
        releaseVersionPattern: '.*',
      },
  }
}
