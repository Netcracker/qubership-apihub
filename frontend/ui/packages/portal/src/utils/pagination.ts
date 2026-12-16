type FetchPage<T> = (page: number, limit: number) => Promise<readonly T[]>

const DEFAULT_MAX_PAGES = 100

export async function fetchAllPages<T>(
  fetchPage: FetchPage<T>, signal?: AbortSignal, maxPages = DEFAULT_MAX_PAGES,
): Promise<T[]> {
  const limit = 100
  const items: T[] = []
  for (let page = 0; page < maxPages; page++) {
    signal?.throwIfAborted()
    const result = await fetchPage(page, limit)
    items.push(...result)
    if (result.length < limit) {
      return items
    }
  }
  throw new Error(`Pagination exceeded the maximum of ${maxPages} pages before reaching the end of the results`)
}
