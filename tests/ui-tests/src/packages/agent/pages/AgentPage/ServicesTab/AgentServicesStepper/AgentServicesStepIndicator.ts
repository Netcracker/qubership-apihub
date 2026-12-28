import type { Locator } from '@playwright/test'
import { Content, Progressbar, Tab } from '@shared/components/base'

export class AgentServiceTabStepIndicator extends Tab {

  readonly status = new Content(this.rootLocator.getByTestId('StepStatus'), this.componentName, 'step status')
  readonly progressBar = new Progressbar(this.rootLocator.getByRole('progressbar'), this.componentName, 'step progressbar')

  constructor(rootLocator: Locator, componentName?: string, componentType?: string) {
    super(rootLocator, componentName, componentType || 'step tab')
  }
}
