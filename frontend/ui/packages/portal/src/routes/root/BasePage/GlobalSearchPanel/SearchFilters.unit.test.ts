import { type ChangeEvent, createElement, type forwardRef, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { useForm, UseFormProps } from 'react-hook-form'
import { useDebounce } from 'react-use'

import { API_TYPE_REST } from '@netcracker/qubership-apihub-ui-shared/entities/api-types'
import {
  EMPTY_PACKAGE,
  GROUP_KIND,
  PACKAGE_KIND,
  WORKSPACE_KIND,
} from '@netcracker/qubership-apihub-ui-shared/entities/packages'
import { useLibrariesBackendEnabled } from '@netcracker/qubership-apihub-ui-shared/features/system-extensions/useSystemExtensions'
import { usePackages } from '@netcracker/qubership-apihub-ui-shared/hooks/packages/usePackages'
import { usePackageVersions } from '@netcracker/qubership-apihub-ui-shared/hooks/versions/usePackageVersions'

import { type ApiContract, JAVA_API_CONTRACT } from '@portal/entities/global-search'
import type { LibraryCatalogItem } from '@portal/entities/libraries'
import { useLibraryVersions } from '@portal/routes/root/LibraryPage/useLibraryVersions'
import { useLibraries } from '@portal/routes/root/useLibraries'

import { SearchFilters } from './SearchFilters'

type FilterControlProps = { disabled?: boolean; 'data-testid'?: string }

type ContractControlProps = FilterControlProps & {
  options?: ApiContract[]
  getOptionLabel?: (option: ApiContract) => string
}

jest.mock('@mui/material', () => ({
  ...jest.requireActual('@mui/material'),
  Autocomplete: ({ disabled, options, getOptionLabel, 'data-testid': testId }: ContractControlProps) =>
    createElement('input', {
      disabled: disabled,
      'data-testid': testId,
      'data-options': testId === 'ApiTypeAutocomplete' ? options?.map(getOptionLabel!).join(', ') : undefined,
    }),
  TextField: ({ disabled, 'data-testid': testId }: FilterControlProps) =>
    createElement('input', { disabled: disabled, 'data-testid': testId }),
}))
jest.mock('react-multi-date-picker', () => {
  const React = jest.requireActual<{ forwardRef: typeof forwardRef }>('react')
  return React.forwardRef<HTMLFieldSetElement, {
    disabled: boolean
    render: (value: string, openCalendar: () => void, onChange: (event: ChangeEvent) => void) => ReactNode
  }>(({ disabled, render }, ref) =>
    createElement(
      'fieldset',
      { 'data-testid': 'PublicationDateCalendar', disabled: disabled, ref: ref },
      render('', jest.fn(), jest.fn()),
    ),
  )
})
jest.mock('react-hook-form', () => {
  const actual = jest.requireActual<{ useForm: typeof useForm }>('react-hook-form')
  return {
    ...actual,
    useForm: (props: UseFormProps) =>
      actual.useForm({
        ...props,
        defaultValues: {
          ...props.defaultValues,
          ...mockFilterValues,
        },
      }),
  }
})
jest.mock('@netcracker/qubership-apihub-ui-shared/features/system-extensions/useSystemExtensions', () => ({
  useLibrariesBackendEnabled: jest.fn(),
}))
jest.mock('@netcracker/qubership-apihub-ui-shared/hooks/authorization/useSystemConfiguration', () => ({
  useSystemConfiguration: () => [],
}))
jest.mock('@netcracker/qubership-apihub-ui-shared/hooks/packages/usePackages', () => ({
  usePackages: jest.fn(() => ({ packages: [], isLoading: false })),
}))
jest.mock('@netcracker/qubership-apihub-ui-shared/hooks/versions/usePackageVersions', () => ({
  usePackageVersions: jest.fn(() => ({ versions: [], areVersionsInitiallyLoading: false })),
}))
jest.mock('@portal/routes/EventBusProvider', () => ({
  useEventBus: () => ({ applyGlobalSearchFilters: mockApplyGlobalSearchFilters }),
}))
jest.mock('@portal/routes/root/usePackage', () => ({ usePackage: () => [] }))
jest.mock('@portal/routes/root/useLibraries', () => ({
  useLibraries: jest.fn(() => ({ libraries: [], isLoading: false })),
}))
jest.mock('@portal/routes/root/LibraryPage/useLibraryVersions', () => ({
  useLibraryVersions: jest.fn(() => ({ versions: [], isLoading: false })),
}))
jest.mock('react-use', () => ({ useDebounce: jest.fn() }))

const JAVA_DISABLED_FILTERS = [
  'GroupAutocomplete',
  'VersionStatusAutocomplete',
  'DatePicker',
  'PublicationDateCalendar',
]

const workspace = { ...EMPTY_PACKAGE, key: 'workspace', name: 'Example workspace' }
const library: LibraryCatalogItem = {
  libraryId: 'workspace.library',
  name: 'Example library',
  parentPackageId: 'workspace',
  isFavorite: false,
}
let mockFilterValues: UseFormProps['defaultValues']
const mockApplyGlobalSearchFilters = jest.fn()

beforeEach(() => {
  jest.clearAllMocks()
  jest.mocked(useLibrariesBackendEnabled).mockReturnValue(true)
  mockFilterValues = {
    workspace: workspace,
    pkg: { ...EMPTY_PACKAGE, key: 'workspace.package' },
    apiContract: API_TYPE_REST,
  }
})

test.each([true, false])('shows JavaAPI in the contract choices when libraries are enabled = %s', librariesEnabled => {
  jest.mocked(useLibrariesBackendEnabled).mockReturnValue(librariesEnabled)
  const markup = renderToStaticMarkup(createElement(SearchFilters, { enabledFilters: true }))
  expect(markup.includes('JavaAPI')).toBe(librariesEnabled)
  expect(isControlDisabled(markup, 'PackageAutocomplete')).toBe(false)
  expect(isControlDisabled(markup, 'PackageVersionAutocomplete')).toBe(false)
  expect(markup).not.toContain('LibraryAutocomplete')
  expect(useLibraries).toHaveBeenCalledWith(expect.objectContaining({ enabled: false }))
  expect(useLibraryVersions).toHaveBeenCalledWith('', false)
})

test.each([
  { selection: 'no workspace', selectedWorkspace: null, selectedLibrary: null },
  { selection: 'a workspace', selectedWorkspace: workspace, selectedLibrary: null },
  { selection: 'a library', selectedWorkspace: workspace, selectedLibrary: library },
])('enables JavaAPI filters for $selection', ({ selectedWorkspace, selectedLibrary }) => {
  mockFilterValues = { workspace: selectedWorkspace, library: selectedLibrary, apiContract: JAVA_API_CONTRACT }
  const markup = renderToStaticMarkup(createElement(SearchFilters, { enabledFilters: true }))

  for (const testId of JAVA_DISABLED_FILTERS) {
    expect(isControlDisabled(markup, testId)).toBe(true)
  }
  expect(isControlDisabled(markup, 'ApiTypeAutocomplete')).toBe(false)
  expect(isControlDisabled(markup, 'WorkspaceAutocomplete')).toBe(false)
  expect(isControlDisabled(markup, 'LibraryAutocomplete')).toBe(!selectedWorkspace)
  expect(isControlDisabled(markup, 'LibraryVersionAutocomplete')).toBe(!selectedLibrary)
  expect(markup).not.toContain('PackageAutocomplete')
  expect(markup).not.toContain('PackageVersionAutocomplete')
  expect(useLibraries).toHaveBeenCalledWith({
    parentPackageId: selectedWorkspace?.key,
    includeDescendants: true,
    includeDashboards: false,
    textFilter: '',
    enabled: !!selectedWorkspace,
  })
  expect(useLibraryVersions).toHaveBeenCalledWith(selectedLibrary?.libraryId ?? '', !!selectedLibrary)
  expect(usePackages).toHaveBeenCalledWith(expect.objectContaining({ kind: WORKSPACE_KIND, enabled: true }))
  expect(usePackages).toHaveBeenCalledWith(expect.objectContaining({ kind: GROUP_KIND, enabled: false }))
  expect(usePackages).toHaveBeenCalledWith(expect.objectContaining({ kind: PACKAGE_KIND, enabled: false }))
  expect(usePackageVersions).toHaveBeenCalledWith(expect.objectContaining({ enabled: false }))
})

test('submits the JavaAPI workspace, library, and version', async () => {
  mockFilterValues = { workspace: workspace, library: library, version: '1', apiContract: JAVA_API_CONTRACT }
  renderToStaticMarkup(createElement(SearchFilters, { enabledFilters: true }))
  await jest.mocked(useDebounce).mock.lastCall?.[0]()
  expect(mockApplyGlobalSearchFilters).toHaveBeenCalledWith({
    filters: {
      workspace: 'workspace',
      workspaceName: 'Example workspace',
      packageIds: ['workspace.library'],
      versions: ['1'],
      apiContract: JAVA_API_CONTRACT,
    },
  })
})

function isControlDisabled(markup: string, testId: string): boolean {
  const control = markup.match(new RegExp(`<(?:input|button|fieldset)\\b[^>]*data-testid="${testId}"[^>]*>`))?.[0]
  expect(control).toBeDefined()
  return control?.includes(' disabled=""') ?? false
}
