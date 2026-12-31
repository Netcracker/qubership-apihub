import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import { useLibrariesBackendEnabled } from '@netcracker/qubership-apihub-ui-shared/features/system-extensions/useSystemExtensions'

import { LibrariesBackendGuard } from './LibrariesBackendGuard'

const mockConfiguration = jest.fn()
jest.mock('@netcracker/qubership-apihub-ui-shared/hooks/authorization/useSystemConfiguration', () => ({
  useSystemConfiguration: () => [mockConfiguration()],
}))
jest.mock('@netcracker/qubership-apihub-ui-shared/features/system-extensions/useSystemExtensions', () => ({
  useLibrariesBackendEnabled: jest.fn(),
}))
jest.mock('@netcracker/qubership-apihub-ui-shared/components/LoadingIndicator', () => ({
  LoadingIndicator: () => 'Loading',
}))
jest.mock('@netcracker/qubership-apihub-ui-shared/components/ErrorPage', () => ({
  ErrorPage: ({ title, homePath }: { title: string; homePath: string }) => `${title} (${homePath})`,
}))
jest.mock('react-router', () => ({ Outlet: () => 'Library route' }))

test('shows a loading indicator until system configuration arrives', () => {
  mockConfiguration.mockReturnValueOnce(undefined)
  jest.mocked(useLibrariesBackendEnabled).mockReturnValueOnce(false)
  expect(renderToStaticMarkup(createElement(LibrariesBackendGuard))).toBe('Loading')
})

test('shows the portal home link when library support is disabled', () => {
  mockConfiguration.mockReturnValueOnce({})
  jest.mocked(useLibrariesBackendEnabled).mockReturnValueOnce(false)
  expect(renderToStaticMarkup(createElement(LibrariesBackendGuard))).toBe('Library support is not enabled (/portal)')
})

test('renders the requested library route when library support is enabled', () => {
  mockConfiguration.mockReturnValueOnce({})
  jest.mocked(useLibrariesBackendEnabled).mockReturnValueOnce(true)
  expect(renderToStaticMarkup(createElement(LibrariesBackendGuard))).toBe('Library route')
})
