import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import { DialogForm, type DialogFormProps } from '../DialogForm'
import { AddUserPopup } from './AddUserDialog'

jest.mock('../DialogForm', () => ({
  DialogForm: jest.fn(({ children }: DialogFormProps) => children),
}))
jest.mock('../MultipleSelectorAutocomplete', () => ({
  MultipleSelectorAutocomplete: () => null,
}))

test('rejects submission without selected users and roles and keeps the dialog open', async () => {
  const onConfirm = jest.fn()
  const setOpen = jest.fn()
  const markup = renderToStaticMarkup(createElement(AddUserPopup, {
    open: true,
    setOpen: setOpen,
    users: [],
    roles: [],
    onConfirm: onConfirm,
    setUserSearch: jest.fn(),
    isUsersLoading: false,
  }))

  await jest.mocked(DialogForm).mock.calls[0][0].onSubmit?.()

  expect(onConfirm).not.toHaveBeenCalled()
  expect(setOpen).not.toHaveBeenCalled()
  expect(markup).toMatch(/<button[^>]*disabled=""[^>]*data-testid="AddButton"/)
})
