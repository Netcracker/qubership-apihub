import { useMutation } from '@tanstack/react-query'
import fileDownload from 'js-file-download'
import { generatePath } from 'react-router-dom'

import type { Key, PackageKey, VersionKey } from '../../entities/keys'
import type { IsLoading } from '../../utils/aliases'
import { getPackageRedirectDetails } from '../../utils/redirects'
import { API_V2, requestBlob } from '../../utils/requests'
import { optionalSearchParams } from '../../utils/search-params'

type ExportDocumentNotificationsActions = {
  onError: (error: Error) => void
}

type ExportDocumentNotificationsFunction = (options: Options) => void

type Options = Readonly<{
  packageKey: PackageKey
  versionKey: VersionKey
  documentId?: Key
  emptyDocumentId?: boolean
}>

export function useExportDocumentNotifications(
  { onError }: ExportDocumentNotificationsActions,
): [ExportDocumentNotificationsFunction, IsLoading] {
  const { mutate, isLoading } = useMutation<void, Error, Options>({
    mutationFn: ({ packageKey, versionKey, documentId, emptyDocumentId }) =>
      exportDocumentNotifications(packageKey, versionKey, documentId, emptyDocumentId),
    onError: onError,
  })

  return [mutate, isLoading]
}

async function exportDocumentNotifications(
  packageKey: PackageKey,
  versionKey: VersionKey,
  documentId?: Key,
  emptyDocumentId?: boolean,
): Promise<void> {
  const packageId = encodeURIComponent(packageKey)
  const versionId = encodeURIComponent(versionKey)

  const queryParams = optionalSearchParams({
    documentId: { value: documentId },
    emptyDocumentId: { value: emptyDocumentId },
    includeChangelogNotifications: { value: 'false' },
  })

  const pathPattern = '/packages/:packageId/versions/:versionId/export/notifications'

  const response = await requestBlob(
    `${generatePath(pathPattern, { packageId, versionId })}?${queryParams}`,
    { method: 'GET' },
    {
      basePath: API_V2,
      customRedirectHandler: (response) => getPackageRedirectDetails(response, pathPattern),
    },
  )

  const contentDisposition = response.headers.get('content-disposition')
  const filename = contentDisposition
    ? contentDisposition.split('filename=')[1]!.split(';')[0]!.replace(/"/g, '')
    : `document-notifications-${documentId ?? 'version'}.xlsx`

  fileDownload(await response.blob(), filename)
}
