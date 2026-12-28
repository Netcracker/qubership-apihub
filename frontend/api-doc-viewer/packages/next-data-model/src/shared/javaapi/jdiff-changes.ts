import { isObject } from '../../utilities'

type JdiffChangeEntry = { element: unknown; index: number }

export class JdiffChanges {
  public static *read(source: unknown): IterableIterator<JdiffChangeEntry> {
    if (!isObject(source) || !Array.isArray(source.artifacts)) {
      return
    }
    for (const artifact of source.artifacts) {
      if (!isObject(artifact) || !Array.isArray(artifact.changes)) {
        continue
      }
      const changes: readonly unknown[] = artifact.changes
      for (const [index, element] of changes.entries()) {
        yield { element, index }
      }
    }
  }
}
