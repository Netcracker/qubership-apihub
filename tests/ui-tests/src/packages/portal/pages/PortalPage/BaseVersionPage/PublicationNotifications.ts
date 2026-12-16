import type { Locator, Page } from '@playwright/test'
import { BaseComponent, Button, Link } from '@shared/components/base'

export class PublicationNotification extends BaseComponent {

  readonly revisionLnk = new Link(this.mainLocator.getByRole('link', { name: /^@\d+$/ }), 'Revision link')
  readonly closeBtn = new Button(this.mainLocator.getByTestId('ClosePublicationNotification'), 'Close')

  constructor(rootLocator: Locator, componentName?: string) {
    super(rootLocator, componentName || 'Publication notification', 'notification')
  }

  versionLnk(version: string): Link {
    return new Link(this.mainLocator.getByRole('link', { name: version, exact: true }), `${version} link`)
  }
}

export class PublicationNotifications extends BaseComponent {

  constructor(page: Page) {
    super(page.getByTestId('Snackbar'), 'Publication notifications', 'notifications')
  }

  notification(index = 0): PublicationNotification {
    return new PublicationNotification(this.mainLocator.getByTestId('PublicationNotification').nth(index))
  }
}
