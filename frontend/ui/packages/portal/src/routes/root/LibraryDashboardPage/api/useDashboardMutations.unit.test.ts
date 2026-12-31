import {
  type MutateOptions,
  MutationObserver,
  type MutationObserverOptions,
  QueryClient,
  QueryClientProvider,
  QueryObserver,
} from '@tanstack/react-query'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import type { DashboardCreateDto } from '@portal/entities/libraryDashboards'
import { portalRequestJson, portalRequestVoid } from '@portal/utils/requests'

import { removeDeletedDashboardQueries } from './useDashboard'
import { useCreateDashboard, useDashboardMutations } from './useDashboardMutations'
import { useDashboardRevisionMutations } from './useDashboardRevisionMutations'

type MutationOptions = MutationObserverOptions<unknown, Error, unknown>
const mockMutation = jest.fn<object, [MutationOptions]>()
const mockUpdateReset = jest.fn()
const mockDeleteReset = jest.fn()

jest.mock('@tanstack/react-query', () => ({
  ...jest.requireActual('@tanstack/react-query'),
  useMutation: (options: MutationOptions) => mockMutation(options),
}))
jest.mock('@portal/utils/requests', () => ({
  LIBRARIES_API_BASE_PATH: '/libraries-backend/api/v1',
  portalRequestJson: jest.fn(),
  portalRequestVoid: jest.fn(),
}))

beforeEach(() => {
  mockMutation.mockReset()
  jest.clearAllMocks()
})

test('cancels an active dashboard fetch and purges both cache trees after deletion', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { refetchOnMount: false } } })
  const metadataKey = ['library-dashboard', 'd']
  const siblingKey = ['library-dashboard', 'other']
  const removedKeys = [
    metadataKey,
    [...metadataKey, 'version', 'v@2'],
    [...metadataKey, 'publication', 'build'],
    [...metadataKey, 'publication-pin', 'build'],
    ['library', 'd'],
    ['library', 'd', 'roles'],
  ]
  for (const key of [...removedKeys, siblingKey]) {
    client.setQueryData(key, 'old data')
  }
  const abort = jest.fn()
  const observer = new QueryObserver(client, {
    queryKey: metadataKey,
    queryFn: ({ signal }) => new Promise<string>(() => signal?.addEventListener('abort', abort)),
  })
  const unsubscribe = observer.subscribe(() => undefined)
  const refetch = observer.refetch()

  try {
    await removeDeletedDashboardQueries(client, 'd')
    await refetch

    expect(abort).toHaveBeenCalledTimes(1)
    for (const key of removedKeys) {
      expect(client.getQueryData(key)).toBeUndefined()
    }
    expect(client.getQueryData(siblingKey)).toBe('old data')
  } finally {
    unsubscribe()
    client.clear()
  }
})

test('runs the dashboard delete callback before removing the active metadata query', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { refetchOnMount: false } } })
  const mutations = observeMutations(client)
  const metadataKey = ['library-dashboard', 'd']
  const dashboardVersionKey = [...metadataKey, 'version', 'v@2']
  const rolesKey = ['library', 'd', 'roles']
  const keys = [metadataKey, dashboardVersionKey, ['library', 'd'], rolesKey]
  for (const key of keys) {
    client.setQueryData(key, 'old data')
  }
  const invalidateQueries = jest.spyOn(client, 'invalidateQueries')
  const observer = new QueryObserver(client, { queryKey: metadataKey })
  const unsubscribeQuery = observer.subscribe(() => undefined)
  const metadata = client.getQueryCache().find({ queryKey: metadataKey, exact: true })
  const events: string[] = []
  const unsubscribeCache = client.getQueryCache().subscribe(event => {
    if (event.type === 'removed' && event.query === metadata) {
      events.push('metadata removed')
      mutations.disconnect()
    }
  })
  jest.mocked(portalRequestVoid).mockResolvedValueOnce(undefined)
  const onSuccess = jest.fn(() => {
    events.push('success callback')
  })
  try {
    const { remove } = renderMutation(client, () => useDashboardMutations('d'))
    remove(onSuccess)
    await mutations.waitForCompletion()

    expect(events).toEqual(['success callback', 'metadata removed'])
    for (const key of keys) {
      expect(client.getQueryData(key)).toBeUndefined()
    }
    expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ['libraries'] })
  } finally {
    unsubscribeCache()
    unsubscribeQuery()
    mutations.disconnect()
    client.clear()
  }
})

test('clears creation errors and resets before each submission', async () => {
  const client = new QueryClient()
  const invalidateQueries = jest.spyOn(client, 'invalidateQueries')
  const observer = new MutationObserver<unknown, Error, unknown>(client, {})
  const reset = jest.spyOn(observer, 'reset')
  const mutate = jest.spyOn(observer, 'mutate')
  const logError = jest.spyOn(console, 'error').mockImplementation(() => undefined)
  const error = new Error('Creation failed')
  const body: DashboardCreateDto = { name: 'Dashboard', alias: 'd', parentPackageId: 'w' }
  mockMutation.mockImplementation(options => {
    observer.setOptions(options)
    return { ...observer.getCurrentResult(), mutate: mutate, reset: reset }
  })
  jest.mocked(portalRequestJson).mockRejectedValueOnce(error).mockResolvedValueOnce({})

  try {
    renderMutation(client, useCreateDashboard).createDashboard(body)
    const [failed] = mutate.mock.results
    await expect(failed.value).rejects.toBe(error)
    const create = renderMutation(client, useCreateDashboard)
    expect(create.error).toBe(error)
    expect(reset.mock.invocationCallOrder[0]).toBeLessThan(mutate.mock.invocationCallOrder[0])

    create.clearError()
    expect(observer.getCurrentResult().error).toBeNull()

    renderMutation(client, useCreateDashboard).createDashboard(body)
    const [, submitted] = mutate.mock.results
    expect(mutate).toHaveBeenLastCalledWith(body)
    expect(reset.mock.invocationCallOrder[2]).toBeLessThan(mutate.mock.invocationCallOrder[1])
    expect(reset).toHaveBeenCalledTimes(3)
    await submitted.value
    expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ['libraries'] })
  } finally {
    logError.mockRestore()
    client.clear()
  }
})

test('evicts inactive dashboard metadata, roles, and activity before invalidating them on update', async () => {
  const client = new QueryClient()
  const keys = [['library-dashboard', 'd'], ['library', 'd', 'roles'], ['library', 'd', 'activity']]
  const versionKey = ['library-dashboard', 'd', 'version', 'v@2']
  for (const key of [...keys, versionKey]) {
    client.setQueryData(key, 'old data')
  }
  const invalidateQueries = jest.spyOn(client, 'invalidateQueries').mockImplementation(async queryKeyOrFilters => {
    expect(client.getQueriesData(queryKeyOrFilters ?? [])).toEqual([])
  })
  mockMutation.mockReturnValue({})
  renderToStaticMarkup(createElement(
    QueryClientProvider,
    { client: client },
    createElement(() => {
      useDashboardMutations('d')
      return null
    }),
  ))
  const [[{ onSuccess }]] = mockMutation.mock.calls

  await onSuccess?.(undefined, undefined, undefined)

  expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: keys[0], exact: true })
  expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: keys[1] })
  expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: keys[2] })
  expect(client.getQueryData(versionKey)).toBe('old data')
  client.clear()
})

test('clears dashboard update and deletion errors', () => {
  const client = new QueryClient()
  const error = new Error('Deletion failed')
  mockMutation.mockReturnValueOnce({ reset: mockUpdateReset }).mockReturnValueOnce({
    reset: mockDeleteReset,
    error: error,
  })
  renderToStaticMarkup(createElement(
    QueryClientProvider,
    { client: client },
    createElement(() => {
      const mutation = useDashboardMutations('d')
      expect(mutation.error).toBe(error)
      mutation.clearError()
      return null
    }),
  ))

  expect(mockUpdateReset).toHaveBeenCalledTimes(1)
  expect(mockDeleteReset).toHaveBeenCalledTimes(1)
  client.clear()
})

test('purges inactive revisions and activity after a revision mutation', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { refetchOnMount: false } } })
  const keys = [
    ['library-dashboard', 'd', 'version', 'v@2'],
    ['library-dashboard', 'd', 'versions', { name: 'v' }],
    ['library', 'd', 'activity', ''],
  ]
  for (const key of keys) {
    client.setQueryData(key, 'old data')
  }
  mockMutation.mockReturnValue({})
  renderToStaticMarkup(createElement(
    QueryClientProvider,
    { client: client },
    createElement(() => {
      useDashboardRevisionMutations('d', 'v@2')
      return null
    }),
  ))
  const [[{ onSettled }]] = mockMutation.mock.calls

  await onSettled?.(undefined, null, undefined, undefined)

  for (const key of keys) {
    expect(client.getQueryData(key)).toBeUndefined()
  }
  client.clear()
})

test.each(['save', 'remove'] as const)(
  'runs the revision %s callback when invalidation unmounts the observer',
  async action => {
    const client = new QueryClient({ defaultOptions: { queries: { refetchOnMount: false } } })
    const mutations = observeMutations(client)
    const queryKey = ['library-dashboard', 'd', 'versions']
    const events: string[] = []
    client.setQueryData(queryKey, ['v@2'])
    const observer = new QueryObserver(client, {
      queryKey: queryKey,
      queryFn: async () => {
        events.push('versions refetched')
        mutations.disconnect()
        return []
      },
    })
    const unsubscribe = observer.subscribe(() => undefined)
    const onSuccess = jest.fn(() => {
      events.push('success callback')
    })
    try {
      const revision = renderMutation(client, () => useDashboardRevisionMutations('d', 'v@2'))
      if (action === 'save') {
        jest.mocked(portalRequestJson).mockResolvedValueOnce({})
        revision.save({ labels: ['edited'] }, onSuccess)
      } else {
        jest.mocked(portalRequestVoid).mockResolvedValueOnce(undefined)
        revision.remove(onSuccess)
      }
      await mutations.waitForCompletion()

      expect(events).toEqual(['success callback', 'versions refetched'])
    } finally {
      unsubscribe()
      mutations.disconnect()
      client.clear()
    }
  },
)

test('omits the revision delete success callback when the request fails', async () => {
  const client = new QueryClient()
  const mutations = observeMutations(client)
  const error = new Error('Revision deletion failed')
  const logError = jest.spyOn(console, 'error').mockImplementation(() => undefined)
  const onSuccess = jest.fn()
  jest.mocked(portalRequestVoid).mockRejectedValueOnce(error)
  try {
    const { remove } = renderMutation(client, () => useDashboardRevisionMutations('d', 'v@2'))
    remove(onSuccess)

    await expect(mutations.waitForCompletion()).rejects.toBe(error)
    expect(onSuccess).not.toHaveBeenCalled()
  } finally {
    logError.mockRestore()
    mutations.disconnect()
    client.clear()
  }
})

function observeMutations(client: QueryClient): {
  waitForCompletion: () => Promise<unknown>
  disconnect: () => void
} {
  const subscriptions: (() => void)[] = []
  let completion!: Promise<unknown>
  mockMutation.mockImplementation(options => {
    const observer = new MutationObserver(client, options)
    subscriptions.push(observer.subscribe(() => undefined))
    return {
      ...observer.getCurrentResult(),
      mutate: (variables: unknown, options?: MutateOptions<unknown, Error, unknown>) => {
        completion = observer.mutate(variables, options)
      },
    }
  })
  return {
    waitForCompletion: () => completion,
    disconnect: () => subscriptions.splice(0).forEach(unsubscribe => unsubscribe()),
  }
}

function renderMutation<T>(client: QueryClient, useMutationResult: () => T): T {
  let result!: T
  renderToStaticMarkup(createElement(
    QueryClientProvider,
    { client: client },
    createElement(() => {
      result = useMutationResult()
      return null
    }),
  ))
  return result
}
