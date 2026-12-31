import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import { LIBRARIES_API_BASE_PATH, portalRequestJson, portalRequestVoid } from '@portal/utils/requests'

import { libraryQueryKey } from './catalogQueryKeys'
import {
  useAddCatalogMembers,
  useCatalogMembers,
  useChangeCatalogMemberRole,
  useDeleteCatalogMember,
} from './useCatalogMembers'
import { useCatalogRoles } from './useCatalogRoles'

const mockQuery = jest.fn<
  { data?: unknown },
  [{ queryFn: (context: { signal: AbortSignal }) => Promise<unknown>; select: (value: unknown) => unknown }]
>(({ queryFn }) => {
  void queryFn({ signal: new AbortController().signal })
  return {}
})

jest.mock('@tanstack/react-query', () => ({
  ...jest.requireActual('@tanstack/react-query'),
  useQuery: (
    options: { queryFn: (context: { signal: AbortSignal }) => Promise<unknown>; select: (value: unknown) => unknown },
  ) => mockQuery(options),
}))
jest.mock('@portal/utils/requests', () => ({
  LIBRARIES_API_BASE_PATH: '/libraries-backend/api/v1',
  portalRequestJson: jest.fn(),
  portalRequestVoid: jest.fn(),
}))

beforeEach(() => jest.clearAllMocks())

test('orders direct member roles ahead of inherited roles', () => {
  const inherited = { roleId: 'viewer', role: 'Viewer', inheritance: { packageId: 'workspace', name: 'Workspace' } }
  const direct = { roleId: 'editor', role: 'Editor' }
  const user = { id: 'alice', gitIntegrationStatus: false, systemRole: 'user', accessTokenTTLSeconds: null }
  mockQuery.mockImplementationOnce(({ select }) => ({
    data: select({ members: [{ user: user, roles: [inherited, direct] }] }),
  }))
  renderToStaticMarkup(createElement(() => {
    const [members] = useCatalogMembers('workspace.library')
    expect(members[0].roles).toEqual([direct, inherited])
    return null
  }))
})

// Both IDs must stay in their own URL segments even when the user ID contains reserved characters.
test('encodes catalog and member IDs once for access control requests', async () => {
  const client = new QueryClient()
  let changeRole!: ReturnType<typeof useChangeCatalogMemberRole>[0]
  renderToStaticMarkup(createElement(
    QueryClientProvider,
    { client: client },
    createElement(() => {
      useCatalogRoles('w/lib')
      useCatalogMembers('w/lib')
      const [changeCatalogMemberRole] = useChangeCatalogMemberRole()
      changeRole = changeCatalogMemberRole
      return null
    }),
  ))
  await changeRole({ catalogItemId: 'w/lib', userId: 'a+b/c%', roleId: 'viewer', action: 'add' })
  expect(portalRequestJson).toHaveBeenNthCalledWith(
    1,
    '/catalog/w%2Flib/availableRoles',
    { method: 'GET' },
    { basePath: LIBRARIES_API_BASE_PATH, suppressGlobalError: true },
    expect.any(AbortSignal),
  )
  expect(portalRequestJson).toHaveBeenNthCalledWith(
    2,
    '/catalog/w%2Flib/members',
    { method: 'GET' },
    { basePath: LIBRARIES_API_BASE_PATH, suppressGlobalError: true },
    expect.any(AbortSignal),
  )
  expect(portalRequestVoid).toHaveBeenCalledWith(
    '/catalog/w%2Flib/members/a%2Bb%2Fc%25',
    expect.objectContaining({ method: 'PATCH', body: JSON.stringify({ roleId: 'viewer', action: 'add' }) }),
    expect.anything(),
  )
})

test.each(['delete', 'change role', 'add'] as const)('refreshes access control after %s', async action => {
  const client = new QueryClient({ defaultOptions: { queries: { queryFn: async () => ({}) } } })
  const invalidateQueries = jest.spyOn(client, 'invalidateQueries')
  const removeQueries = jest.spyOn(client, 'removeQueries')
  const catalogItemId = 'workspace.library'
  const queryKey = libraryQueryKey(catalogItemId)
  const dashboardKey = ['library-dashboard', catalogItemId]
  const rolesKey = [...queryKey, 'roles']
  const membersKey = [...queryKey, 'members']
  const activityKey = [...queryKey, 'activity']
  const revisionKey = [...dashboardKey, 'version', 'v@1']
  for (const key of [queryKey, dashboardKey, rolesKey, membersKey, activityKey, revisionKey]) {
    client.setQueryData(key, { stale: true })
  }
  let mutate!: () => Promise<void>
  renderToStaticMarkup(createElement(
    QueryClientProvider,
    { client: client },
    createElement(() => {
      const [deleteMember] = useDeleteCatalogMember()
      const [changeRole] = useChangeCatalogMemberRole()
      const [addMembers] = useAddCatalogMembers()
      const mutations = {
        delete: () => deleteMember({ catalogItemId: catalogItemId, userId: 'alice' }),
        'change role': () =>
          changeRole({ catalogItemId: catalogItemId, userId: 'alice', roleId: 'viewer', action: 'add' }),
        add: () => addMembers({ catalogItemId: catalogItemId, emails: ['alice@example.com'], roleIds: ['viewer'] }),
      }
      mutate = mutations[action]
      return null
    }),
  ))

  await mutate()

  expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: queryKey, exact: true })
  expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: dashboardKey, exact: true })
  expect(removeQueries).toHaveBeenCalledWith({ queryKey: queryKey, exact: true, type: 'inactive' })
  expect(removeQueries).toHaveBeenCalledWith({ queryKey: dashboardKey, exact: true, type: 'inactive' })
  for (const key of [membersKey, rolesKey, activityKey]) {
    expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: key })
  }
  for (const key of [queryKey, dashboardKey, membersKey, rolesKey, activityKey]) {
    expect(client.getQueryData(key)).toBeUndefined()
  }
  expect(client.getQueryData(revisionKey)).toEqual({ stale: true })
  client.clear()
})
