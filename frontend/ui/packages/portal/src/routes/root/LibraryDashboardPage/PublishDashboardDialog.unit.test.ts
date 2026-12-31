import { createElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

import type { DashboardDto, DashboardVersionDto } from '@portal/entities/libraryDashboards'

import { PublishDashboardDialog } from './PublishDashboardDialog'

jest.mock('@netcracker/qubership-apihub-ui-shared/components/DialogForm', () => ({
  DialogForm: ({ children }: { children: ReactNode }) => children,
}))
jest.mock('@netcracker/qubership-apihub-ui-shared/components/LabelsAutocomplete', () => ({
  LabelsAutocomplete: () => null,
}))
jest.mock('./api/usePublishDashboard', () => ({ usePublishDashboard: () => ({ isLoading: false }) }))

const dashboard: DashboardDto = {
  dashboardId: 'd',
  name: 'Dashboard',
  alias: 'd',
  parentPackageId: 'w',
  defaultRole: 'viewer',
  permissions: ['manage_draft_version'],
  isFavorite: false,
  createdAt: '',
  createdBy: '',
}

test.each([
  { previousVersion: 'v1@1', expected: 'v1@1' },
  { previousVersion: undefined, expected: '' },
])('initializes the previous version field to "$expected" when editing v2@1', ({ previousVersion, expected }) => {
  const source: DashboardVersionDto = {
    dashboardId: 'd',
    version: 'v2@1',
    revision: 1,
    previousVersion: previousVersion,
    status: 'draft',
    labels: [],
    createdAt: '',
    createdBy: '',
    buildId: 'build',
  }
  const html = renderToStaticMarkup(createElement(PublishDashboardDialog, {
    dashboard: dashboard,
    source: source,
    references: [],
    jdeps: '',
    onClose: jest.fn(),
    onStart: jest.fn(),
  }))

  const field = html.split('Previous version or revision</label>')[1]?.match(/<input\b[^>]*>/)?.[0]
  expect(field).toContain(`value="${expected}"`)
})
