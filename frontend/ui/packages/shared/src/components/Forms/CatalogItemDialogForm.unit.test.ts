import type { AutocompleteProps } from '@mui/material'
import { createElement, type FocusEvent, type ReactNode, useEffect, useMemo, useState } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import { EMPTY_PACKAGE, type Package } from '../../entities/packages'
import { CatalogItemDialogForm, type CatalogItemDialogFormProps } from './CatalogItemDialogForm'

type ParentAutocompleteProps = AutocompleteProps<Package, false, false, false>

jest.mock('@mui/material', () => ({
  ...jest.requireActual('@mui/material'),
  Autocomplete: (props: ParentAutocompleteProps) => {
    mockParentAutocomplete = props
    return null
  },
  Button: () => null,
  DialogActions: () => null,
  DialogContent: ({ children }: { children: ReactNode }) => children,
  DialogTitle: () => null,
}))
jest.mock('@mui/lab', () => ({ LoadingButton: () => null }))
jest.mock('react', () => ({
  ...jest.requireActual('react'),
  useEffect: jest.fn(),
  useMemo: jest.fn(),
  useState: jest.fn(),
}))
jest.mock('react-hook-form', () => ({
  useFormContext: () => ({ reset: mockReset }),
  Controller: ({ name, render }: {
    name: string
    render: (props: { field: { value: string; onChange: (value: string) => void; onBlur: () => void } }) => unknown
  }) => (name === 'parentGroup'
    ? render({
      field: {
        value: mockParentKey,
        onChange: value => {
          mockParentKey = value
        },
        onBlur: mockOnBlur,
      },
    })
    : null),
}))
jest.mock('../DialogForm', () => ({ DialogForm: ({ children }: { children: ReactNode }) => children }))
jest.mock('../../utils/validations', () => ({ ALIAS_VALIDATION_RULES: {} }))

const parent = { ...EMPTY_PACKAGE, key: 'workspace.parent', name: 'Parent' }
const other = { ...EMPTY_PACKAGE, key: 'workspace.other', name: 'Other' }
const mockReset = jest.fn(() => {
  mockParentKey = parent.key
})
const mockOnBlur = jest.fn()
const onPackageSearch = jest.fn()
let mockParentKey: string
let mockPickedParent: unknown
let mockParentAutocomplete: ParentAutocompleteProps

beforeEach(() => {
  jest.clearAllMocks()
  jest.useFakeTimers()
  mockParentKey = ''
  mockPickedParent = null
  jest.mocked(useState).mockImplementation(() => [
    mockPickedParent,
    (value: unknown) => {
      mockPickedParent = value
    },
  ])
  let memoized: unknown
  jest.mocked(useMemo).mockImplementation(factory => memoized ??= factory())
})

afterEach(() => jest.useRealTimers())

test('keeps the selected parent by reference when the server replaces the options', () => {
  renderParentAutocomplete({ packages: [parent] }).onChange?.(createEvent(), parent, 'selectOption')

  expect(renderParentAutocomplete({ packages: [] }).value).toBe(parent)
  expect(renderParentAutocomplete({ packages: [{ ...parent }, other] }).value).toBe(parent)
  const autocomplete = renderParentAutocomplete({ packages: [other] })
  expect(autocomplete.value).toBe(parent)
  expect(autocomplete.options).toEqual([other])
})

test('clears the value even when the parent prop has an empty key', () => {
  mockParentKey = parent.key
  const autocomplete = renderParentAutocomplete({ parentPackage: EMPTY_PACKAGE, packages: [parent] })
  autocomplete.onChange?.(createEvent(), null, 'clear')

  expect(renderParentAutocomplete({ parentPackage: EMPTY_PACKAGE, packages: [parent] }).value).toBeNull()
  expect(onPackageSearch).toHaveBeenCalledWith('')
})

test.each(
  [
    ['input', 'Parent'],
    ['reset', ''],
    ['clear', ''],
  ] as const,
)('sends the expected search text on %s', (reason, expected) => {
  renderParentAutocomplete().onInputChange?.(createEvent(), 'Parent', reason)
  jest.runOnlyPendingTimers()

  expect(onPackageSearch).toHaveBeenCalledWith(expected)
})

test('clears pending search on blur', () => {
  const autocomplete = renderParentAutocomplete()
  const event = createEvent()
  autocomplete.onInputChange?.(event, 'Parent', 'input')
  autocomplete.onBlur?.(event)
  jest.runOnlyPendingTimers()

  expect(mockOnBlur).toHaveBeenCalled()
  expect(onPackageSearch.mock.calls).toEqual([['']])
})

test('forgets the selected parent and cancels pending search when the dialog closes', () => {
  const autocomplete = renderParentAutocomplete({ packages: [parent] })
  const event = createEvent()
  autocomplete.onChange?.(event, parent, 'selectOption')
  onPackageSearch.mockClear()

  const whileOpen = renderParentAutocomplete({ packages: [parent] })
  whileOpen.onInputChange?.(event, 'Parent', 'input')
  renderParentAutocomplete({ open: false })
  jest.runOnlyPendingTimers()

  expect(renderParentAutocomplete({ parentPackage: { ...parent, name: 'Renamed' } }).value?.name).toBe('Renamed')
  expect(onPackageSearch).not.toHaveBeenCalled()
})

function renderParentAutocomplete(props: Partial<CatalogItemDialogFormProps> = {}): ParentAutocompleteProps {
  const effects = jest.mocked(useEffect)
  effects.mockClear()
  renderToStaticMarkup(createElement(CatalogItemDialogForm, {
    open: true,
    onSubmit: jest.fn(),
    setOpen: jest.fn(),
    title: 'Create library',
    onPackageSearch: onPackageSearch,
    ...props,
  }))
  effects.mock.calls.forEach(([effect]) => effect())
  return mockParentAutocomplete
}

function createEvent(): FocusEvent<HTMLDivElement> {
  return { target: {} } as FocusEvent<HTMLDivElement>
}
