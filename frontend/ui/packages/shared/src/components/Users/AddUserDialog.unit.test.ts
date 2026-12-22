import { Button } from '@mui/material'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import { DialogForm, type DialogFormProps } from '../DialogForm'
import { AddUserPopup } from './AddUserDialog'
import type { Role } from '../../types/roles'
import { EMPTY_USER, type User } from '../../types/user'

jest.mock('@mui/material', () => ({
  ...jest.requireActual('@mui/material'),
  Button: jest.fn(() => null),
}))

jest.mock('react-hook-form', () => ({
  Controller: () => null,
  useForm: () => ({
    control: {},
    watch: () => [mockSelection.users, mockSelection.roles],
    handleSubmit: (submit: (selection: typeof mockSelection) => void) => () => submit(mockSelection),
  }),
}))

jest.mock('../DialogForm', () => ({
  DialogForm: jest.fn(({ children }: DialogFormProps) => children),
}))
jest.mock('../MultipleSelectorAutocomplete', () => ({
  MultipleSelectorAutocomplete: () => null,
}))

const user: User = { ...EMPTY_USER, key: 'user', name: 'Reader' }
const role: Role = { key: 'viewer', role: 'Viewer', permissions: [] }
let mockSelection: { users: User[]; roles: Role[] }

beforeEach(() => jest.clearAllMocks())

// Submission requires at least one user and one role; only a valid selection confirms and closes the dialog.
test.each([
  { name: 'blocks submission without users', users: [], roles: [role], valid: false },
  { name: 'blocks submission without roles', users: [user], roles: [], valid: false },
  { name: 'blocks submission without users or roles', users: [], roles: [], valid: false },
  { name: 'submits selected users and roles and closes the dialog', users: [user], roles: [role], valid: true },
])('$name', async ({ users, roles, valid }) => {
  mockSelection = { users: users, roles: roles }
  const onConfirm = jest.fn()
  const setOpen = jest.fn()
  renderToStaticMarkup(createElement(AddUserPopup, {
    open: true,
    setOpen: setOpen,
    users: [user],
    roles: [role],
    onConfirm: onConfirm,
    setUserSearch: jest.fn(),
    isUsersLoading: false,
  }))

  await jest.mocked(DialogForm).mock.calls.at(-1)![0].onSubmit?.()

  if (valid) {
    expect(onConfirm).toHaveBeenCalledTimes(1)
    expect(onConfirm).toHaveBeenCalledWith([user], [role])
    expect(setOpen).toHaveBeenCalledWith(false)
  } else {
    expect(onConfirm).not.toHaveBeenCalled()
    expect(setOpen).not.toHaveBeenCalled()
  }
  const addButton = jest.mocked(Button).mock.calls.map(([props]) => props).find(props =>
    Reflect.get(props, 'data-testid') === 'AddButton')
  expect(addButton).toMatchObject({ disabled: !valid })
})
