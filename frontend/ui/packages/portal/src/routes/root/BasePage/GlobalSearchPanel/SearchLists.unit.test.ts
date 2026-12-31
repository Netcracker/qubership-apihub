import { type ComponentProps, createElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { NavLink } from 'react-router'

import type { JavaElementIcon } from '@netcracker/qubership-apihub-api-doc-viewer'

import { getLibraryJavaClassPath } from '@portal/routes/root/LibraryPage/LibraryVersionPage/libraryVersion'

import { GLOBAL_SEARCH_PANEL, useSidePanel } from '../PanelManager/SidePanelManager'
import { JavaClassSearchList } from './JavaClassSearchList'
import { LibrarySearchList } from './LibrarySearchList'

jest.mock('../PanelManager/SidePanelManager', () => ({
  GLOBAL_SEARCH_PANEL: 'global-search',
  useSidePanel: jest.fn(),
}))
jest.mock('@netcracker/qubership-apihub-ui-shared/hooks/common/useIntersectionObserver', () => ({
  useIntersectionObserver: jest.fn(),
}))
jest.mock('@netcracker/qubership-apihub-api-doc-viewer', () => ({
  JavaElementIcon: ({ kind }: ComponentProps<typeof JavaElementIcon>) =>
    createElement('span', { 'data-testid': 'java-element-icon', 'data-kind': kind }),
}))
jest.mock('react-router', () => ({
  ...jest.requireActual('react-router'),
  NavLink: jest.fn(({ to, children }: { to: string; children: ReactNode }) =>
    createElement('a', { href: to }, children),
  ),
}))

beforeEach(() => {
  jest.clearAllMocks()
  jest.mocked(useSidePanel).mockReturnValue({
    open: true,
    openPanel: jest.fn(),
    closePanel: jest.fn(),
    togglePanel: jest.fn(),
  })
})

test.each(['Java class', 'Library', 'Dashboard'] as const)(
  '%s results link to the matching page and close the search panel',
  result => {
    const libraryId = 'workspace.library/name'
    const version = '1.0/release'
    const classId = 'org.example.Outer$Inner'
    const isJavaClass = result === 'Java class'
    const isDashboard = result === 'Dashboard'
    const markup = renderToStaticMarkup(
      isJavaClass
        ? createElement(JavaClassSearchList, {
          value: [{
            libraryId: libraryId,
            version: version,
            classId: classId,
            qualifiedName: 'org.example.Outer.Inner',
            packageName: '',
            kind: 'interface',
            methodId: 'compare',
            signature: 'int compare(String value)',
          }],
          workspaceName: 'Example workspace',
          searchText: '',
        })
        : createElement(LibrarySearchList, {
          value: [{
            kind: isDashboard ? 'dashboard' : 'library',
            libraryId: libraryId,
            name: 'Example library',
            repository: 'sample-repository',
          }],
          searchText: '',
        }),
    )
    const expectedPath = isJavaClass
      ? getLibraryJavaClassPath(libraryId, version, classId)
      : `/portal/${isDashboard ? 'library-dashboards' : 'libraries'}/${encodeURIComponent(libraryId)}`
    expect(markup).toContain(`href="${expectedPath}"`)
    expect(markup).toContain(isJavaClass ? '>Outer.Inner</a>' : 'Example library')
    if (isJavaClass) {
      expect(markup).toContain('Example workspace / workspace.library/name / 1.0/release')
      expect(markup).toContain('data-testid="java-element-icon" data-kind="INTERFACE"')
      expect(markup).toMatch(/title="org.example"[^>]*data-testid="JavaClassPackageChip"/)
      expect(markup).toContain('int compare(String value)')
    }
    if (isDashboard) {
      expect(markup).toContain('Library Dashboard')
      expect(markup).not.toContain('sample-repository')
    }
    expect(useSidePanel).toHaveBeenCalledWith(GLOBAL_SEARCH_PANEL)
    const { closePanel } = jest.mocked(useSidePanel).mock.results.at(-1)!.value
    expect(closePanel).not.toHaveBeenCalled()
    const link = jest.mocked(NavLink).mock.calls.at(-1)?.[0]
    expect(link?.onClick).toBeDefined()
    if (link?.onClick) {
      Reflect.apply(link.onClick, undefined, [{ stopPropagation: jest.fn() }])
    }
    expect(closePanel).toHaveBeenCalledTimes(1)
  },
)

test('uses the default class icon and omits missing breadcrumb and package details', () => {
  const markup = renderToStaticMarkup(createElement(JavaClassSearchList, {
    value: [{
      libraryId: 'workspace.lib',
      version: '1',
      classId: 'Example',
      qualifiedName: 'Example',
      packageName: '',
    }],
    searchText: '',
  }))
  expect(markup).toContain('>workspace.lib / 1<')
  expect(markup).toContain('data-testid="java-element-icon" data-kind="CLASS"')
  expect(markup).not.toContain('JavaClassPackageChip')
})

test('falls back to the class icon when the search result kind is unrecognized', () => {
  jest.mocked(useSidePanel).mockReturnValue({
    open: true,
    openPanel: jest.fn(),
    closePanel: jest.fn(),
    togglePanel: jest.fn(),
  })
  const markup = renderToStaticMarkup(createElement(JavaClassSearchList, {
    value: [{
      libraryId: 'workspace.lib',
      version: '1',
      classId: 'example.FutureType',
      qualifiedName: 'example.FutureType',
      packageName: 'example',
      kind: 'unknown' as never,
    }],
    searchText: '',
  }))
  expect(markup).toContain('data-testid="java-element-icon" data-kind="CLASS"')
})
