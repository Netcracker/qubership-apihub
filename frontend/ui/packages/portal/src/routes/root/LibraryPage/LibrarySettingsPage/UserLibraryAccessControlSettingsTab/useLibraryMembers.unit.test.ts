import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import { useChangeCatalogMemberRole } from '@portal/routes/root/catalog/useCatalogMembers'
import { portalRequestJson, portalRequestVoid } from '@portal/utils/requests'
import { useCatalogRoles } from '../../../catalog/useCatalogRoles'
import { useCatalogMembers } from '../../../catalog/useCatalogMembers'

jest.mock('@tanstack/react-query', () => ({
  useQueryClient: () => ({}),
  useQuery: ({ queryFn }: { queryFn: (context: { signal: AbortSignal }) => Promise<unknown> }) => {
    void queryFn({ signal: new AbortController().signal })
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
    useCatalogRoles('w/lib')
    useCatalogMembers('w/lib')
    const [changeRole] = useChangeCatalogMemberRole()
    changeRole({ catalogItemId: 'w/lib', userId: 'a+b/c%', roleId: 'viewer', action: 'add' })
    return null
  }))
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
