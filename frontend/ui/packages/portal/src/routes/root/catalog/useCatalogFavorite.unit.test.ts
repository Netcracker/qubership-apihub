import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import { useCatalogFavorite } from './useCatalogFavorite'

type FavoriteMutation = { onSuccess: (result: void, id: string) => Promise<void> }
const mockMutation = jest.fn<object, [FavoriteMutation]>(() => ({}))

jest.mock('@tanstack/react-query', () => ({
  ...jest.requireActual('@tanstack/react-query'),
  useMutation: (options: FavoriteMutation) => mockMutation(options),
}))

beforeEach(() => jest.clearAllMocks())

test('refreshes both types of catalog metadata and preserves their child queries', async () => {
  const client = new QueryClient()
  const removeQueries = jest.spyOn(client, 'removeQueries')
  const invalidateQueries = jest.spyOn(client, 'invalidateQueries')
  const keys = [['library', 'd'], ['library-dashboard', 'd']]
  for (const key of keys) {
    client.setQueryData(key, { favorite: false })
    client.setQueryData([...key, 'child'], 'child data')
  }
  renderToStaticMarkup(createElement(
    QueryClientProvider,
    { client: client },
    createElement(() => {
      useCatalogFavorite(true)
      return null
    }),
  ))
  const [[{ onSuccess }]] = mockMutation.mock.calls

  await onSuccess(undefined, 'd')

  for (const key of keys) {
    expect(removeQueries).toHaveBeenCalledWith({ queryKey: key, exact: true, type: 'inactive' })
    expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: key, exact: true })
    expect(client.getQueryData(key)).toBeUndefined()
    expect(client.getQueryData([...key, 'child'])).toBe('child data')
    expect(client.getQueryState([...key, 'child'])?.isInvalidated).toBe(false)
  }
  client.clear()
})
