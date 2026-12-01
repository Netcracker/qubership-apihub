import { type Locator, test as report } from '@playwright/test'
import { Button, TableCell, TableRow } from '@shared/components/base'
import { GroupNameCell } from './OverviewGroupRow/GroupNameCell'

export class OverviewGroupRow extends TableRow {

  readonly nameCell = new GroupNameCell(this.rootLocator, this.componentName)
  readonly groupTypeCell = new TableCell(this.rootLocator.getByTestId('Cell-group-type'), this.componentName, 'group type cell')
  readonly descriptionCell = new TableCell(this.rootLocator.getByTestId('Cell-description'), this.componentName, 'description cell')
  readonly apiTypeCell = new TableCell(this.rootLocator.getByTestId('Cell-api-type'), this.componentName, 'API type cell')
  readonly operationsNumberCell = new TableCell(this.rootLocator.getByTestId('Cell-operations-number'), this.componentName, 'operations number cell')
  readonly addBtn = new Button(this.rootLocator.getByTestId('AddButton'), this.componentName, 'add button')
  readonly editBtn = new Button(this.rootLocator.getByTestId('EditButton'), this.componentName, 'edit button')
  readonly exportBtn = new Button(this.rootLocator.getByTestId('ExportButton'), this.componentName, 'export button')
  readonly deleteBtn = new Button(this.rootLocator.getByTestId('DeleteButton'), this.componentName, 'delete button')

  constructor(rootLocator: Locator, componentName?: string, componentType?: string) {
    super(rootLocator, componentName, componentType || 'group row')
  }

  async openEditGroupDialog(): Promise<void> {
    await report.step(`Open "Edit group" dialog for the "${this.componentName}" group`, async () => {
      await this.hover()
      await this.addBtn.click()
    })
  }

  async openEditGroupParametersDialog(): Promise<void> {
    await report.step(`Open "Edit group parameters" dialog for the "${this.componentName}" group`, async () => {
      await this.hover()
      await this.editBtn.click()
    })
  }

  async openExportDialog(): Promise<void> {
    await report.step(`Open "Export settings" dialog for the "${this.componentName}" group`, async () => {
      await this.hover()
      await this.exportBtn.click()
    })
  }

  async openDeleteGroupDialog(): Promise<void> {
    await report.step(`Open "Delete group" dialog for the "${this.componentName}" group`, async () => {
      await this.hover()
      await this.deleteBtn.click()
    })
  }
}
