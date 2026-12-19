import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import { portalRequestJson, portalRequestVoid } from '@portal/utils/requests'
import { useAvailableLibraryRoles } from './useAvailableLibraryRoles'
import { useChangeLibraryMemberRole, useLibraryMembers } from './useLibraryMembers'

jest.mock('@tanstack/react-query', () => ({
  useQueryClient: () => ({}),
  useQuery: ({ queryFn }: { queryFn: () => Promise<unknown> }) => {
    void queryFn()
    return {}
  },
  useMutation: ({ mutationFn }: { mutationFn: () => Promise<void> }) => ({ mutate: mutationFn }),
}))
jest.mock('@portal/routes/root/BasePage/Notification', () => ({
  useShowInfoNotification: jest.fn(),
  useShowErrorNotification: jest.fn(),
}))
jest.mock('@portal/utils/requests', () => ({
  LIBRARIES_API_BASE_PATH: '/libraries-backend/api/v1',
  portalRequestJson: jest.fn(),
  portalRequestVoid: jest.fn(),
}))

// Both IDs must stay in their own URL segments even when the user ID contains reserved characters.
test('encodes catalog and member IDs once for access control requests', () => {
  renderToStaticMarkup(createElement(() => {
    useAvailableLibraryRoles('w/lib')
    useLibraryMembers('w/lib')
    const [changeRole] = useChangeLibraryMemberRole()
    changeRole({ libraryId: 'w/lib', userId: 'a+b/c%', roleId: 'viewer', action: 'add' })
    return null
  }))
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
