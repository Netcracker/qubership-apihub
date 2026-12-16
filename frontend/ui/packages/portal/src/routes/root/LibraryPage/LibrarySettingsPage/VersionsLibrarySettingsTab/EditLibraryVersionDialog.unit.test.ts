import { LoadingButton } from '@mui/lab'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import { DialogForm } from '@netcracker/qubership-apihub-ui-shared/components/DialogForm'
import type { LibraryVersion, MavenLibraryDto } from '@portal/entities/libraries'
import { useLibraryVersions, useUpdateLibraryVersion } from '@portal/routes/root/LibraryPage/useLibraryVersions'
import { EditLibraryVersionDialog } from './EditLibraryVersionDialog'

jest.mock('@mui/lab', () => ({ LoadingButton: jest.fn(() => null) }))
jest.mock('react-hook-form', () => ({
  Controller: () => null,
  useWatch: () => 'release',
  useForm: () => ({
    control: {},
    formState: { isDirty: true },
    handleSubmit: (submit: (value: { status: string }) => void) => () => submit({ status: 'release' }),
  }),
}))
jest.mock('@netcracker/qubership-apihub-ui-shared/components/DialogForm', () => ({
  DialogForm: jest.fn(({ children }) => children),
}))
jest.mock(
  '@netcracker/qubership-apihub-ui-shared/components/LabelsAutocomplete',
  () => ({ LabelsAutocomplete: () => null }),
)
jest.mock('@portal/routes/root/BasePage/Notification', () => ({ useShowSuccessNotification: () => jest.fn() }))
jest.mock(
  '@portal/routes/root/LibraryPage/libraryPermissions',
  () => ({ getManageableVersionStatuses: () => ['release'] }),
)
jest.mock('@portal/routes/root/LibraryPage/useLibraryVersions', () => ({
  useLibraryVersions: jest.fn(),
  useUpdateLibraryVersion: jest.fn(),
}))

const VERSION: LibraryVersion = {
  createdBy: { type: 'user', id: 'alice' },
  libraryId: 'library',
  version: '2.0',
  previousVersion: '1.0',
  status: 'release',
  labels: [],
}

test.each(
  [
    [true, null, '1.0', 'release', true],
    [false, new Error('Versions unavailable'), '1.0', 'release', true],
    [false, null, '1.0', 'release', false],
    [false, null, '1.0', 'draft', true],
    [true, null, undefined, 'release', false],
    [false, new Error('Versions unavailable'), undefined, 'release', false],
  ] as const,
)(
  'guards Release Save with loading=%s error=%p previous=%s previousStatus=%s',
  async (isLoading, error, previousVersion, previousStatus, blocked) => {
    const updateVersion = jest.fn()
    jest.mocked(useLibraryVersions).mockReturnValue({
      versions: [{ ...VERSION, version: '1.0', status: previousStatus }],
      isLoading: isLoading,
      error: error,
    })
    jest.mocked(useUpdateLibraryVersion).mockReturnValue({
      updateVersion: updateVersion,
      isLoading: false,
      isSuccess: false,
      error: null,
    })
    const html = renderToStaticMarkup(createElement(EditLibraryVersionDialog, {
      version: { ...VERSION, previousVersion: previousVersion },
      library: { coordinatesKey: 'example:library' } as MavenLibraryDto,
      onClose: jest.fn(),
    }))
    expect(jest.mocked(LoadingButton).mock.calls.at(-1)![0].disabled).toBe(blocked)
    await jest.mocked(DialogForm).mock.calls.at(-1)![0].onSubmit?.()
    expect(updateVersion).toHaveBeenCalledTimes(blocked ? 0 : 1)
    if (error) {
      expect(html).toContain('Versions unavailable')
    }
  },
)
