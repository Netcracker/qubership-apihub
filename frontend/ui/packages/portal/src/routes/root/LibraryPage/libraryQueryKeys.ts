import type { Key } from '@netcracker/qubership-apihub-ui-shared/entities/keys'

export const libraryQueryKey = (libraryId: Key | undefined): readonly ['library', Key | undefined] =>
  ['library', libraryId]

export const COMPARISON_LIBRARIES_QUERY_KEY = ['libraries', 'comparison'] as const
