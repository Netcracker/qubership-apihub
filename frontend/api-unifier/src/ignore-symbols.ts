import { SyncCloneHook } from '@netcracker/qubership-apihub-json-crawl'

// Runs before createCycledJsoHandlerHook so ignored metadata references never enter the clone-alias cache.
export function createIgnoreSymbolsHook<T extends {} = {}, R extends {} = {}>(
  ignoreSymbols: Set<symbol>,
): SyncCloneHook<T, R> {
  const ignoreSymbolsHook: SyncCloneHook<T, R> = ({ key, value, state }) => {
    if (typeof key === 'symbol' && ignoreSymbols.has(key)) {
      if (state.node[key] !== value) {
        state.node[key] = value
      }
      return { done: true }
    }
  }
  return ignoreSymbolsHook
}
