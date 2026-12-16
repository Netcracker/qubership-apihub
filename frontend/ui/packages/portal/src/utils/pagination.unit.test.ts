import { fetchAllPages } from './pagination'

test('collects zero-based pages until a short page, including at the cap', async () => {
  const fetchPage = jest.fn().mockResolvedValueOnce(Array(100).fill(1)).mockResolvedValueOnce([2])
  await expect(fetchAllPages(fetchPage, undefined, 2)).resolves.toEqual([...Array(100).fill(1), 2])
  expect(fetchPage.mock.calls).toEqual([[0, 100], [1, 100]])
})

test('rejects instead of truncating when the page cap is exhausted', async () => {
  const fetchPage = jest.fn(async () => {
    if (fetchPage.mock.calls.length > 2) {
      throw new Error('Unbounded pagination')
    }
    return Array(100).fill(1)
  })
  await expect(fetchAllPages(fetchPage, undefined, 2)).rejects.toThrow('2 pages')
  expect(fetchPage).toHaveBeenCalledTimes(2)
})

test('defaults to a maximum of 100 pages', async () => {
  const fetchPage = jest.fn(async () => {
    if (fetchPage.mock.calls.length > 100) {
      throw new Error('Unbounded pagination')
    }
    return Array(100).fill(1)
  })
  await expect(fetchAllPages(fetchPage)).rejects.toThrow('100 pages')
  expect(fetchPage).toHaveBeenCalledTimes(100)
})

test('returns no items for an empty first page', async () => {
  await expect(fetchAllPages(async () => [])).resolves.toEqual([])
})

test('checks cancellation before requesting each page', async () => {
  const controller = new AbortController()
  const fetchPage = jest.fn(async () => {
    controller.abort()
    return Array(100).fill(1)
  })
  await expect(fetchAllPages(fetchPage, controller.signal)).rejects.toThrow('aborted')
  expect(fetchPage).toHaveBeenCalledTimes(1)
  fetchPage.mockClear()
  await expect(fetchAllPages(fetchPage, controller.signal)).rejects.toThrow('aborted')
  expect(fetchPage).not.toHaveBeenCalled()
})

test('propagates page request errors', async () => {
  const error = new Error('Request failed')
  await expect(fetchAllPages(async () => { throw error })).rejects.toBe(error)
})
