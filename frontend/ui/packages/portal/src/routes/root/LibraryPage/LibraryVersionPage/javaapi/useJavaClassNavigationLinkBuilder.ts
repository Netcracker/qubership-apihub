import { useCallback } from 'react'
import { createPath, useParams, useSearchParams } from 'react-router'

import type { JavaApiNavigationLinkBuilder, JavaApiTypeKind } from '@netcracker/qubership-apihub-api-doc-viewer'

import {
  getJavaReferenceLink,
  getPreviousLibraryVersion,
  JAVA_TYPE_FILTER_SEARCH_PARAM,
  parseJavaTypeFilter,
} from './javaApi'

// A type link opens the type in the API Reference of this version, also from the compare page, as a table link of
// the package table comparison opens the table page
export function useJavaClassNavigationLinkBuilder(): JavaApiNavigationLinkBuilder {
  const { libraryId, versionId } = useParams()
  const [query] = useSearchParams()
  const javaType = parseJavaTypeFilter(query.get(JAVA_TYPE_FILTER_SEARCH_PARAM))
  const { previousLibraryId, previousVersion } = getPreviousLibraryVersion(query)

  return useCallback((className: string, typeKind?: JavaApiTypeKind) => {
    if (!libraryId || !versionId) {
      return '#'
    }
    return createPath(getJavaReferenceLink(libraryId, versionId, className, javaType, typeKind, {
      previousLibraryId,
      previousVersion,
    }))
  }, [libraryId, versionId, javaType, previousLibraryId, previousVersion])
}
