import { type FC, memo, type ReactNode } from 'react'
import { type RouteObject, createBrowserRouter, createRoutesFromElements, Navigate, Route, useParams } from 'react-router'

import { ErrorPage, NOT_FOUND_TITLE } from '@netcracker/qubership-apihub-ui-shared/components/ErrorPage'
import { SPECIAL_VERSION_KEY } from '@netcracker/qubership-apihub-ui-shared/entities/versions'
import { LoginPage } from '@netcracker/qubership-apihub-ui-shared/pages/login'

import { BasePage } from '@portal/routes/root/BasePage/BasePage'
import { MainPage } from '@portal/routes/root/MainPage/MainPage'
import { FavoritePage } from '@portal/routes/root/MainPage/MainPageSubpages/FavoritePage'
import { SharedPage } from '@portal/routes/root/MainPage/MainPageSubpages/SharedPage'
import { PrivatePage } from '@portal/routes/root/MainPage/MainPageSubpages/PrivatePage/PrivatePage'
import { WorkspacesPage } from '@portal/routes/root/MainPage/MainPageSubpages/WorkspacesPage'
import { WorkspacePage } from '@portal/routes/root/MainPage/MainPageSubpages/WorkspacePage'
import { GroupPage } from '@portal/routes/root/MainPage/MainPageSubpages/GroupPage'
import { PackagePage } from '@portal/routes/root/PortalPage/PackagePage/PackagePage'
import { PackageSettingsPage } from '@portal/routes/root/PortalPage/PackageSettingsPage/PackageSettingsPage'
import { VersionPage } from '@portal/routes/root/PortalPage/VersionPage/VersionPage'
import { ContractDetailPage } from '@portal/routes/root/PortalPage/VersionPage/ContractDetailPage'
import { DocumentPreviewPage } from '@portal/routes/root/PortalPage/VersionPage/DocumentPreviewPage/DocumentPreviewPage'
import { ChangesSummaryProvider } from '@portal/routes/root/PortalPage/VersionPage/ChangesSummaryProvider'
import { VersionComparePage } from '@portal/routes/root/PortalPage/VersionPage/VersionComparePage/VersionComparePage'
import {
  OperationsComparisonPage,
} from '@portal/routes/root/PortalPage/VersionPage/OperationsComparisonPage/OperationsComparisonPage'
import { GroupComparePage } from '@portal/routes/root/PortalPage/VersionPage/GroupComparePage/GroupComparePage'
import {
  DifferentOperationGroupsComparisonPage,
} from '@portal/routes/root/PortalPage/VersionPage/OperationsComparisonPage/DifferentOperationGroupsComparisonPage'

import {
  API_CHANGES_PAGE,
  COMPARE_PAGE,
  CONFIGURATION_PAGE,
  DEPRECATED_PAGE,
  DOCUMENTS_PAGE,
  FAVORITE_PAGE,
  GROUPS_PAGE,
  CONTRACTS_PAGE,
  LIBRARY_DASHBOARD_CONFIGURE_PATTERN,
  LIBRARY_DASHBOARD_ACTIVITY_PATTERN,
  LIBRARY_DASHBOARD_REVISIONS_PATTERN,
  LIBRARY_DASHBOARD_CLASS_PATTERN,
  LIBRARY_DASHBOARD_CLASS_CHANGES_PATTERN,
  LIBRARY_DASHBOARD_SETTINGS_PATTERN,
  LIBRARY_DASHBOARD_PATH_PATTERN,
  LIBRARY_DASHBOARD_VERSION_PATTERN,
  LIBRARY_PAGE_PATH_PATTERN,
  LIBRARY_SETTINGS_PAGE_PATH_PATTERN,
  LIBRARY_VERSION_PAGE_PATH_PATTERN,
  LIBRARY_JAVA_CLASS_PAGE_PATH_PATTERN,
  PACKAGE_SETTINGS_PAGE,
  PREVIEW_PAGE,
  PRIVATE_PAGE,
  SHARED_PAGE,
  VERSION_ID,
  WORKSPACES_PAGE,
} from '../routes'
import { getOverviewPath, NavigationProvider } from './NavigationProvider'
import { SettingsPage } from './root/SettingsPage/SettingsPage'
import { ConfigurePage } from './root/PortalPage/ConfigurePage'
import { ProfilePage } from './root/ProfilePage/ProfilePage'
import { DashboardActivity, LibraryDashboardPage } from './root/LibraryDashboardPage/LibraryDashboardPage'
import { DashboardMembers, DashboardSettings } from './root/LibraryDashboardPage/DashboardSettings'
import { DashboardGeneralSettings } from './root/LibraryDashboardPage/DashboardGeneralSettings'
import { ConfigureDashboardPage } from './root/LibraryDashboardPage/ConfigureDashboardPage'
import { DashboardReferences } from './root/LibraryDashboardPage/DashboardReferences'
import { DashboardJdeps } from './root/LibraryDashboardPage/DashboardJdeps'
import { DashboardRevisionSettings } from './root/LibraryDashboardPage/DashboardRevisionSettings'
import { DashboardClasses } from './root/LibraryDashboardPage/DashboardClasses'
import { DashboardChanges } from './root/LibraryDashboardPage/DashboardChanges'
import { DashboardOverview } from './root/LibraryDashboardPage/DashboardOverview'
import { LibrariesBackendGuard } from './root/LibraryPage/LibrariesBackendGuard'
import { LibraryPage } from './root/LibraryPage/LibraryPage'
import { LibrarySettingsPage } from './root/LibraryPage/LibrarySettingsPage/LibrarySettingsPage'
import { LibraryVersionPage } from './root/LibraryPage/LibraryVersionPage/LibraryVersionPage'
import { JavaClassPage } from './root/LibraryPage/LibraryVersionPage/javaapi/JavaClassPage'

// The target is absolute: a relative one resolves against the decoded URL, which since react-router 6.22 decodes
// '?' and '#' too, so a '?', '#', or '%' in a version (agent snapshot versions contain '%') produces a wrong path.
const VersionIndexRedirect: FC = memo(() => {
  const { packageId, versionId } = useParams()
  return <Navigate to={getOverviewPath({ packageKey: packageId!, versionKey: versionId! })} replace/>
})

export const router = createBrowserRouter(
  createRoutes([
    <Route path="/" element={
      <NavigationProvider>
          <BasePage/>
      </NavigationProvider>
    }>
      <Route index element={<Navigate to="portal" replace/>}/>
      <Route path="portal">
        <Route element={<MainPage/>}>
          <Route index element={<Navigate to={FAVORITE_PAGE} replace/>}/>
          <Route path={FAVORITE_PAGE} element={<FavoritePage/>}/>
          <Route path={SHARED_PAGE} element={<SharedPage/>}/>
          <Route path={PRIVATE_PAGE} element={<PrivatePage/>}/>
          <Route path={WORKSPACES_PAGE} element={<WorkspacesPage/>}/>
          <Route path={`${WORKSPACES_PAGE}/:workspaceKey`} element={<WorkspacePage/>}/>
          <Route path={`${GROUPS_PAGE}/:groupId`} element={<GroupPage/>}/>
        </Route>
        <Route path="settings/*" element={<SettingsPage/>}/>
        <Route path="profile/*" element={<ProfilePage/>}/>
        <Route element={<LibrariesBackendGuard/>}>
          <Route path={LIBRARY_DASHBOARD_PATH_PATTERN} element={<LibraryDashboardPage/>}>
            <Route index element={<DashboardOverview/>}/>
            <Route path={LIBRARY_DASHBOARD_CONFIGURE_PATTERN} element={<ConfigureDashboardPage/>}/>
            <Route path={LIBRARY_DASHBOARD_ACTIVITY_PATTERN} element={<DashboardActivity/>}/>
            <Route path={LIBRARY_DASHBOARD_SETTINGS_PATTERN} element={<DashboardSettings/>}>
              <Route path="general" element={<DashboardGeneralSettings/>}/>
              <Route path="members" element={<DashboardMembers/>}/>
              <Route path={LIBRARY_DASHBOARD_REVISIONS_PATTERN} element={<DashboardRevisionSettings/>}/>
              <Route path="*" element={null}/>
            </Route>
            <Route path={LIBRARY_DASHBOARD_VERSION_PATTERN}>
              <Route index element={<DashboardOverview/>}/>
              <Route path="overview" element={<DashboardOverview/>}/>
              <Route path="references" element={<DashboardReferences/>}/>
              <Route path="jdeps" element={<DashboardJdeps/>}/>
              <Route path="changes" element={<DashboardChanges/>}/>
              <Route path="changes/references" element={<DashboardChanges references/>}/>
              <Route path={LIBRARY_DASHBOARD_CLASS_CHANGES_PATTERN} element={<DashboardChanges/>}/>
              <Route path="classes" element={<DashboardClasses/>}/>
              <Route path={LIBRARY_DASHBOARD_CLASS_PATTERN} element={<DashboardClasses/>}/>
            </Route>
          </Route>
          <Route path={LIBRARY_PAGE_PATH_PATTERN} element={<LibraryPage/>}/>
          <Route path={`${LIBRARY_SETTINGS_PAGE_PATH_PATTERN}*`} element={<LibrarySettingsPage/>}/>
          <Route path={`${LIBRARY_VERSION_PAGE_PATH_PATTERN}/*`} element={<LibraryVersionPage/>}/>
          <Route path={LIBRARY_JAVA_CLASS_PAGE_PATH_PATTERN} element={<JavaClassPage/>}/>
        </Route>
        <Route path="packages/:packageId">
          <Route index element={<PackagePage/>}/>
          <Route path={`${SPECIAL_VERSION_KEY}/${PACKAGE_SETTINGS_PAGE}/*`} element={<PackageSettingsPage/>}/>
          <Route path={`:${VERSION_ID}/*`}>
            <Route element={<VersionPage/>}/>
            <Route index element={<VersionIndexRedirect/>}/>
            <Route path="*" element={<VersionPage/>}/>
            <Route path={`${API_CHANGES_PAGE}/:apiType`} element={<VersionPage/>}/>
            <Route path={`${CONTRACTS_PAGE}/:apiType`}>
              <Route index element={<VersionPage/>}/>
              <Route path=":operationId/*" element={<ContractDetailPage/>}/>
            </Route>
            <Route path={`${DEPRECATED_PAGE}/:apiType`} element={<VersionPage/>}/>
            <Route path={DOCUMENTS_PAGE}>
              <Route index element={<VersionPage/>}/>
              <Route path=":documentId">
                <Route index element={<VersionPage/>}/>
                <Route path={PREVIEW_PAGE} element={<DocumentPreviewPage/>}/>
              </Route>
            </Route>
            <Route path={`${COMPARE_PAGE}/*`}>
              <Route index element={(
                <ChangesSummaryProvider>
                  <VersionComparePage/>
                </ChangesSummaryProvider>
              )}/>
              <Route path=":apiType/:operationId" element={<OperationsComparisonPage/>}/>
            </Route>
            <Route path="groups/:group/compare">
              <Route index element={(
                <ChangesSummaryProvider>
                  <GroupComparePage/>
                </ChangesSummaryProvider>
              )}/>
              <Route path=":apiType/:operationId" element={
                <ChangesSummaryProvider>
                  <DifferentOperationGroupsComparisonPage/>
                </ChangesSummaryProvider>}/>
            </Route>
            <Route
              path={CONFIGURATION_PAGE}
              element={<ConfigurePage/>}
            />
          </Route>
        </Route>
      </Route>
      <Route path="*" element={<ErrorPage title={NOT_FOUND_TITLE} homePath="/portal"/>}/>
    </Route>,
    <Route path="/login" element={<LoginPage applicationName={'APIHUB Portal'}/>}/>,
  ]),
)

function createRoutes(routers: ReactNode[]): RouteObject[] {
  return routers.map((router, index) => createRoutesFromElements(router, [index])).flat()
}
