import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { useFormContext } from 'react-hook-form'

import { DialogForm, type DialogFormProps } from '@netcracker/qubership-apihub-ui-shared/components/DialogForm'
import { EMPTY_PACKAGE } from '@netcracker/qubership-apihub-ui-shared/entities/packages'
import { HttpError } from '@netcracker/qubership-apihub-ui-shared/utils/responses'

import { LIBRARY_ERROR_MESSAGES } from '@portal/entities/libraries'
import { getLibraryDialogErrorState, LibraryDialogForm } from './LibraryDialogForm'

jest.mock('@netcracker/qubership-apihub-ui-shared/utils/files', () => ({}))
jest.mock('@netcracker/qubership-apihub-ui-shared/components/DialogForm', () => ({
  DialogForm: jest.fn(({ children }: DialogFormProps) => children),
}))
jest.mock('@portal/routes/root/useLibraryRepositories', () => ({
  useLibraryRepositories: () => ({
    repositories: [{ repository: 'releases', registryId: 'central', registryName: 'Central' }],
    isLoading: false,
    error: null,
  }),
}))

test('returns the existing library ID for duplicate Maven coordinates', () => {
  const error = new HttpError('Conflict', '3001', 409, { libraryId: 'workspace.library' })
  const message = LIBRARY_ERROR_MESSAGES.get('3001')
  expect(getLibraryDialogErrorState(error)).toEqual({
    coordinatesErrorMessage: message,
    errorMessage: message,
    libraryId: 'workspace.library',
  })
})

test('marks invalid Maven coordinates and shows the coordinates error', () => {
  const message = LIBRARY_ERROR_MESSAGES.get('3002')
  expect(getLibraryDialogErrorState(new HttpError('Invalid coordinates', '3002', 400))).toEqual({
    coordinatesErrorMessage: message,
    errorMessage: message,
  })
})

test('shows a repository configuration error only on the repository field', () => {
  expect(getLibraryDialogErrorState(new HttpError('Unknown repository', '3003', 400))).toEqual({
    repositoryErrorMessage: LIBRARY_ERROR_MESSAGES.get('3003'),
  })
})

test('shows a generic error on the form', () => {
  expect(getLibraryDialogErrorState(new Error('Request failed'))).toEqual({ errorMessage: 'Request failed' })
})

test('disables Create when required fields are empty and a repository is available', () => {
  const html = renderLibraryDialog(jest.fn())
  const button = html.match(/<button[^>]*data-testid="CreateButton"[^>]*>/)?.[0]
  expect(button).toContain('disabled=""')
})

test.each([
  ['name', '   '],
  ['alias', ''],
  ['alias', '\t'],
])('rejects a blank %s (%j)', async (field, value) => {
  const onSubmit = await submitLibrary({ [field]: value })
  expect(onSubmit).not.toHaveBeenCalled()
})

test('trims the name before creating the library', async () => {
  const onSubmit = await submitLibrary({ name: '  Library  ' })
  expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ name: 'Library' }))
})

function renderLibraryDialog(onSubmit: jest.Mock): string {
  return renderToStaticMarkup(createElement(LibraryDialogForm, {
    open: true,
    setOpen: jest.fn(),
    parentPackage: { ...EMPTY_PACKAGE, key: 'workspace', name: 'Workspace' },
    onSubmit: onSubmit,
    onCoordinatesChange: jest.fn(),
  }))
}

async function submitLibrary(fields: Record<string, string>): Promise<jest.Mock> {
  const onSubmit = jest.fn()
  let form!: ReturnType<typeof useFormContext>
  jest.mocked(DialogForm).mockImplementationOnce(({ children }) => {
    form = useFormContext()
    return createElement('form', null, children)
  })
  renderLibraryDialog(onSubmit)
  const values = {
    name: 'Library',
    alias: 'lib',
    repository: 'releases',
    'coordinates.groupId': 'group',
    'coordinates.artifactId': 'artifact',
    ...fields,
  }
  for (const [field, value] of Object.entries(values)) {
    form.setValue(field, value)
  }
  await jest.mocked(DialogForm).mock.calls.at(-1)![0].onSubmit?.()
  return onSubmit
}
