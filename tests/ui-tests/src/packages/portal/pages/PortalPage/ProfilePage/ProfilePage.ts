import type { Page } from '@playwright/test'
import { Button, Tab, Title } from '@shared/components/base'

export class ProfilePage {
  readonly exitBtn = new Button(this.page.getByTestId('ExitButton'), 'Exit')
  readonly personalAccessTokensTab = new Tab(
    this.page.getByTestId('PersonalAccessTokensTabButton'),
    'Personal Access Tokens',
  )
  readonly cardTitle = new Title(this.page.getByTestId('CardHeaderTitle'), 'Personal Access Tokens')

  constructor(private readonly page: Page) {}
}
