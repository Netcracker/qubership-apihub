import { resolveJavaClassCompareLink } from './JavaClassPage'

jest.mock('@netcracker/qubership-apihub-api-doc-viewer', () => ({}))
jest.mock('@netcracker/qubership-apihub-ui-shared/components/ErrorPage', () => ({}))
jest.mock('@netcracker/qubership-apihub-ui-shared/components/SpecificationDialog/JsonRawSpecView', () => ({}))
jest.mock('@portal/routes/root/LibraryPage/LibraryBreadcrumbs', () => ({}))
jest.mock('@portal/routes/root/LibraryPage/useLibraryVersions', () => ({}))
jest.mock('@portal/routes/root/useLibrary', () => ({}))

const comparison = {
  libraryId: 'library',
  versionId: '2.0',
  previousLibraryId: 'other/lib',
  previousVersion: '1.0',
  nestedChanges: [{ classId: 'example.Outer$Inner', kind: 'class', status: 'removed', severity: 'breaking' }],
} as const

test.each([true, false])('links to a nested class diff when hasClassDetails is %s', hasClassDetails => {
  const link = resolveJavaClassCompareLink({
    ...comparison,
    hasClassDetails: hasClassDetails,
    targetClassName: 'example.Outer$Inner',
    referenceLinkBuilder: jest.fn(),
  })
  expect(link).toBe(
    '/portal/libraries/library/versions/2.0/classes/example.Outer%24Inner?document=diff&previousLibraryId=other%2Flib&previousVersion=1.0',
  )
})

test('uses the API Reference link for other types when the class exists', () => {
  const referenceLinkBuilder = jest.fn(() => '/reference')
  const link = resolveJavaClassCompareLink({
    ...comparison,
    hasClassDetails: true,
    targetClassName: 'example.Other',
    targetTypeKind: 'INTERFACE',
    referenceLinkBuilder: referenceLinkBuilder,
  })
  expect(link).toBe('/reference')
  expect(referenceLinkBuilder).toHaveBeenCalledWith('example.Other', 'INTERFACE')
})

test('leaves other type references as plain text when the enclosing class was removed', () => {
  const referenceLinkBuilder = jest.fn(() => '/reference')
  expect(resolveJavaClassCompareLink({
    ...comparison,
    hasClassDetails: false,
    targetClassName: 'example.Other',
    referenceLinkBuilder: referenceLinkBuilder,
  })).toBe('')
  expect(referenceLinkBuilder).not.toHaveBeenCalled()
})
