import { createElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { NavLink } from 'react-router'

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
jest.mock('react-router', () => ({
  ...jest.requireActual('react-router'),
  NavLink: jest.fn(({ to, children }: { to: string; children: ReactNode }) =>
    createElement('a', { href: to }, children),
  ),
}))

// Both search tabs encode result identifiers and close the global search panel only after a link click.
test.each(['java-api', 'libraries', 'dashboard'] as const)(
  '%s links to its result and closes the search panel on click',
  tab => {
    jest.clearAllMocks()
    const closePanel = jest.fn()
    jest.mocked(useSidePanel).mockReturnValue({
      open: true,
      openPanel: jest.fn(),
      closePanel: closePanel,
      togglePanel: jest.fn(),
    })
    const libraryId = 'workspace.library/name'
    const version = '1.0/release'
    const classId = 'org.example.Outer$Inner'
    const markup = renderToStaticMarkup(
      tab === 'java-api'
        ? createElement(JavaClassSearchList, {
          value: [{
            libraryId: libraryId,
            version: version,
            classId: classId,
            qualifiedName: 'org.example.Outer.Inner',
          }],
          searchText: '',
        })
        : createElement(LibrarySearchList, {
          value: [{
            kind: tab === 'dashboard' ? 'dashboard' : 'library',
            libraryId: libraryId,
            name: 'Example library',
            repository: 'sample-repository',
          }],
          searchText: '',
        }),
    )
    const expectedPath = tab === 'java-api'
      ? getLibraryJavaClassPath(libraryId, version, classId)
      : `/portal/${tab === 'dashboard' ? 'library-dashboards' : 'libraries'}/${encodeURIComponent(libraryId)}`
    expect(markup).toContain(`href="${expectedPath}"`)
    expect(markup).toContain(tab === 'java-api' ? 'org.example.Outer.Inner' : 'Example library')
    if (tab === 'dashboard') {
      expect(markup).toContain('Library Dashboard')
      expect(markup).not.toContain('sample-repository')
    }
    expect(useSidePanel).toHaveBeenCalledWith(GLOBAL_SEARCH_PANEL)
    expect(closePanel).not.toHaveBeenCalled()
    const link = jest.mocked(NavLink).mock.calls.at(-1)?.[0]
    expect(link?.onClick).toBeDefined()
    if (link?.onClick) {
      Reflect.apply(link.onClick, undefined, [{ stopPropagation: jest.fn() }])
    }
    expect(closePanel).toHaveBeenCalledTimes(1)
  },
)
