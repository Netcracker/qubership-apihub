import type { Page } from '@playwright/test'
import { Autocomplete, Button, Content, Tab, TextField, Title } from '@shared/components/base'

export class ProfilePage {
  readonly exitBtn = new Button(this.page.getByTestId('ExitButton'), 'Exit')
  readonly personalAccessTokensTab = new Tab(
    this.page.getByTestId('PersonalAccessTokensTabButton'),
    'Personal Access Tokens',
  )
  readonly cardTitle = new Title(this.page.getByTestId('CardHeaderTitle'), 'Personal Access Tokens')
  readonly nameTxtFld = new TextField(this.page.getByTestId('NameTextField'), 'Name')
  readonly expirationAc = new Autocomplete(this.page.getByTestId('ExpirationAutocomplete'), 'Expiration')
  readonly generateBtn = new Button(this.page.getByTestId('GenerateButton'), 'Generate')
  readonly nameColHeader = new Content(this.page.getByRole('columnheader', { name: 'Name', exact: true }), 'Name column header')
  readonly expirationDateColHeader = new Content(
    this.page.getByRole('columnheader', { name: 'Expiration Date', exact: true }),
    'Expiration Date column header',
  )
  readonly statusColHeader = new Content(
    this.page.getByRole('columnheader', { name: 'Status', exact: true }),
    'Status column header',
  )

  constructor(private readonly page: Page) {}
}
