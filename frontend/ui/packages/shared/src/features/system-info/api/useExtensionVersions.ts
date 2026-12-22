import { useQueries } from '@tanstack/react-query'
import type { UseQueryOptions } from '@tanstack/react-query'
import { useMemo } from 'react'
import { findExtensions, SystemExtensionNames, useSystemExtensions } from '../../system-extensions/useSystemExtensions'
import { API_V1, requestJson } from '../../../utils/requests'

const EXTENSION_VERSION_QUERY_KEY = 'extension-version'
const EXTENSION_VERSION_STALE_TIME = 30 * 1000

type SystemVersionDto = {
  version?: string
  backendVersion?: string
  javaTaskConsumerVersion?: string
}

type VersionedExtension =
  | typeof SystemExtensionNames.apiLinter
  | typeof SystemExtensionNames.agentsBackend
  | typeof SystemExtensionNames.librariesBackend
export type VersionedExtensionName = VersionedExtension | 'java-task-consumer'

type ExtensionVersionDescriptor = {
  endpoint: 'version' | 'info'
  versions: Partial<Record<VersionedExtensionName, keyof SystemVersionDto>>
}

const EXTENSION_VERSION_DESCRIPTORS = {
  [SystemExtensionNames.apiLinter]: { endpoint: 'version', versions: { [SystemExtensionNames.apiLinter]: 'version' } },
  [SystemExtensionNames.agentsBackend]: {
    endpoint: 'version',
    versions: { [SystemExtensionNames.agentsBackend]: 'version' },
  },
  [SystemExtensionNames.librariesBackend]: {
    endpoint: 'info',
    versions: { [SystemExtensionNames.librariesBackend]: 'backendVersion', 'java-task-consumer': 'javaTaskConsumerVersion' },
  },
} satisfies Record<VersionedExtension, ExtensionVersionDescriptor>

// What the popup shows is the popup's business: this hook only says where each request stands.
export type ExtensionVersionState = Readonly<
  | { name: VersionedExtensionName; status: 'pending' }
  | { name: VersionedExtensionName; status: 'error' }
  | { name: VersionedExtensionName; status: 'success'; version: string }
>

function getExtensionVersionOptions(
  name: VersionedExtension,
  pathPrefix: string,
  enabled: boolean,
): UseQueryOptions<SystemVersionDto | null, Error> {
  const { endpoint } = EXTENSION_VERSION_DESCRIPTORS[name]
  return {
    queryKey: [EXTENSION_VERSION_QUERY_KEY, pathPrefix],
    queryFn: () => requestJson<SystemVersionDto | null>(`/${pathPrefix}${API_V1}/system/${endpoint}`, {
      method: 'get',
    }, {
      // A registered extension that is down or has no such route is not an error page or a snackbar: the request is made
      // for display only, and the handler leaves the answer to the caller, which gets `null`.
      customErrorHandler: () => undefined,
    }),
    enabled: enabled,
    retry: false,
    staleTime: EXTENSION_VERSION_STALE_TIME,
    refetchOnWindowFocus: false,
  }
}

/**
 * The state of the version request of each extension that this installation registers. An extension that is not
 * registered is not in the list. `enabled: false` keeps the requests back until System Information is opened.
 */
export function useExtensionVersions(enabled: boolean): ExtensionVersionState[] {
  const extensions = useSystemExtensions()
  const registered = useMemo(
    () => (Object.keys(EXTENSION_VERSION_DESCRIPTORS) as VersionedExtension[]).flatMap(name => {
      const extension = findExtensions(extensions, name)
      return extension ? [{ name: name, pathPrefix: extension.pathPrefix }] : []
    }),
    [extensions],
  )

  const results = useQueries({
    queries: registered.map(({ name, pathPrefix }) => getExtensionVersionOptions(name, pathPrefix, enabled)),
  })

  return registered.flatMap(({ name }, index): ExtensionVersionState[] => {
    const { data, isError, isSuccess } = results[index]
    const { versions } = EXTENSION_VERSION_DESCRIPTORS[name]
    return Object.entries(versions).map(([name, field]): ExtensionVersionState => {
      const version = data?.[field]
      const extensionName = name as VersionedExtensionName
      if (isSuccess && version) {
        return { name: extensionName, status: 'success', version: version }
      }
      // A handled failure resolves with `null`, and an unreachable service rejects: both are "no answer".
      return { name: extensionName, status: isError || isSuccess ? 'error' : 'pending' }
    })
  })
}
