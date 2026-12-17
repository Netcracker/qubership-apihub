import { isObject } from '@netcracker/qubership-apihub-json-crawl'

export function hasAnyObjectKey(
  root: unknown,
  keys: readonly string[],
  ignoreSymbols: ReadonlySet<symbol>,
): boolean {
  if (!isObject(root)) {
    return false
  }
  const seen = new Set<unknown>([root])
  const stack: unknown[] = [root]

  while (stack.length > 0) {
    const current = stack.pop()
    if (!isObject(current)) {
      continue
    }

    if (Array.isArray(current)) {
      for (let i = 0; i < current.length; i++) {
        const item = current[i]
        if (isObject(item) && !seen.has(item)) {
          seen.add(item)
          stack.push(item)
        }
      }
    } else {
      for (let i = 0; i < keys.length; i++) {
        if (keys[i] in current) {
          return true
        }
      }
      const ownKeys = Object.keys(current)
      for (let i = 0; i < ownKeys.length; i++) {
        const child = current[ownKeys[i]]
        if (isObject(child) && !seen.has(child)) {
          seen.add(child)
          stack.push(child)
        }
      }
    }

    const currentRecord = current as Record<PropertyKey, unknown>
    const ownSymbols = Object.getOwnPropertySymbols(current)
    for (let i = 0; i < ownSymbols.length; i++) {
      const sym = ownSymbols[i]
      if (ignoreSymbols.has(sym)) {
        continue
      }
      const child = currentRecord[sym]
      if (isObject(child) && !seen.has(child)) {
        seen.add(child)
        stack.push(child)
      }
    }
  }

  return false
}
