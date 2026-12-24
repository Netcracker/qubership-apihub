import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import { libraryQueryKey } from '@portal/routes/root/LibraryPage/libraryQueryKeys'
import { portalRequestJson, portalRequestVoid } from '@portal/utils/requests'
import { useAvailableLibraryRoles } from './useAvailableLibraryRoles'
import {
  useAddLibraryMembers,
  useChangeLibraryMemberRole,
  useDeleteLibraryMember,
  useLibraryMembers,
} from './useLibraryMembers'

jest.mock('@tanstack/react-query', () => ({
  ...jest.requireActual('@tanstack/react-query'),
  useQuery: ({ queryFn }: { queryFn: () => Promise<unknown> }) => {
    void queryFn()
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
  let changeRole!: ReturnType<typeof useChangeLibraryMemberRole>[0]
  renderToStaticMarkup(createElement(
    QueryClientProvider,
    { client: client },
    createElement(() => {
      useAvailableLibraryRoles('w/lib')
      useLibraryMembers('w/lib')
      const [changeLibraryMemberRole] = useChangeLibraryMemberRole()
      changeRole = changeLibraryMemberRole
      return null
    }),
  ))
  await changeRole({ libraryId: 'w/lib', userId: 'a+b/c%', roleId: 'viewer', action: 'add' })
  expect(jest.mocked(portalRequestJson).mock.calls.map(([path]) => path)).toEqual([
    '/catalog/w%2Flib/availableRoles',
    '/catalog/w%2Flib/members',
  ])
  expect(portalRequestVoid).toHaveBeenCalledWith(
    '/catalog/w%2Flib/members/a%2Bb%2Fc%25',
    expect.objectContaining({ method: 'PATCH' }),
    expect.anything(),
  )
})

test.each(['delete', 'change role', 'add'] as const)('refreshes access control after %s', async action => {
  const client = new QueryClient()
  const invalidateQueries = jest.spyOn(client, 'invalidateQueries')
  const libraryId = 'workspace.library'
  const queryKey = libraryQueryKey(libraryId)
  let mutate!: () => Promise<void>
  renderToStaticMarkup(createElement(
    QueryClientProvider,
    { client: client },
    createElement(() => {
      const [deleteMember] = useDeleteLibraryMember()
      const [changeRole] = useChangeLibraryMemberRole()
      const [addMembers] = useAddLibraryMembers()
      const mutations = {
        delete: () => deleteMember({ libraryId: libraryId, userId: 'alice' }),
        'change role': () => changeRole({ libraryId: libraryId, userId: 'alice', roleId: 'viewer', action: 'add' }),
        add: () => addMembers({ libraryId: libraryId, emails: ['alice@example.com'], roleIds: ['viewer'] }),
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
