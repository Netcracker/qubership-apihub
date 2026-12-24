import type { FC } from 'react'
import { memo } from 'react'
import { Box, CircularProgress } from '@mui/material'

type SearchResultTabLabelProps = {
  label: string
  count: number
  isLoading: boolean
}

export const SearchResultTabLabel: FC<SearchResultTabLabelProps> = memo<SearchResultTabLabelProps>(({
  isLoading,
  count,
  label,
}) => {
  return (
    <Box display="flex" gap={1}>
      <Box>{label}</Box>
      <>
        {isLoading ? <CircularProgress size={14}/> : countSearchResult(count)}
      </>
    </Box>
  )
})

function countSearchResult(
  count: number,
): string | number | undefined {
  if (count === 0) {
    return undefined
  }

  return count > 99 ? '99+' : count
}
