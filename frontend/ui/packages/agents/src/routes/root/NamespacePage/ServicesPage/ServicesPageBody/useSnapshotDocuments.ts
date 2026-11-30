import { type QueryClient, useQuery } from '@tanstack/react-query'

import type { DocumentDto, DocumentsDto } from '@netcracker/qubership-apihub-ui-shared/entities/documents'
import type { PackageKey, SpecKey, VersionKey } from '@netcracker/qubership-apihub-ui-shared/entities/keys'
import { getAllResolvedVersionDocuments } from '@netcracker/qubership-apihub-ui-shared/utils/packages-builder'

const SNAPSHOT_DOCUMENTS_QUERY_KEY = 'snapshot-documents-query-key'

const EMPTY_SNAPSHOT_DOCUMENTS: SnapshotDocuments = []

/** A published document of a service version; `fileId` is the file key of the agent. */
type SnapshotDocument = Pick<DocumentDto, 'fileId' | 'slug' | 'title' | 'type' | 'hasErrors'>

type SnapshotDocuments = ReadonlyArray<SnapshotDocument>

type UseSnapshotDocumentsOptions = {
  packageKey: PackageKey
  versionKey: VersionKey
}

/**
 * Returns the published documents of a service version of a snapshot. All callers for one package version share one
 * query and its cached response.
 */
export function useSnapshotDocuments({ packageKey, versionKey }: UseSnapshotDocumentsOptions): SnapshotDocuments {
  const { data } = useQuery<DocumentsDto, Error, SnapshotDocuments>({
    queryKey: [SNAPSHOT_DOCUMENTS_QUERY_KEY, versionKey, packageKey],
    // The api-processor type has no hasErrors, so the response is cast to DocumentsDto. That type also declares
    // operations, info, and external docs, which the list does not return. Correct typing is a wider change; see
    // the todo above getResolvedVersionDocuments in packages-builder.ts.
    queryFn: ({ signal }) =>
      getAllResolvedVersionDocuments(packageKey, versionKey, undefined, undefined, signal) as Promise<DocumentsDto>,
    select: ({ documents }) => documents,
  })

  return data ?? EMPTY_SNAPSHOT_DOCUMENTS
}

/**
 * Removes the cached documents of every package of the version. The query key has no revision, so a new publication
 * of the version would otherwise show the documents of the previous one.
 */
export function removeSnapshotDocuments(client: QueryClient, versionKey: VersionKey): void {
  client.removeQueries({ queryKey: [SNAPSHOT_DOCUMENTS_QUERY_KEY, versionKey] })
}

export function getSnapshotDocument(documents: SnapshotDocuments, specKey: SpecKey): SnapshotDocument | undefined {
  return documents.find(({ fileId }) => fileId === specKey)
}
