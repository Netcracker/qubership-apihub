import { MutationObserver, QueryClient, type QueryKey, useMutation, useQuery, type UseMutationOptions, type UseQueryOptions } from '@tanstack/react-query'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import { STATUS_REFETCH_INTERVAL } from '@netcracker/qubership-apihub-ui-shared/utils/requests'
import { HttpError } from '@netcracker/qubership-apihub-ui-shared/utils/responses'

import {
  type LibraryBuildStatusDto,
  LibraryBuildStatuses,
  LibraryErrorCodes,
  type LibraryVersionImportDto,
  type LibraryVersionImportResponseDto,
} from '@portal/entities/libraries'
import { portalRequestJson } from '@portal/utils/requests'
import { useLibraryBuildStatus, usePublishLibraryVersion } from './usePublishLibraryVersion'

jest.mock('@tanstack/react-query', () => ({
  ...jest.requireActual('@tanstack/react-query'),
  useMutation: jest.fn(() => ({})),
  useQuery: jest.fn(() => ({})),
}))
jest.mock('@portal/utils/requests', () => ({
  ...jest.requireActual('@portal/utils/requests'),
  portalRequestJson: jest.fn(),
}))

beforeEach(() => jest.clearAllMocks())

function renderPublish(): ReturnType<typeof usePublishLibraryVersion> {
  let publication!: ReturnType<typeof usePublishLibraryVersion>
  renderToStaticMarkup(createElement(() => {
    publication = usePublishLibraryVersion('library')
    return null
  }))
  return publication
}

function publish(): Promise<LibraryVersionImportResponseDto> {
  renderPublish()
  const options = jest.mocked(useMutation).mock.calls.at(-1)![0] as UseMutationOptions<
    LibraryVersionImportResponseDto, Error, LibraryVersionImportDto
  >
  return options.mutationFn!({ version: '2', status: 'release', labels: [] })
}

test('resumes polling the existing build when import is already running', async () => {
  jest.mocked(portalRequestJson).mockRejectedValueOnce(
    new HttpError('Already running', LibraryErrorCodes.IMPORT_ALREADY_RUNNING, 409, { buildId: 'existing-build' }),
  )
  await expect(publish()).resolves.toEqual({ buildId: 'existing-build' })
})

test.each([
  new HttpError('Missing build ID', LibraryErrorCodes.IMPORT_ALREADY_RUNNING, 409),
  new HttpError('Unexpected status', LibraryErrorCodes.IMPORT_ALREADY_RUNNING, 500, { buildId: 'existing-build' }),
  new HttpError('Other conflict', LibraryErrorCodes.VERSION_ALREADY_EXISTS, 409, { buildId: 'existing-build' }),
])('propagates a publish failure with %s', async error => {
  jest.mocked(portalRequestJson).mockRejectedValueOnce(error)
  await expect(publish()).rejects.toBe(error)
})

test('resets the previous publish before starting a retry', () => {
  const reset = jest.fn()
  const mutate = jest.fn(() => expect(reset).toHaveBeenCalledTimes(1))
  const observer = new MutationObserver<unknown, unknown, unknown, unknown>(new QueryClient(), {})
  const { mutate: mutateAsync, ...result } = observer.getCurrentResult()
  jest.mocked(useMutation).mockReturnValueOnce({ ...result, reset: reset, mutate: mutate, mutateAsync: mutateAsync })
  renderPublish().publishVersion({ version: '2', status: 'release', labels: [] })
  expect(mutate).toHaveBeenCalledTimes(1)
})

test.each([
  [LibraryBuildStatuses.RUNNING, false, STATUS_REFETCH_INTERVAL],
  [LibraryBuildStatuses.COMPLETE, false, false],
  [LibraryBuildStatuses.ERROR, false, false],
  [LibraryBuildStatuses.RUNNING, true, false],
] as const)('polls build %s with query error %s at interval %s', (status, isError, interval) => {
  renderToStaticMarkup(createElement(() => {
    useLibraryBuildStatus('library', 'build')
    return null
  }))
  const options = jest.mocked(useQuery).mock.calls.at(-1)![0] as UseQueryOptions<LibraryBuildStatusDto, Error>
  const client = new QueryClient()
  const query = client.getQueryCache().build<LibraryBuildStatusDto, Error, LibraryBuildStatusDto, QueryKey>(
    client, { queryKey: ['build'] },
  )
  const data: LibraryBuildStatusDto = {
    buildId: 'build', libraryId: 'library', version: '2', buildType: 'import', status: status, message: '',
  }
  query.setState({ status: isError ? 'error' : 'success' })
  if (typeof options.refetchInterval !== 'function') {
    throw new Error('Expected a status-dependent polling interval')
  }
  expect(options.refetchInterval(data, query)).toBe(interval)
  client.clear()
})
