import { Box } from '@mui/material'
import type { FC } from 'react'

import { SearchBar } from '@netcracker/qubership-apihub-ui-shared/components/SearchBar'
import { FilterIcon } from '@netcracker/qubership-apihub-ui-shared/icons/FilterIcon'

import { DropdownButton } from '@portal/components/DropdownButton'
import { LIBRARY_ACTIVITY_TYPES, type LibraryActivityType } from '@portal/entities/libraryActivities'

type LibraryActivityFiltersProps = {
  textFilter: string
  types: ReadonlyArray<LibraryActivityType>
  onChangeText: (text: string) => void
  onChangeTypes: (types: ReadonlyArray<LibraryActivityType>) => void
}

export const LibraryActivityFilters: FC<LibraryActivityFiltersProps> = ({
  textFilter,
  types,
  onChangeText,
  onChangeTypes,
}) => {
  const options = Object.keys(LIBRARY_ACTIVITY_TYPES).map(key => {
    const type = key as LibraryActivityType
    return {
      key: type,
      label: LIBRARY_ACTIVITY_TYPES[type],
      selected: types.includes(type),
      method: () => onChangeTypes(types.includes(type) ? types.filter(value => value !== type) : [...types, type]),
      'data-testid': type,
    }
  })

  return (
    <Box display="flex" gap={2}>
      <SearchBar
        placeholder="Search"
        value={textFilter}
        onValueChange={onChangeText}
        data-testid="SearchInHistory"
      />
      <DropdownButton
        icon={<FilterIcon />}
        hint="Filter activity types"
        options={options}
        closeOnClick={false}
        data-testid="FilterButton"
      />
    </Box>
  )
}
LibraryActivityFilters.displayName = 'LibraryActivityFilters'
