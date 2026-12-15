import type { EffectCallback } from 'react'

import { LibraryBuildStatuses } from '@portal/entities/libraries'
import { useLibraryVersionPublicationStatus } from './useLibraryVersionPublicationStatus'

jest.mock('react', () => ({
  useRef: (initial: unknown) => {
    const index = mockCursor++
    return mockSlots[index] ??= { current: initial }
  },
  useState: (initial: unknown) => {
    const index = mockCursor++
    mockSlots[index] ??= { value: initial }
    return [mockSlots[index].value, (value: unknown) => { mockSlots[index].value = value }]
  },
  useEffect: (effect: EffectCallback) => { mockEffects.push(effect) },
}))
jest.mock('./useLibraryVersions', () => ({ useInvalidateLibraryVersions: () => mockInvalidateVersions }))
jest.mock('./LibraryVersionPage/useLibraryJavaApi', () => ({
  useInvalidateLibraryJavaApi: () => mockInvalidateJavaApi,
}))
jest.mock('./api/usePublishLibraryVersion', () => ({
  useLibraryBuildStatus: () => ({
    data: { status: LibraryBuildStatuses.COMPLETE, version: '1.0' }, isError: false, error: null,
  }),
}))
jest.mock('@portal/routes/root/BasePage/Notification', () => ({
  useShowSuccessNotification: () => mockSuccess,
  useShowErrorNotification: () => mockError,
}))

// The Node unit suite has no DOM renderer. Retain hook slots between renders and run effects explicitly.
const mockSlots: { current?: unknown; value?: unknown }[] = []
let mockCursor = 0
const mockEffects: EffectCallback[] = []
const mockInvalidateVersions = jest.fn<Promise<void>, []>()
const mockInvalidateJavaApi = jest.fn<Promise<void>, [string]>()
const mockSuccess = jest.fn()
const mockError = jest.fn()

beforeEach(() => {
  mockSlots.length = 0
  mockEffects.length = 0
  jest.clearAllMocks()
  mockInvalidateVersions.mockResolvedValue(undefined)
  mockInvalidateJavaApi.mockResolvedValue(undefined)
})

test('completes publication after invalidation, including effect cleanup and setup during a rerender', async () => {
  let resolveInvalidation!: () => void
  mockInvalidateVersions.mockReturnValue(new Promise<void>(resolve => { resolveInvalidation = resolve }))
  expect(renderStatus()[0]).toBe(true)
  const cleanups = mockEffects.splice(0).map(effect => effect())
  cleanups.forEach(cleanup => cleanup?.())
  renderStatus()
  mockEffects.splice(0).forEach(effect => effect())
  resolveInvalidation()
  await new Promise(resolve => setImmediate(resolve))

  expect(renderStatus()).toEqual([false, true, false, null, '1.0'])
  expect(mockSuccess).toHaveBeenCalledTimes(1)
  expect(mockInvalidateVersions).toHaveBeenCalledTimes(1)
})

test('preserves build completion when invalidation rejects without an unhandled rejection or stuck publishing', async () => {
  mockInvalidateVersions.mockRejectedValue(new Error('Cache refresh failed'))
  renderStatus()
  mockEffects.splice(0).forEach(effect => effect())
  await new Promise(resolve => setImmediate(resolve))

  expect(renderStatus()).toEqual([false, true, false, null, '1.0'])
  expect(mockError).toHaveBeenCalledWith({ message: 'Cache refresh failed' })
})

function renderStatus(): ReturnType<typeof useLibraryVersionPublicationStatus> {
  mockCursor = 0
  // This harness runs hooks directly with the mocked Node hook lifecycle above.
  // eslint-disable-next-line react-hooks/rules-of-hooks
  return useLibraryVersionPublicationStatus('library', 'build')
}
