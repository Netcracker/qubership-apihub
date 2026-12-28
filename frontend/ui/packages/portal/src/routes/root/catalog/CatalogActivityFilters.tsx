import { Box } from '@mui/material'
import type { FC } from 'react'

import { SearchBar } from '@netcracker/qubership-apihub-ui-shared/components/SearchBar'
import { FilterIcon } from '@netcracker/qubership-apihub-ui-shared/icons/FilterIcon'

import { DropdownButton } from '@portal/components/DropdownButton'
import { type CatalogItemKind, CatalogItemKinds } from '@portal/entities/libraries'
import { LIBRARY_ACTIVITY_TYPES, type LibraryActivityType } from '@portal/entities/libraryActivities'

const DASHBOARD_ACTIVITY_TYPES: Record<LibraryActivityType, string> = {
  'library_management': 'Library Dashboard management',
  'new_version': 'New version',
  'library_version': 'Library Dashboard version',
  'library_members': 'Library Dashboard members',
}

type CatalogActivityFiltersProps = {
  kind: CatalogItemKind
  textFilter: string
  types: ReadonlyArray<LibraryActivityType>
  onChangeText: (text: string) => void
  onChangeTypes: (types: ReadonlyArray<LibraryActivityType>) => void
}

export const CatalogActivityFilters: FC<CatalogActivityFiltersProps> = ({
  kind,
  textFilter,
  types,
  onChangeText,
  onChangeTypes,
}) => {
  const activityLabels = kind === CatalogItemKinds.DASHBOARD ? DASHBOARD_ACTIVITY_TYPES : LIBRARY_ACTIVITY_TYPES
  const options = Object.keys(activityLabels).map(key => {
    const type = key as LibraryActivityType
    return {
      key: type,
      label: activityLabels[type],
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
CatalogActivityFilters.displayName = 'CatalogActivityFilters'
