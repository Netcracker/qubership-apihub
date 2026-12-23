import { type ChangeEvent, createElement, type forwardRef, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { useForm, UseFormProps } from 'react-hook-form'

import {
  EMPTY_PACKAGE,
  GROUP_KIND,
  PACKAGE_KIND,
  WORKSPACE_KIND,
} from '@netcracker/qubership-apihub-ui-shared/entities/packages'
import { useLibrariesBackendEnabled } from '@netcracker/qubership-apihub-ui-shared/features/system-extensions/useSystemExtensions'
import { usePackages } from '@netcracker/qubership-apihub-ui-shared/hooks/packages/usePackages'
import { usePackageVersions } from '@netcracker/qubership-apihub-ui-shared/hooks/versions/usePackageVersions'

import { JAVA_API_TAB, LIBRARIES_TAB, useGlobalSearchActiveTab } from './GlobalSearchTextProvider'
import { SearchFilters } from './SearchFilters'

type FilterControlProps = { disabled?: boolean; 'data-testid'?: string }

jest.mock('@mui/material', () => ({
  ...jest.requireActual('@mui/material'),
  Autocomplete: ({ disabled, 'data-testid': testId }: FilterControlProps) =>
    createElement('input', { disabled: disabled, 'data-testid': testId }),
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
          workspace: { ...EMPTY_PACKAGE, key: 'workspace' },
          pkg: { ...EMPTY_PACKAGE, key: 'workspace.package' },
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
jest.mock('@portal/routes/EventBusProvider', () => ({ useEventBus: () => ({ applyGlobalSearchFilters: jest.fn() }) }))
jest.mock('@portal/routes/root/usePackage', () => ({ usePackage: () => [] }))
jest.mock('./GlobalSearchTextProvider', () => ({
  ...jest.requireActual('./GlobalSearchTextProvider'),
  useGlobalSearchActiveTab: jest.fn(),
}))

const unsupportedFilters = [
  'ApiTypeAutocomplete',
  'GroupAutocomplete',
  'PackageAutocomplete',
  'PackageVersionAutocomplete',
  'VersionStatusAutocomplete',
  'DatePicker',
  'PublicationDateCalendar',
]

beforeEach(() => jest.clearAllMocks())

test.each(
  [
    [LIBRARIES_TAB, true],
    [JAVA_API_TAB, true],
    [LIBRARIES_TAB, false],
    [JAVA_API_TAB, false],
  ] as const,
)('uses the applicable filters on %s with libraries enabled = %s', (tab, librariesEnabled) => {
  jest.mocked(useGlobalSearchActiveTab).mockReturnValue(tab)
  jest.mocked(useLibrariesBackendEnabled).mockReturnValue(librariesEnabled)

  const markup = renderToStaticMarkup(createElement(SearchFilters, { enabledFilters: true }))

  for (const testId of unsupportedFilters) {
    expect(isControlDisabled(markup, testId)).toBe(librariesEnabled)
  }
  expect(isControlDisabled(markup, 'WorkspaceAutocomplete')).toBe(false)
  expect(isControlDisabled(markup, 'ResetButton')).toBe(false)
  expect(usePackages).toHaveBeenCalledWith(expect.objectContaining({ kind: WORKSPACE_KIND, enabled: true }))
  expect(usePackages).toHaveBeenCalledWith(expect.objectContaining({ kind: GROUP_KIND, enabled: !librariesEnabled }))
  expect(usePackages).toHaveBeenCalledWith(expect.objectContaining({ kind: PACKAGE_KIND, enabled: !librariesEnabled }))
  expect(usePackageVersions).toHaveBeenCalledWith(expect.objectContaining({ enabled: !librariesEnabled }))
})

function isControlDisabled(markup: string, testId: string): boolean {
  const control = markup.match(new RegExp(`<(?:input|button|fieldset)\\b[^>]*data-testid="${testId}"[^>]*>`))?.[0]
  expect(control).toBeDefined()
  return control?.includes(' disabled=""') ?? false
}
