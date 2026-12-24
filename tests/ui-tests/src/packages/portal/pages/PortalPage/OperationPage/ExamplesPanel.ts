import { expect, type Page, test as report } from '@playwright/test'
import { BaseComponent, Button, Select } from '@shared/components/base'

// The dev server serves the worker as json.worker.js, a build as json.worker-<hash>.js.
const MONACO_JSON_WORKER_URL = /\/json\.worker[.-]/

export class ExamplesPanel extends BaseComponent {

  readonly requestTabBtn = new Button(this.mainLocator.getByRole('tab', { name: 'Request Example' }), 'Request Example')
  readonly responseTabBtn = new Button(this.mainLocator.getByRole('tab', { name: 'Response Example' }), 'Response Example')
  readonly fullScreenBtn = new Button(this.mainLocator.getByRole('button').first(), 'Full screen')
  readonly closeFullScreenBtn = new Button(this.page.getByTestId('CloseOutlinedIcon'), 'Close Full screen')
  readonly exampleSlt = new Select(this.mainLocator.locator('.MuiInputBase-root'), 'Example')
  readonly generateBtn = new Button(this.mainLocator.getByRole('button', { name: 'Generate', exact: true }), 'Generate')

  constructor(private readonly page: Page) {
    super(page.getByTestId('ExamplesPanel'), 'Examples', 'panel')
  }

  getCodeButton(code: number): Button {
    return new Button(this.mainLocator.getByRole('button', { name: code.toString() }), code.toString())
  }

  // The editor of the panel shows an example without its worker, so only a running worker proves that the JSON
  // language service of Monaco can start.
  async verifyJsonWorkerStarted(): Promise<void> {
    await report.step('Verify that the Examples editor started its JSON worker', async () => {
      await expect.poll(() => this.page.workers().some(worker => MONACO_JSON_WORKER_URL.test(worker.url()))).toBe(true)
    })
  }
}
