import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import { DialogForm, type DialogFormProps } from '../DialogForm'
import { AddUserPopup } from './AddUserDialog'
import type { Role } from '../../types/roles'
import { EMPTY_USER, type User } from '../../types/user'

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

test.each([
  { users: [], roles: [role], valid: false },
  { users: [user], roles: [], valid: false },
  { users: [], roles: [], valid: false },
  { users: [user], roles: [role], valid: true },
])('requires both users and roles to submit: %p', async ({ users, roles, valid }) => {
  mockSelection = { users: users, roles: roles }
  const onConfirm = jest.fn()
  const setOpen = jest.fn()
  const markup = renderToStaticMarkup(createElement(AddUserPopup, {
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
  expect(/<button[^>]*disabled=""[^>]*data-testid="AddButton"/.test(markup)).toBe(!valid)
})
