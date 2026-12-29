import { proxy, wrap, type Remote } from 'comlink'
import Worker from './package-version-builder-worker?worker'
import type { PackageVersionBuilderWorker } from './package-version-builder-worker'
import { handleAuthentication } from '@netcracker/qubership-apihub-ui-shared/utils/security'
import type { Key } from '@netcracker/qubership-apihub-ui-shared/entities/keys'

export type BuilderOptions = {
  packageKey: Key
  versionKey: Key
  previousPackageKey?: Key
  previousVersionKey?: Key
  currentGroup?: Key
  previousGroup?: Key
}

let builder: Remote<PackageVersionBuilderWorker> | null = null

// Lazily creates the build worker on first use (publish / changelog / export). The
// worker chunk — and the ddlapi parser + libpg-query WASM it loads on first DDL
// parse — is fetched only when actually needed, not on app load.
export async function getPackageVersionBuilder(): Promise<Remote<PackageVersionBuilderWorker>> {
  if (!builder) {
    builder = wrap<PackageVersionBuilderWorker>(new Worker())
    // Only the page can renew an expired session. The worker handles its calls in order, so it has the function before
    // the first build starts.
    builder.init(proxy(handleAuthentication))
  }
  return builder
}
