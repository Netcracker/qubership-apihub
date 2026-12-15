import type { FC } from 'react'
import { memo } from 'react'
import { Box, CircularProgress } from '@mui/material'

export type SearchResultTabLabelProps = {
  label: string
  results: readonly unknown[]
  isLoading: boolean
}

export const SearchResultTabLabel: FC<SearchResultTabLabelProps> = memo<SearchResultTabLabelProps>(({
  isLoading,
  results,
  label,
}) => {
  return (
    <Box display="flex" gap={1}>
      <Box>{label}</Box>
      <>
        {isLoading ? <CircularProgress size={14}/> : countSearchResult(results)}
      </>
    </Box>
  )
})

function countSearchResult(
  value: readonly unknown[],
): string | number | undefined {
  const { length } = value
  if (length === 0) {
    return undefined
  }

  return length > 99 ? '99+' : length
}
