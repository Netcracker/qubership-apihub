import type { Package } from '@netcracker/qubership-apihub-ui-shared/entities/packages'
import type { PackagePublicationEvent } from './packageEvents'
import { createPublicationNotification } from './publicationMessages'

const packageObject: Package = {
  key: 'pkg-1',
  alias: 'pkg-1',
  name: 'Catalog API',
  kind: 'dashboard',
}

function event(type: PackagePublicationEvent['type'], revision: number): PackagePublicationEvent {
  return {
    id: `pkg-1:${type}:1.0@${revision}`,
    type: type,
    version: '1.0',
    revision: revision,
    status: 'release',
  }
}

describe('createPublicationNotification', () => {
  it('creates a new version notification with a version link', () => {
    expect(createPublicationNotification(event('new-version', 1), packageObject)).toEqual({
      id: 'pkg-1:new-version:1.0@1',
      severity: 'info',
      persistent: true,
      title: 'New version published',
      messageTemplate: 'Published {link} version in release status in the Catalog API dashboard',
      links: [{
        path: '/portal/packages/pkg-1/1.0/overview/summary',
        displayName: '1.0',
      }],
    })
  })

  it('creates a new revision notification with specific revision and version links', () => {
    expect(createPublicationNotification(event('new-revision', 4), packageObject)).toEqual({
      id: 'pkg-1:new-revision:1.0@4',
      severity: 'info',
      persistent: true,
      title: 'New revision published',
      messageTemplate: 'Published {link} revision of {link} version in release status in the Catalog API dashboard',
      links: [{
        path: '/portal/packages/pkg-1/1.0%404/overview/summary',
        displayName: '@4',
      }, {
        path: '/portal/packages/pkg-1/1.0/overview/summary',
        displayName: '1.0',
      }],
    })
  })

  it('strips link placeholders from the package name so the template stays valid', () => {
    const trickyPackage: Package = {
      ...packageObject,
      name: 'Pets {link} API',
    }

    const notification = createPublicationNotification(event('new-version', 1), trickyPackage)

    expect(notification.messageTemplate).toBe('Published {link} version in release status in the Pets  API dashboard')
    expect(notification.messageTemplate?.split('{link}')).toHaveLength(2)
  })

  it('URL-encodes package, version, and revision path segments', () => {
    const encodedPackage: Package = {
      ...packageObject,
      key: 'group/pkg 1',
      name: 'Group Package',
      kind: 'package',
    }

    const notification = createPublicationNotification({
      ...event('new-revision', 12),
      version: '2026/1',
    }, encodedPackage)

    expect(notification.links?.[0]?.path).toBe('/portal/packages/group%2Fpkg%201/2026%2F1%4012/overview/summary')
    expect(notification.links?.[1]?.path).toBe('/portal/packages/group%2Fpkg%201/2026%2F1/overview/summary')
  })
})
