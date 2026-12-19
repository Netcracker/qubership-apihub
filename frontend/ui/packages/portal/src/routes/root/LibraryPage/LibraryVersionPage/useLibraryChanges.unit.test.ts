import { HttpError } from '@netcracker/qubership-apihub-ui-shared/utils/responses'

import type { LibraryChangedClassDto } from '@portal/entities/libraries'
import { requestJsonWithError } from '@portal/utils/requestJsonWithError'
import { getLibraryChangedClasses, getLibraryClassChanges, toChangedClassListItem } from './useLibraryChanges'

jest.mock('@portal/utils/requestJsonWithError', () => ({ requestJsonWithError: jest.fn() }))

beforeEach(() => jest.resetAllMocks())

// Summary rows preserve type, package, and member counts while leaving detail rows empty.
test.each(
  [
    ['a.Outer$Inner', 'Outer.Inner', 'a', 'annotation', 'ANNOTATION'],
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
    changes: [],
    elements: [],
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
  const [[path, , , receivedSignal]] = jest.mocked(requestJsonWithError).mock.calls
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
  const [[path]] = jest.mocked(requestJsonWithError).mock.calls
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
    jest.mocked(requestJsonWithError).mockRejectedValueOnce(new HttpError('Comparison missing', code, 404))
    await expect(request()).resolves.toBeNull()
  })

  // Only a comparison-not-found 404 is recoverable; other HTTP and network errors propagate unchanged.
  test.each([
    ['a missing library', new HttpError('Library missing', 'LIBRARY_NOT_FOUND', 404)],
    ['a server failure', new HttpError('Server failure', 'LIBRARY_COMPARISON_NOT_FOUND', 500)],
    ['a network failure', new Error('Network failure')],
  ] as const)('propagates %s', async (_case, error) => {
    jest.mocked(requestJsonWithError).mockRejectedValueOnce(error)
    await expect(request()).rejects.toBe(error)
  })
})
