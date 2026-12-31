import { useInfiniteQuery, useQuery, type UseQueryOptions } from '@tanstack/react-query'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import { HttpError } from '@netcracker/qubership-apihub-ui-shared/utils/responses'

import type { LibraryChangedClassDto } from '@portal/entities/libraries'
import { portalRequestJson } from '@portal/utils/requests'
import { getLibraryChangedClasses, getLibraryClassChanges, toChangedClassListItem, useLibraryChanges, useLibraryChangesSummary } from './useLibraryChanges'

jest.mock('@portal/utils/requests', () => ({ ...jest.requireActual('@portal/utils/requests'), portalRequestJson: jest.fn() }))

jest.mock('@tanstack/react-query', () => ({ useInfiniteQuery: jest.fn(), useQuery: jest.fn() }))

beforeEach(() => jest.resetAllMocks())

test('does not show the summary as loading without a library ID', () => {
  jest.mocked(useQuery).mockReturnValueOnce({ isLoading: true, isInitialLoading: false } as ReturnType<typeof useQuery>)
  renderToStaticMarkup(createElement(() => {
    expect(useLibraryChangesSummary(undefined, '2').isLoading).toBe(false)
    return null
  }))
  expect(useQuery).toHaveBeenCalledWith(expect.objectContaining({ enabled: false }))
})

test('does not show changes as loading without a library ID', () => {
  jest.mocked(useInfiniteQuery).mockReturnValueOnce({
    isLoading: true, isInitialLoading: false,
  } as ReturnType<typeof useInfiniteQuery>)
  renderToStaticMarkup(createElement(() => {
    expect(useLibraryChanges(undefined, '2', undefined, {}).isLoading).toBe(false)
    return null
  }))
  expect(useInfiniteQuery).toHaveBeenCalledWith(expect.objectContaining({ enabled: false }))
})

// Summary rows preserve type, package, and member counts while leaving detail rows empty.
test.each(
  [
    ['a.Outer$Inner', 'Outer.Inner', 'a', 'annotation', 'ANNOTATION'],
    ['org.example.$Gson$Types', '$Gson.Types', 'org.example', 'class', 'CLASS'],
    ['Record', 'Record', '', 'record', 'RECORD'],
  ] as const,
)('maps changed class %s without inventing detail rows', (classId, displayName, packageName, kind, typeKind) => {
  const dto: LibraryChangedClassDto = {
    classId: classId,
    kind: kind,
    status: 'removed',
    changeCounts: { breaking: 2, 'non-breaking': 1, annotation: 0 },
    memberCounts: { methods: 2, constructors: 1, fields: 3 },
  }
  expect(toChangedClassListItem(dto)).toEqual({
    className: classId,
    displayName: displayName,
    packageName: packageName,
    typeKind: typeKind,
    changeAction: 'removed',
    changeCounts: dto.changeCounts,
    memberCount: 6,
    memberKindCounts: { METHOD: 2, CONSTRUCTOR: 1, FIELD: 3 },
  })
})

// Comparison identifiers and text are URL-encoded; kind and severity filters retain repeated query parameters.
test('encodes comparison, pagination, text and repeated kind and severity filters', async () => {
  const { signal } = new AbortController()
  await getLibraryChangedClasses(
    'a/b',
    '2/next',
    { previousLibraryId: 'old/lib', previousVersion: '1+old' },
    {
      textFilter: 'Outer$Inner & More',
      kinds: ['class', 'record'],
      severities: ['breaking', 'non-breaking'],
    },
    signal,
    2,
  )
  const [[path, , , receivedSignal]] = jest.mocked(portalRequestJson).mock.calls
  const [pathname, search] = String(path).split('?')
  const query = new URLSearchParams(search)
  expect(pathname).toBe('/libraries/a%2Fb/versions/2%2Fnext/changes')
  expect(Object.fromEntries(query)).toMatchObject({
    previousLibraryId: 'old/lib',
    previousVersion: '1+old',
    limit: '100',
    page: '2',
    textFilter: 'Outer$Inner & More',
  })
  expect(query.getAll('kind')).toEqual(['class', 'record'])
  expect(query.getAll('severity')).toEqual(['breaking', 'non-breaking'])
  expect(receivedSignal).toBe(signal)
})

// Per-class requests encode path segments and omit comparison parameters so the server supplies defaults.
test('encodes a class identifier in the per-class path and leaves comparison defaults to the server', async () => {
  await getLibraryClassChanges('a/b', '2/next', 'a.Outer$Inner/Name')
  const [[path]] = jest.mocked(portalRequestJson).mock.calls
  const [pathname, search] = String(path).split('?')
  expect(pathname).toBe('/libraries/a%2Fb/versions/2%2Fnext/classes/a.Outer%24Inner%2FName/changes')
  expect(Object.fromEntries(new URLSearchParams(search))).toEqual({ limit: '100', page: '0' })
})

// Both comparison endpoints distinguish a missing comparison from other request failures.
describe.each(
  [
    ['class list', () => getLibraryChangedClasses('library', '2.0', undefined, {})],
    ['class details', () => getLibraryClassChanges('library', '2.0', 'a.Class')],
  ] as const,
)('%s errors', (_, request) => {
  // Both supported comparison-not-found codes map a 404 response to null.
  test.each(['3200', 'LIBRARY_COMPARISON_NOT_FOUND'])('returns null for comparison-not-found code %s', async code => {
    jest.mocked(portalRequestJson).mockRejectedValueOnce(new HttpError('Comparison missing', code, 404))
    await expect(request()).resolves.toBeNull()
  })

  // Only a comparison-not-found 404 is recoverable; other HTTP and network errors propagate unchanged.
  test.each([
    ['a missing library', new HttpError('Library missing', 'LIBRARY_NOT_FOUND', 404)],
    ['a server failure', new HttpError('Server failure', 'LIBRARY_COMPARISON_NOT_FOUND', 500)],
    ['a network failure', new Error('Network failure')],
  ] as const)('propagates %s', async (_case, error) => {
    jest.mocked(portalRequestJson).mockRejectedValueOnce(error)
    await expect(request()).rejects.toBe(error)
  })
})

test('shows an unavailable comparison when a loaded page is missing', () => {
  jest.mocked(useInfiniteQuery).mockReturnValueOnce({
    data: { pages: [{ classes: [] }, null], pageParams: [0, 1] },
  } as ReturnType<typeof useInfiniteQuery>)
  renderToStaticMarkup(createElement(() => {
    expect(useLibraryChanges('library', '2', undefined, {}).data).toBeNull()
    return null
  }))
})

test('returns comparison summary counts and forwards the comparison version', async () => {
  jest.mocked(useQuery).mockReturnValueOnce({} as ReturnType<typeof useQuery>)
  jest.mocked(portalRequestJson).mockResolvedValueOnce({
    changeCounts: { breaking: 2, 'non-breaking': 1, annotation: 0 },
  })
  renderToStaticMarkup(createElement(() => {
    useLibraryChangesSummary('library', '2', { previousLibraryId: 'other', previousVersion: '1' })
    return null
  }))
  const options = jest.mocked(useQuery).mock.calls.at(-1)![0] as UseQueryOptions
  const queryFn = options.queryFn!
  await expect(queryFn({ queryKey: [], signal: new AbortController().signal, meta: undefined }))
    .resolves.toEqual({ breaking: 2, 'non-breaking': 1, annotation: 0 })
  expect(portalRequestJson).toHaveBeenCalledWith(
    '/libraries/library/versions/2/changes/summary?previousLibraryId=other&previousVersion=1',
    expect.anything(),
    expect.anything(),
    expect.any(AbortSignal),
  )
})
