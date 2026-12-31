import { useInfiniteQuery, type UseInfiniteQueryOptions } from '@tanstack/react-query'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import { portalRequestJson } from '@portal/utils/requests'
import { useLibraryClassPages } from './useLibraryClasses'

jest.mock('@portal/utils/requests', () => ({
  ...jest.requireActual('@portal/utils/requests'),
  portalRequestJson: jest.fn(),
}))
jest.mock('@tanstack/react-query', () => ({ useInfiniteQuery: jest.fn() }))

beforeEach(() => jest.resetAllMocks())

test('does not show classes as loading without a library ID', () => {
  jest.mocked(useInfiniteQuery).mockReturnValueOnce({
    isLoading: true,
    isInitialLoading: false,
  } as ReturnType<typeof useInfiniteQuery>)
  renderToStaticMarkup(createElement(() => {
    expect(useLibraryClassPages(undefined, '2', {}).isLoading).toBe(false)
    return null
  }))
  expect(useInfiniteQuery).toHaveBeenCalledWith(expect.objectContaining({ enabled: false }))
})

test('requests a page of classes with encoded paths, text, and repeated kind filters', async () => {
  jest.mocked(useInfiniteQuery).mockReturnValueOnce({} as ReturnType<typeof useInfiniteQuery>)
  renderToStaticMarkup(createElement(() => {
    useLibraryClassPages('a/b', '2/next', { textFilter: 'Outer$Inner & More', kinds: ['class', 'record'] })
    return null
  }))
  const options = jest.mocked(useInfiniteQuery).mock.calls[0][0] as UseInfiniteQueryOptions
  expect(options.enabled).toBe(true)
  const { signal } = new AbortController()
  await options.queryFn!({ queryKey: [], signal: signal, meta: undefined, pageParam: 2 })

  const [[path, , requestOptions, receivedSignal]] = jest.mocked(portalRequestJson).mock.calls
  const [pathname, search] = String(path).split('?')
  const query = new URLSearchParams(search)
  expect(pathname).toBe('/libraries/a%2Fb/versions/2%2Fnext/classes')
  expect(Object.fromEntries(query)).toMatchObject({ limit: '100', page: '2', textFilter: 'Outer$Inner & More' })
  expect(query.getAll('kind')).toEqual(['class', 'record'])
  expect(requestOptions).toMatchObject({ suppressGlobalError: true })
  expect(receivedSignal).toBe(signal)
})
