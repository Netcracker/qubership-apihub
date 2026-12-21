import { FETCH_ERROR_EVENT } from '@netcracker/qubership-apihub-ui-shared/utils/requests'

import { requestJsonWithError } from '@portal/utils/requestJsonWithError'
import { getRevisionPatch, writeRevision } from './useDashboardRevisionMutations'
import { getDashboardVersions } from './useDashboardVersions'

jest.mock('@netcracker/qubership-apihub-ui-shared/utils/security', () => ({
  ...jest.requireActual('@netcracker/qubership-apihub-ui-shared/utils/security'),
  handleAuthentication: jest.fn(),
}))

jest.mock('@portal/utils/requestJsonWithError', () => ({
  ...jest.requireActual('@portal/utils/requestJsonWithError'),
  requestJsonWithError: jest.fn(),
}))

const request = jest.mocked(requestJsonWithError)

// Each chip is a single label even when its text contains a comma.
test('keeps punctuation within a revision label', () => {
  expect(getRevisionPatch({ status: 'draft' }, 'draft', ['a,b'])).toEqual({ labels: ['a,b'] })
})

// An explicit empty list clears labels without changing status.
test('patches only dirty metadata on the selected revision', async () => {
  const patch = getRevisionPatch({ status: 'draft', labels: ['old'] }, 'draft', [])
  expect(patch).toEqual({ labels: [] })
  request.mockResolvedValueOnce({})
  await writeRevision('d', 'a+b@2', patch)
  expect(request.mock.calls.at(-1)?.slice(0, 2)).toEqual([
    '/dashboards/d/versions/a%2Bb%402',
    expect.objectContaining({ method: 'PATCH', body: '{"labels":[]}' }),
  ])
})

// A failed write must leave the current draft and revision available for retry.
test('preserves delete and patch conflicts and rejects bare names', async () => {
  const fetchMock = jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
    new Response(JSON.stringify({ code: '3411', message: 'Referenced' }), {
      status: 409,
      headers: { 'Content-Type': 'application/json' },
    }),
  )
  const dispatch = jest.fn()
  const originalDispatch = Object.getOwnPropertyDescriptor(globalThis, 'dispatchEvent')
  Object.defineProperty(globalThis, 'dispatchEvent', { configurable: true, value: dispatch })
  try {
    await expect(writeRevision('d', 'v@1')).rejects.toMatchObject({ code: '3411', status: 409 })
    expect(fetchMock).toHaveBeenCalledWith(
      '/libraries-backend/api/v1/dashboards/d/versions/v%401',
      expect.objectContaining({ method: 'DELETE' }),
    )
    expect(dispatch.mock.calls.filter(([event]) => event.type === FETCH_ERROR_EVENT)).toEqual([])
  } finally {
    if (originalDispatch) {
      Object.defineProperty(globalThis, 'dispatchEvent', originalDispatch)
    } else {
      Reflect.deleteProperty(globalThis, 'dispatchEvent')
    }
    fetchMock.mockRestore()
  }
  request.mockRejectedValueOnce({ code: '3412' })
  await expect(writeRevision('d', 'v@1', { status: 'draft' })).rejects.toMatchObject({ code: '3412' })
  await expect(writeRevision('d', 'v')).rejects.toThrow()
})

// A full page requires another request even when all labels are null.
test('reads version pages and normalizes labels', async () => {
  request.mockResolvedValueOnce({ versions: Array(100).fill({ labels: null }) }).mockResolvedValueOnce({
    versions: [{ version: 'v@1' }],
  })
  const versions = await getDashboardVersions('d', { status: 'draft', textFilter: 'a+b' })
  expect(versions).toHaveLength(101)
  expect(versions[0].labels).toEqual([])
  expect(request.mock.calls.at(-1)?.[0]).toBe('/dashboards/d/versions?limit=100&page=1&status=draft&textFilter=a%2Bb')
})

// History uses the bare name and a different envelope.
test('loads revisions and preserves missing revision errors', async () => {
  request.mockResolvedValueOnce({ revisions: [{ version: 'a+b@2' }] }).mockRejectedValueOnce({ code: '3410' })
  expect(await getDashboardVersions('d', { name: 'a+b' })).toMatchObject([{ version: 'a+b@2' }])
  expect(request.mock.calls.at(-1)?.[0]).toBe('/dashboards/d/versions/a%2Bb/revisions?limit=100&page=0')
  await expect(getDashboardVersions('d', { name: 'a+b' })).rejects.toMatchObject({ code: '3410' })
})
