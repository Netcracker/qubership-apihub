import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import {
  useAddCatalogMembers,
  useCatalogMembers,
  useChangeCatalogMemberRole,
  useDeleteCatalogMember,
} from '@portal/routes/root/catalog/useCatalogMembers'
import { useCatalogRoles } from '@portal/routes/root/catalog/useCatalogRoles'
import { libraryQueryKey } from '@portal/routes/root/LibraryPage/libraryQueryKeys'
import { portalRequestJson, portalRequestVoid } from '@portal/utils/requests'

jest.mock('@tanstack/react-query', () => ({
  ...jest.requireActual('@tanstack/react-query'),
  useQuery: ({ queryFn }: { queryFn: (context: { signal: AbortSignal }) => Promise<unknown> }) => {
    void queryFn({ signal: new AbortController().signal })
    return {}
  },
}))
jest.mock('@portal/utils/requests', () => ({
  LIBRARIES_API_BASE_PATH: '/libraries-backend/api/v1',
  portalRequestJson: jest.fn(),
  portalRequestVoid: jest.fn(),
}))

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
  expect(jest.mocked(portalRequestJson).mock.calls.map(([path]) => path)).toEqual([
    '/catalog/w%2Flib/availableRoles',
    '/catalog/w%2Flib/members',
  ])
  expect(portalRequestVoid).toHaveBeenCalledWith(
    '/catalog/w%2Flib/members/a%2Bb%2Fc%25',
    expect.objectContaining({ method: 'PATCH', body: JSON.stringify({ roleId: 'viewer', action: 'add' }) }),
    expect.anything(),
  )
})

test.each(['delete', 'change role', 'add'] as const)('refreshes access control after %s', async action => {
  const client = new QueryClient()
  const invalidateQueries = jest.spyOn(client, 'invalidateQueries')
  const catalogItemId = 'workspace.library'
  const queryKey = libraryQueryKey(catalogItemId)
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
        'change role': () => changeRole({ catalogItemId: catalogItemId, userId: 'alice', roleId: 'viewer', action: 'add' }),
        add: () => addMembers({ catalogItemId: catalogItemId, emails: ['alice@example.com'], roleIds: ['viewer'] }),
      }
      mutate = mutations[action]
      return null
    }),
  ))

  await mutate()

  expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: queryKey, exact: true })
  expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: [...queryKey, 'members'], refetchType: 'all' })
  expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: [...queryKey, 'roles'], refetchType: 'all' })
  expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: [...queryKey, 'activity'] })
})
