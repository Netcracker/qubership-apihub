import { generatePath } from 'react-router'

import type { LibraryVersion, MavenLibraryDto } from '@portal/entities/libraries'
import {
  type API_CHANGES_PAGE,
  type CONTRACTS_PAGE,
  LIBRARY_JAVA_CLASS_PAGE_PATH_PATTERN,
  LIBRARY_PAGE_PATH_PATTERN,
  LIBRARY_SETTINGS_PAGE_PATH_PATTERN,
  LIBRARY_VERSION_PAGE_PATH_PATTERN,
  OVERVIEW_PAGE,
  SUMMARY_PAGE,
} from '@portal/routes'

export type LibraryVersionPageRoute = typeof OVERVIEW_PAGE | typeof CONTRACTS_PAGE | typeof API_CHANGES_PAGE
export type LibraryVersionPageProps = Readonly<{ library: MavenLibraryDto; version: LibraryVersion }>

export function getLibraryPath(libraryId: string): string {
  return generatePath(LIBRARY_PAGE_PATH_PATTERN, { libraryId: libraryId })
}

export function getLibrarySettingsPath(libraryId: string, tab = ''): string {
  return generatePath(LIBRARY_SETTINGS_PAGE_PATH_PATTERN + tab, { libraryId: libraryId })
}

export function getLibraryVersionPath(
  libraryId: string,
  versionId: string,
  tab = `${OVERVIEW_PAGE}/${SUMMARY_PAGE}`,
): string {
  return `${
    generatePath(LIBRARY_VERSION_PAGE_PATH_PATTERN, {
      libraryId: libraryId,
      versionId: versionId,
    })
  }/${tab}`
}

export function getLibraryJavaClassPath(libraryId: string, versionId: string, className: string): string {
  return generatePath(LIBRARY_JAVA_CLASS_PAGE_PATH_PATTERN, {
    libraryId: libraryId,
    versionId: versionId,
    className: className,
  })
}
