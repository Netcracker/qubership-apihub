import { FETCH_ERROR_EVENT } from '@netcracker/qubership-apihub-ui-shared/utils/requests'

import { portalRequestJson } from '@portal/utils/requests'

import { CatalogErrorCodes } from '../../catalog/catalogErrorCodes'
import { getRevisionPatch } from '../dashboardRevision'
import { writeRevision } from './useDashboardRevisionMutations'

jest.mock('@netcracker/qubership-apihub-ui-shared/utils/security', () => ({
  ...jest.requireActual('@netcracker/qubership-apihub-ui-shared/utils/security'),
  handleAuthentication: jest.fn(),
}))

jest.mock('@portal/utils/requests', () => ({
  ...jest.requireActual('@portal/utils/requests'),
  portalRequestJson: jest.fn(),
}))

const request = jest.mocked(portalRequestJson)

beforeEach(() => jest.clearAllMocks())

test('keeps punctuation within a revision label', () => {
  expect(getRevisionPatch({ status: 'draft' }, 'draft', ['a,b'])).toEqual({ labels: ['a,b'] })
})

test('clears labels without changing status', () => {
  expect(getRevisionPatch({ status: 'draft', labels: ['old'] }, 'draft', [])).toEqual({ labels: [] })
})

test('writes only the supplied metadata to the exact revision', async () => {
  request.mockResolvedValueOnce({})
  await writeRevision('d', 'a+b@2', { labels: [] })
  expect(request.mock.calls.at(-1)?.slice(0, 2)).toEqual([
    '/dashboards/d/versions/a%2Bb%402',
    expect.objectContaining({ method: 'PATCH', body: '{"labels":[]}' }),
  ])
})

test('keeps a revision delete conflict inline', async () => {
  const code = CatalogErrorCodes.ITEM_REFERENCED
  const fetchMock = jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
    Response.json({ code: code, message: 'Referenced' }, { status: 409 }),
  )
  const dispatch = jest.fn()
  const originalDispatch = Object.getOwnPropertyDescriptor(globalThis, 'dispatchEvent')
  Object.defineProperty(globalThis, 'dispatchEvent', { configurable: true, value: dispatch })
  try {
    await expect(writeRevision('d', 'v@1')).rejects.toMatchObject({ code: code, status: 409 })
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
})

test('propagates revision patch conflicts', async () => {
  const code = CatalogErrorCodes.PUBLICATION_CONFLICT
  request.mockRejectedValueOnce({ code: code })
  await expect(writeRevision('d', 'v@1', { status: 'draft' })).rejects.toMatchObject({ code: code })
})

test('requires an exact revision for writes', async () => {
  await expect(writeRevision('d', 'v')).rejects.toThrow('Select an exact revision.')
})
