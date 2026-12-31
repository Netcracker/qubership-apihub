import type { UseInfiniteQueryResult, UseQueryResult } from '@tanstack/react-query'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import { HttpError } from '@netcracker/qubership-apihub-ui-shared/utils/responses'

import type {
  LibraryChangeDto,
  LibraryChangesDto,
  LibraryClassDetailsDto,
  LibraryNestedClassChangeDto,
} from '@portal/entities/libraries'
import { portalRequestJson } from '@portal/utils/requests'
import { getLibraryClassDetails, useLibraryJavaClass } from './useLibraryJavaClass'

jest.mock('@portal/utils/requests', () => ({
  ...jest.requireActual('@portal/utils/requests'),
  portalRequestJson: jest.fn(),
}))
jest.mock('@tanstack/react-query', () => ({
  useQuery: () => mockDetails,
  useInfiniteQuery: () => mockChanges,
}))
jest.mock('@portal/routes/root/PortalPage/VersionPage/useAutoFetchInfinitePages', () => ({
  useAutoFetchInfinitePages: jest.fn(),
}))

const details: LibraryClassDetailsDto = {
  classId: 'example.Reader',
  qualifiedName: 'example.Reader',
  kind: 'class',
  modifiers: ['public'],
  deprecated: false,
  methodCount: 0,
  constructorCount: 0,
  fieldCount: 0,
  interfaces: [],
  methods: [],
  constructors: [],
  fields: [],
  nestedClasses: [],
}
const change: LibraryChangeDto = {
  changeId: 'class',
  classId: details.classId,
  changeType: 'changed',
  severity: 'breaking',
  details: { elementType: 'CLASS', status: 'MODIFIED', changeTypes: ['CLASS_NOW_ABSTRACT'] },
}
const page: LibraryChangesDto = {
  comparison: {
    comparisonId: 'comparison',
    libraryId: 'library',
    version: '2',
    previousLibraryId: 'library',
    previousVersion: '1',
    changeCounts: { breaking: 1, 'non-breaking': 0, annotation: 0 },
    changeTypeCounts: { added: 0, removed: 0, changed: 1, deprecated: 0 },
  },
  changes: [change],
  nestedChanges: [{ classId: 'example.Reader$Nested', kind: 'class', status: 'removed', severity: 'breaking' }],
}
let mockDetails: Pick<UseQueryResult<LibraryClassDetailsDto | null, Error>, 'data' | 'isInitialLoading' | 'error'>
let mockChanges:
  & Pick<
    UseInfiniteQueryResult<LibraryChangesDto | null, Error>,
    'data' | 'isInitialLoading' | 'isFetchingNextPage' | 'hasNextPage' | 'error'
  >
  & { fetchNextPage: () => void }

beforeEach(() => {
  mockDetails = { data: details, isInitialLoading: false, error: null }
  mockChanges = {
    data: { pages: [page], pageParams: [0] },
    isInitialLoading: false,
    isFetchingNextPage: false,
    hasNextPage: false,
    error: null,
    fetchNextPage: jest.fn(),
  }
})

describe('class detail requests', () => {
  test('encodes the library, version, and class path segments', async () => {
    const { signal } = new AbortController()
    jest.mocked(portalRequestJson).mockResolvedValueOnce(details)
    await expect(getLibraryClassDetails('a/b', '2/next', 'a.Outer$Inner/Name', signal)).resolves.toBe(details)
    expect(portalRequestJson).toHaveBeenCalledWith(
      '/libraries/a%2Fb/versions/2%2Fnext/classes/a.Outer%24Inner%2FName',
      { method: 'GET' },
      expect.objectContaining({ suppressGlobalError: true }),
      signal,
    )
  })

  test('returns null for a missing class', async () => {
    jest.mocked(portalRequestJson).mockRejectedValueOnce(new HttpError('Class missing', 'CLASS_NOT_FOUND', 404))
    await expect(getLibraryClassDetails('library', '2', 'example.Missing')).resolves.toBeNull()
  })

  test.each([
    ['a server failure', new HttpError('Server failure', 'SERVER_ERROR', 500)],
    ['a network failure', new Error('Network failure')],
  ] as const)('propagates %s', async (_case, error) => {
    jest.mocked(portalRequestJson).mockRejectedValueOnce(error)
    await expect(getLibraryClassDetails('library', '2', details.classId)).rejects.toBe(error)
  })
})

// Report mode uses current class details even when comparison data is unavailable or failed.
test('builds a report from details independently of comparison loading or errors', () => {
  mockChanges = { ...mockChanges, data: undefined, isInitialLoading: true, error: new Error('Comparison failed') }

  const result = renderClass('report')

  expect(result).toMatchObject({ isLoading: false, error: null, data: { hasClass: true, raw: { class: details } } })
  expect(result.data?.raw).not.toHaveProperty('changes')
  expect(result.data?.document).toEqual({
    artifacts: [{
      changes: [
        expect.objectContaining({ className: details.classId, elementType: 'CLASS', status: 'UNCHANGED' }),
      ],
    }],
  })
})

// Diff mode combines current details, member changes, and nested type changes in the raw data and document.
test('builds a diff from details, changes, and nested changes', () => {
  const result = renderClass('diff')

  expect(result).toMatchObject({ isLoading: false, error: null })
  expect(result.data?.raw).toEqual({ class: details, changes: [change], nestedChanges: page.nestedChanges })
  expect(result.data?.document).toEqual({
    artifacts: [{
      changes: [
        expect.objectContaining({ className: details.classId, status: 'MODIFIED' }),
        expect.objectContaining({ className: 'example.Reader$Nested', status: 'REMOVED' }),
      ],
    }],
  })
})

// A removed class remains available in diff mode even when current class details are absent.
test('keeps a removed class diff when current class details are null', () => {
  mockDetails.data = null
  const removed: LibraryChangeDto = {
    ...change,
    changeType: 'removed',
    details: { elementType: 'CLASS', status: 'REMOVED' },
  }
  mockChanges.data = { pages: [{ ...page, changes: [removed], nestedChanges: [] }], pageParams: [0] }

  const result = renderClass('diff')

  expect(result.data?.hasClass).toBe(true)
  expect(result.data?.raw).toEqual({ class: null, changes: [removed], nestedChanges: [] })
  expect(result.data?.document).toEqual({
    artifacts: [{
      changes: [
        expect.objectContaining({ className: details.classId, status: 'REMOVED' }),
      ],
    }],
  })
})

test('returns an empty diff when the comparison exists but the class is missing', () => {
  mockDetails.data = null
  mockChanges.data = { pages: [{ ...page, changes: [], nestedChanges: [] }], pageParams: [0] }

  expect(renderClass('diff', 'example.Missing').data).toEqual({
    document: { artifacts: [{ changes: [] }] },
    hasClass: false,
    raw: { class: null, changes: [], nestedChanges: [] },
  })
})

test('returns null for a missing comparison even when class details exist', () => {
  mockChanges.data = { pages: [null], pageParams: [0] }

  expect(renderClass('diff')).toEqual({ data: null, isLoading: false, error: null })
})

// Diff data stays unavailable until pagination finishes, then includes changes from every loaded page.
test.each([
  ['another page is available', { hasNextPage: true, isFetchingNextPage: false }],
  ['the last page is loading', { hasNextPage: false, isFetchingNextPage: true }],
] as const)('withholds partial diff data while %s', (_case, pending) => {
  Object.assign(mockChanges, pending)
  expect(renderClass('diff')).toEqual({ data: undefined, isLoading: true, error: null })

  const lastChange: LibraryChangeDto = {
    ...change,
    changeId: 'method',
    details: { elementType: 'METHOD', member: 'void read()', status: 'REMOVED' },
  }
  const lastNestedChange: LibraryNestedClassChangeDto = {
    classId: 'example.Reader$Sibling',
    kind: 'interface',
    status: 'added',
    severity: 'non-breaking',
  }
  const firstNestedChanges = page.nestedChanges ?? []
  mockChanges = {
    ...mockChanges,
    hasNextPage: false,
    isFetchingNextPage: false,
    data: {
      pages: [page, {
        ...page,
        changes: [lastChange],
        nestedChanges: [...firstNestedChanges.map(nestedChange => ({ ...nestedChange })), lastNestedChange],
      }],
      pageParams: [0, 1],
    },
  }
  const result = renderClass('diff')

  expect(result.isLoading).toBe(false)
  expect(result.data?.raw).toEqual({
    class: details,
    changes: [change, lastChange],
    nestedChanges: [...firstNestedChanges, lastNestedChange],
  })
  expect(result.data?.document).toMatchObject({
    artifacts: [{
      changes: expect.arrayContaining([
        expect.objectContaining({ className: lastNestedChange.classId, elementType: 'INTERFACE', status: 'NEW' }),
      ]),
    }],
  })
})

function renderClass(kind: 'report' | 'diff', className = details.classId): ReturnType<typeof useLibraryJavaClass> {
  let result!: ReturnType<typeof useLibraryJavaClass>
  const HookProbe = (): null => {
    result = useLibraryJavaClass('library', '2', className, kind, {
      previousLibraryId: 'library',
      previousVersion: '1',
    })
    return null
  }
  renderToStaticMarkup(createElement(HookProbe))
  return result
}
