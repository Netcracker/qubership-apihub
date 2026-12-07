import { expect, type Page, test as report } from '@playwright/test'
import { Button, Content } from '@shared/components/base'
import { ApiSpecView, RawView } from '@shared/components/custom'

export class ApiSpecPopup {

  readonly docBtn = new Button(this.page.getByTestId('ModeButton-doc'))
  readonly rawBtn = new Button(this.page.getByTestId('ModeButton-raw'))
  readonly schemaBtn = new Button(this.page.getByTestId('ModeButton-schema'), 'Schema')
  readonly introspectionBtn = new Button(this.page.getByTestId('ModeButton-introspection'), 'Introspection')
  readonly graphqlExplorerBtn = new Button(
    this.page.getByTestId('GraphqlApiSpecView').getByRole('button', { name: /^(Show|Hide) GraphiQL Explorer$/ }),
    'GraphiQL Explorer',
  )
  readonly docView = new ApiSpecView(this.page)
  readonly rawView = new RawView(this.page)

  constructor(private readonly page: Page) { }

  async openGraphqlExplorer(): Promise<void> {
    await report.step('Open the GraphiQL Explorer in the specification preview', async () => {
      const toggle = this.graphqlExplorerBtn.mainLocator
      await expect(toggle).toBeVisible()
      if (await toggle.getAttribute('aria-label') === 'Show GraphiQL Explorer') {
        await this.graphqlExplorerBtn.click()
      }
    })
  }

  getGraphqlField(name: string): Content {
    return new Content(this.page.getByTestId('GraphqlApiSpecView').getByText(name, { exact: true }).first(), name, 'GraphQL field')
  }
}
