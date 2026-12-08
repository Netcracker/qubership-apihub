import { expect, type Page, test as report } from '@playwright/test'
import { createItemGetter, getDownloadedFile, type ItemGetterConfig } from '@services/utils'
import { Button, Chip, Link, Placeholder, Tab } from '@shared/components/base'
import { RawView } from '@shared/components/custom/views/RawView'
import type { DownloadedTestFile } from '@shared/entities'
import { ValidatedDocumentSelect } from './ValidatedDocumentSelect'
import { ValidationResultsTableRow } from './ValidationResultsTableRow'

export class ApiQualityTab extends Tab {
  readonly noResultsPlaceholder = new Placeholder(
    this.page.getByTestId('ApiQualityNoResultsPlaceholder'),
    'API Quality no results',
  )
  readonly documentSlt = new ValidatedDocumentSelect(this.page)
  readonly nameLink = new Link(
    this.page.getByTestId('ValidationRulesetLinkName'),
    'Quality validation',
    'ruleset link',
  )
  readonly apiTypeChip = new Chip(
    this.page.getByTestId('ValidationRulesetApiTypeChip'),
    'Quality validation',
    'ruleset API type chip',
  )
  readonly statusChip = new Chip(
    this.page.getByTestId('ValidationRulesetStatusChip'),
    'Quality validation',
    'ruleset status chip',
  )
  readonly rawView = new RawView(this.page)
  readonly downloadResultsBtn = new Button(
    this.page.getByTestId('ValidationResultsDownloadButton'),
    'Download validation results',
  )
  readonly copyResultsBtn = new Button(
    this.page.getByTestId('ValidationResultsCopyButton'),
    'Copy validation results',
  )

  private readonly problemRowConfig: ItemGetterConfig<ValidationResultsTableRow> = {
    constructor: ValidationResultsTableRow,
    rootLocator: this.page.getByTestId('Cell-message'),
    navigateToParent: true,
    componentTypes: {
      singular: 'problem row',
      plural: 'problem rows',
    },
  }

  readonly getProblemRow = createItemGetter(this.problemRowConfig)

  constructor(protected readonly page: Page) {
    super(page.getByTestId('ApiQualityButton'), 'API Quality')
  }

  async downloadResults(): Promise<DownloadedTestFile> {
    return report.step('Download API Quality validation results', async () => {
      const downloadPromise = this.page.waitForEvent('download')
      await this.downloadResultsBtn.click()
      return getDownloadedFile(await downloadPromise)
    })
  }

  async copyResults(): Promise<string> {
    return report.step('Copy API Quality validation results', async () => {
      const readClipboard = (): Promise<string> => this.page.evaluate(() => navigator.clipboard.readText())
      const before = await readClipboard()
      let text = ''
      await this.copyResultsBtn.click()
      await expect.poll(async () => (text = await readClipboard())).not.toBe(before)
      return text
    })
  }
}
