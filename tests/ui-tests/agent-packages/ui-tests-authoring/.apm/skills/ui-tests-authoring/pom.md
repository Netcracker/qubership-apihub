# Page objects in tests/ui-tests

Page objects live in `src/packages/<portal|agent|shared>/`. Specs touch the UI only through them.

The page objects of this module mix current and legacy patterns, and the legacy ones are the majority in places. Build
new code by this file, not by the class next to it; the last section lists what not to copy.

## Classes

- Only the root pages `PortalPage` and `AgentPage` (through `MainPage`) and `LoginPage` extend `BasePage` (`goto`,
  `reload`, `downloadFile`, and the page-level `tooltip`). A sub-page, such as `PortalSettingsPage`, is a plain class
  that takes the `Page` and is a `readonly` field of its parent; a spec builds `new PortalPage(page)` and chains from
  it. A component extends `BaseComponent` or the closest base component, a tab extends `Tab`, and a dialog extends
  the closest base dialog.
- The constructor takes the `Page` or the root `Locator`. Elements are `readonly` fields built from
  `this.rootLocator`, or from `this.page` for an element outside the component; a tab whose root is its button
  (`RulesetManagementTab`) builds its elements from `this.page`. Prefer `rootLocator` to `mainLocator`, the element
  that actions and assertions use: they are the same in most components, but `TextField`, `Autocomplete`, and some
  tabs narrow `mainLocator` to the input or the tab button, where children are not found.
- Every component gets a human-readable name as its second argument; the report builds its step texts from the name
  and the component type.
- Field names are camelCase, purpose first, then the short type: `Btn`, `TxtFld`, `Ac` (autocomplete), `Slt`
  (select), `Chx` (checkbox), `Itm` (list or menu item), `Lnk`, `Cell`, `Tab`, `Dialog`: `addRulesetBtn`,
  `groupNameTxtFld`, `viewChangesLnk`.
- Expose only what tests use. A method that performs several actions wraps them in one step named after the
  component, with `test` imported as `report` from `@playwright/test`.
- A temporary field or method gets a `// TODO:` comment with the reason and the condition for removing it.

```typescript
export class RulesetManagementTab extends Tab {
  readonly title = new Title(this.page.getByTestId('CardHeaderTitle'), 'API Quality Ruleset Management')
  readonly rulesetTypeSlt = new Select(this.page.getByTestId('RulesetTypeSelect'), 'Ruleset API Type')
  readonly addRulesetBtn = new Button(this.page.getByTestId('AddRulesetButton'), 'Add Ruleset')
  readonly createRulesetDialog = new CreateRulesetDialog(this.page)

  constructor(protected readonly page: Page) {
    super(page.getByTestId('RulesetManagementTabButton'), 'API Quality Ruleset Management')
  }
}
```

## Locators

1. `getByTestId()`. When the element has no `data-testid`, add one in `frontend/ui` in the same change, in PascalCase
   and named after its context (`RulesetTypeSelect`).
2. `getByRole()`, `getByLabel()`, or `getByText()` for an element you cannot change, such as one rendered by a
   third-party component.
3. A CSS `locator()` as the last resort.

Combine with `.filter()`, `.and()`, and `.or()`.

## Base components (`@shared/components/base`)

Each block shows the declaration in a page object and the call in a spec.

```typescript
// Button and its subtypes (ActionMenuButton, CollapseButton, ExpandButton, OperationButton, RadioButton, TagButton)
readonly copyBtn = new Button(this.rootLocator.getByTestId('CopyButton'), 'Copy')
await copyVersionDialog.copyBtn.click()

// TextField and SearchBar: fill(), type(), clear(), clearBtn, errorMsg
readonly groupNameTxtFld = new TextField(this.rootLocator.getByTestId('GroupNameTextField'), 'Group Name')
await dialog.groupNameTxtFld.fill(groupName)
await expect(dialog.groupNameTxtFld.errorMsg).toHaveText(MSG_NAME_REQUIRED)

// Autocomplete: set(item or items), getListItem(name), getChip(name)
readonly labelsAc = new Autocomplete(this.rootLocator.getByTestId('LabelsAutocomplete'), 'Labels')
await dialog.labelsAc.set(['label1', 'label2'])
await expect(dialog.labelsAc.getChip('label1')).toBeVisible()

// Select and DropdownMenu: getListItem(name)
readonly statusSlt = new Select(this.page.getByTestId('StatusSelect'), 'Status')
await filters.statusSlt.click()
await filters.statusSlt.getListItem(STATUS_RELEASE).click()

// Checkbox and Switch: check(), uncheck()
readonly privateChx = new Checkbox(this.page.getByTestId('PackageVisibilityCheckbox'), 'Private')
await createPackageDialog.privateChx.check()

// FilesUploader: setInputFiles(file or files) takes TestFile objects
readonly filesUploader = new FilesUploader(this.page.getByTestId('FileUpload'), 'Configure Version')
await configureVersionTab.filesUploader.setInputFiles([FILE_PETSTORE30, FILE_GRAPHQL])

// Breadcrumbs: clickWorkspaceLink(), clickGroupLink(), clickPackageLink(), clickPackageVersionLink()
readonly breadcrumbs = new Breadcrumbs(this.page.getByTestId('PackageBreadcrumbs'), 'Package settings')
await versionPage.toolbar.breadcrumbs.clickGroupLink(testGroup)

// DatePicker: dateCell(value), monthBtn, yearBtn, todayBtn
readonly datePicker = new DatePicker(this.rootLocator.getByTestId('DatePicker'), 'Date Picker')
await filters.datePicker.click()
await filters.datePicker.dateCell(today).click()

// Tab: its locator is the button that opens the tab
await portalPage.portalSettingsPage.rulesetManagementTab.click()

// Snackbar and tooltip are page-level; assert on them directly
await expect(portalPage.snackbar).toContainText(MSG_LINK_COPIED)
await row.infoIcon.hover()
await expect(portalPage.tooltip).toHaveText(TIP_CANNOT_DELETE_ACTIVE)
```

`ListItem` serves menu items too. `Avatar`, `Backdrop`, `Chip`, `Content`, `Icon`, `Indicator`, `Link`,
`Placeholder`, `Progressbar`, `TableCell`, `TableRow`, `Title`, and `Tooltip` add nothing: the type names the element
in the report.

## Custom components

A component of a feature extends the closest base component and keeps the constructor of `BaseComponent`, with its own
type as the default. `createItemGetter` calls this constructor. Its child elements take the name of the component
and a type of their own, so a step reads `Click "Group A" edit button`:

```typescript
export class OverviewGroupRow extends TableRow {
  readonly apiTypeCell = new TableCell(this.rootLocator.getByTestId('Cell-api-type'), this.componentName, 'API type cell')
  readonly editBtn = new Button(this.rootLocator.getByTestId('EditButton'), this.componentName, 'edit button')

  constructor(rootLocator: Locator, componentName?: string, componentType?: string) {
    super(rootLocator, componentName, componentType || 'group row')
  }
}
```

A custom dropdown extends `Dropdown` and implements its abstract `getListItem()`:

```typescript
export class ValidatedDocumentSelect extends Dropdown {
  constructor(protected readonly page: Page) {
    super(page.getByTestId('ValidatedDocumentSelectorButton'), 'Validated document')
  }

  getListItem(name?: string): ListItem {
    return new ListItem(this.page.getByRole('menu').getByRole('listitem').getByRole('button', { name }), name)
  }
}
```

## Dialogs (`@shared/components/custom`)

Extend the closest of `BaseDialog`, `BaseAddDialog`, `BaseCancelDialog`, `BaseCreateDialog`, `BaseDeleteDialog`,
`BaseImportDialog`, `BasePublishDialog`, `BaseRemoveDialog`, and `BaseSaveDialog`; they bring the title and the
buttons. A dialog with inputs has `fillForm(params: Partial<...>)`, which fills only the fields it is given:

```typescript
async fillForm(params: Partial<{ groupName: string; description: string; template: TestFile }>): Promise<void> {
  params.groupName && await this.groupNameTxtFld.fill(params.groupName)
  params.description && await this.descriptionTxtFld.fill(params.description)
  if (params.template) {
    await this.filesUploader.setInputFiles({ name: params.template.name, path: params.template.path })
  }
}
```

## Lists and tables

Get items of a table or a list with `createItemGetter` from `@services/utils`:

```typescript
private readonly rulesetRowConfig: ItemGetterConfig<RulesetTableRow> = {
  constructor: RulesetTableRow,
  rootLocator: this.page.getByTestId('Cell-ruleset-name'),
  navigateToParent: true,
  componentTypes: { singular: 'ruleset row', plural: 'ruleset rows' },
}

readonly getRulesetRow = createItemGetter(this.rulesetRowConfig)
```

- `getRulesetRow()` returns all rows, `getRulesetRow(2)` the second one (from 1), and `getRulesetRow(name)` the rows
  whose text is exactly `name`. `getRulesetRow(name, 2)` picks the second match. A `RegExp`,
  `getRulesetRow(name, undefined, { exact: false })`, or `defaultExact: false` in the config matches part of the text.
- When a row also holds chips, badges, or other text, an exact match on the row text fails. Point `rootLocator` at
  the element whose text names the row (`Cell-ruleset-name`) and set `navigateToParent: true`: the getter filters by
  that element and returns its parent.
- Action buttons of a row are fields of its `TableRow` class. A method that hovers the row and clicks a button wraps
  both in one step:

```typescript
async openDeleteGroupDialog(): Promise<void> {
  await report.step(`Open "Delete group" dialog for the "${this.componentName}" group`, async () => {
    await this.hover()
    await this.deleteBtn.click()
  })
}
```

## Downloads and the clipboard

A download method starts `this.page.waitForEvent('download')`, clicks, passes the download to `getDownloadedFile()`
from `@services/utils`, and returns the `DownloadedTestFile`. The spec checks it with `expectFile` from
`@services/expect-decorator`, and takes the expected content from the `testMeta` of the `TestFile`:

```typescript
const downloadedFile = await rulesetRow.downloadRuleset()
await expectFile(downloadedFile).toHaveName(FILE_SIMPLE_RULESET.name)
await expectFile(downloadedFile).toContainText(FILE_SIMPLE_RULESET.testMeta!.yamlString!)
```

The config grants `clipboard-read`. Read the clipboard in the page object: `ui-testing/no-browser-commands-in-tests`
forbids `page` calls in specs. Wait with `expect.poll` from `@playwright/test` until the text changes, not with a fixed
timeout; the decorator has no `poll`, and the step around the wait names it in the report:

```typescript
async copyPublicUrl(): Promise<string> {
  const readClipboard = (): Promise<string> => this.page.evaluate(() => navigator.clipboard.readText())
  let url = ''
  await report.step(`Copy public URL of the "${this.componentName}" ruleset`, async () => {
    const before = await readClipboard()
    await this.copyPublicUrlBtn.click()
    await expect.poll(async () => (url = await readClipboard())).not.toBe(before)
  })
  return url
}
```

## Code to copy

Under `src/packages/portal/pages/PortalPage/`, these files follow this page:

- a tab: `PortalSettingsPage/RulesetManagementTab/RulesetManagementTab.ts`;
- a dialog with `fillForm`: `PortalSettingsPage/RulesetManagementTab/CreateRulesetDialog.ts`, and one with a file
  download: `VersionPage/VersionOverviewTab/OverviewGroupsTab/CreateUpdateOperationGroupDialog.ts`;
- a custom dropdown: `VersionPage/VersionPackagePage/ApiQualityTab/ValidatedDocumentSelect.ts`;
- a list inside a tooltip: `PortalSettingsPage/RulesetManagementTab/RulesetTableRow/ActivationHistoryTooltip.ts`;
- row actions wrapped in steps: `VersionPage/VersionOverviewTab/OverviewGroupsTab/OverviewGroupRow.ts`.

The Agent page objects have no such file yet; build them by this page.

## Legacy patterns

Do not copy these into new code, and do not rewrite them in a change that does not need it:

- Getter overloads by name and by number (`getGroupRow(name?, options?)`, `getGroupRow(nth?)`), in about ten classes
  including the Services, Snapshots, and Reports tabs of the Agent: use `createItemGetter`.
- `TabButton`: use `Tab`.
- Members marked `@deprecated`, such as the `Snackbar` methods `isAppeared()` and `isSuccess()`: assert on the
  component.
- `waitForTimeout` before reading the clipboard (`RulesetTableRow`, `RulesetInfoDialog`, `AccessTokensTab`,
  `DocumentsActionMenu`), and other fixed waits: use `expect.poll` or an auto-waiting assertion.
- Field names that end with `Link`: new fields end with `Lnk`.
