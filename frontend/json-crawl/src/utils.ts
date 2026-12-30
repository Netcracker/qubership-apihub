export const isObject = (value: unknown): value is Record<PropertyKey, any> => typeof value === 'object' && value !== null

export const isArray = (value: unknown): value is Array<any> => Array.isArray(value)

const PURE_ARRAY_KEYS = new Set(Reflect.ownKeys([]))

//[...context.value.keys()] - wrong way cause in doesn't contain symbols for object and include indexed in speared array
//[context.value.map((_, i) => i).filter(() => true)] - wrong way cause in doesn't contain negative values in array
export const anyArrayKeys: (ar: unknown[]) => PropertyKey[] = (ar) => {
  const ownKeys = Reflect.ownKeys(ar)
  const result: PropertyKey[] = []
  for (let i = 0; i < ownKeys.length; i++) {
    const value = ownKeys[i]
    if (typeof value === 'string') {
      if (PURE_ARRAY_KEYS.has(value)) {
        continue
      }
      const tryNumber = +value
      result.push(isNaN(tryNumber) ? value : tryNumber)
    } else if (typeof value === 'symbol') {
      result.push(value)
    }
  }
  return result
}
