import type { DependencyList, EffectCallback } from 'react'

import { type LibraryBuildStatus, LibraryBuildStatuses } from '@portal/entities/libraries'
import { useLibraryVersionPublicationStatus } from './useLibraryVersionPublicationStatus'

jest.mock('react', () => ({
  useRef: (initial: unknown) => {
    const index = mockCursor++
    return mockSlots[index] ??= { current: initial }
  },
  useState: (initial: unknown) => {
    const index = mockCursor++
    mockSlots[index] ??= { value: initial }
    return [mockSlots[index].value, (value: unknown) => {
      mockSetState(value)
      mockSlots[index].value = value
    }]
  },
  useEffect: (effect: EffectCallback, deps?: DependencyList) => {
    const index = mockCursor++
    const previous = mockSlots[index]
    if (previous && deps && previous.deps?.length === deps.length &&
      deps.every((dep, i) => Object.is(dep, previous.deps?.[i]))) {
      return
    }
    mockEffects.push(() => {
      previous?.cleanup?.()
      mockSlots[index] = { deps: deps, cleanup: effect() }
    })
  },
}))
jest.mock('./useLibraryVersions', () => ({ useInvalidateLibraryVersions: () => mockInvalidateVersions }))
jest.mock('./LibraryVersionPage/useLibraryJavaApi', () => ({
  useInvalidateLibraryJavaApi: () => mockInvalidateJavaApi,
}))
jest.mock('./api/usePublishLibraryVersion', () => ({
  useLibraryBuildStatus: () => ({
    data: { status: mockBuildStatus, version: '1.0' }, isError: !!mockQueryError, error: mockQueryError,
  }),
}))
jest.mock('@portal/routes/root/BasePage/Notification', () => ({
  useShowSuccessNotification: () => mockSuccess,
  useShowErrorNotification: () => mockError,
}))

// The harness retains hook slots and commits effects only when their dependencies change.
const mockSlots: {
  current?: unknown
  value?: unknown
  deps?: DependencyList
  cleanup?: ReturnType<EffectCallback>
}[] = []
let mockCursor = 0
const mockEffects: (() => void)[] = []
let mockBuildStatus: LibraryBuildStatus = LibraryBuildStatuses.RUNNING
const mockSetState = jest.fn()
const mockInvalidateVersions = jest.fn<Promise<void>, []>()
const mockInvalidateJavaApi = jest.fn<Promise<void>, [string]>()
let mockQueryError: Error | null = null
const mockSuccess = jest.fn()
const mockError = jest.fn()

beforeEach(() => {
  mockSlots.length = 0
  mockEffects.length = 0
  jest.clearAllMocks()
  mockBuildStatus = LibraryBuildStatuses.RUNNING
  mockQueryError = null
  mockInvalidateVersions.mockResolvedValue(undefined)
  mockInvalidateJavaApi.mockResolvedValue(undefined)
})

afterEach(() => {
  mockSlots.forEach(slot => slot.cleanup?.())
})

// Build completion waits for cache invalidation; unchanged renders preserve the pending completion.
test('completes a RUNNING build only after it becomes COMPLETE and invalidation finishes', async () => {
  let resolveInvalidation!: () => void
  mockInvalidateVersions.mockReturnValue(new Promise<void>(resolve => { resolveInvalidation = resolve }))
  expect(renderStatus()[0]).toBe(true)
  expect(mockInvalidateVersions).not.toHaveBeenCalled()
  mockBuildStatus = LibraryBuildStatuses.COMPLETE
  expect(renderStatus()[0]).toBe(true)
  expect(mockInvalidateVersions).toHaveBeenCalledTimes(1)
  // An unchanged render preserves the pending invalidation and publication lifecycle.
  renderStatus()
  resolveInvalidation()
  await new Promise(resolve => setImmediate(resolve))

  expect(renderStatus()).toEqual([false, true, false, null, '1.0'])
  expect(mockSuccess).toHaveBeenCalledTimes(1)
  expect(mockInvalidateVersions).toHaveBeenCalledTimes(1)
})

// Unmounting during invalidation suppresses later notifications and state updates.
test('cleans up on unmount while invalidation is pending', async () => {
  let resolveInvalidation!: () => void
  mockInvalidateVersions.mockReturnValue(new Promise<void>(resolve => { resolveInvalidation = resolve }))
  renderStatus()
  mockBuildStatus = LibraryBuildStatuses.COMPLETE
  renderStatus()
  mockSlots.forEach(slot => slot.cleanup?.())
  resolveInvalidation()
  await new Promise(resolve => setImmediate(resolve))

  expect(mockSuccess).not.toHaveBeenCalled()
  expect(mockError).not.toHaveBeenCalled()
  expect(mockSetState).not.toHaveBeenCalled()
})

// A cache refresh failure reports an error while preserving the completed build state.
test('completes publication and reports the error when cache invalidation rejects', async () => {
  mockInvalidateVersions.mockRejectedValue(new Error('Cache refresh failed'))
  renderStatus()
  mockBuildStatus = LibraryBuildStatuses.COMPLETE
  renderStatus()
  await new Promise(resolve => setImmediate(resolve))

  expect(renderStatus()).toEqual([false, true, false, null, '1.0'])
  expect(mockError).toHaveBeenCalledWith({ message: 'Cache refresh failed' })
})

test.each([
  [LibraryBuildStatuses.ERROR, null, 'The library version build failed'],
  [LibraryBuildStatuses.RUNNING, new Error('Polling failed'), 'Polling failed'],
] as const)('reports a failed publication for build status %s and query error %s', (status, queryError, message) => {
  mockBuildStatus = status
  mockQueryError = queryError

  expect(renderStatus()).toEqual([false, false, true, new Error(message), undefined])
  expect(mockInvalidateVersions).not.toHaveBeenCalled()
})

function renderStatus(): ReturnType<typeof useLibraryVersionPublicationStatus> {
  mockCursor = 0
  // This harness runs hooks directly with the mocked Node hook lifecycle above.
  // eslint-disable-next-line react-hooks/rules-of-hooks
  const result = useLibraryVersionPublicationStatus('library', 'build')
  mockEffects.splice(0).forEach(effect => effect())
  return result
}
