import type { FC, SyntheticEvent } from 'react'
import { memo, useMemo } from 'react'
import { Autocomplete, Box, Tooltip } from '@mui/material'
import { useNamespaces } from './useNamespaces'
import { useParams } from 'react-router'
import { SERVICES_NAMESPACE_PAGE_MODE } from './NamespacePage'
import { useNavigation } from '../../NavigationProvider'
import type { Namespace } from '@netcracker/qubership-apihub-ui-shared/entities/namespaces'
import { useSearchParam } from '@netcracker/qubership-apihub-ui-shared/hooks/searchparams/useSearchParam'
import { WORKSPACE_SEARCH_PARAM } from '@netcracker/qubership-apihub-ui-shared/utils/search-params'
import { OptionItem } from '@netcracker/qubership-apihub-ui-shared/components/OptionItem'
import { DefaultTextField } from '@netcracker/qubership-apihub-ui-shared/components/TextFields/DefaultTextField'
import { useLocalIdpAuthToken } from './useLocalIdpAuthToken'

type NamespaceSelectorProps = {
  disabled: boolean
}

export const NamespaceSelector: FC<NamespaceSelectorProps> = memo<NamespaceSelectorProps>(({ disabled }) => {
  const { agentId, namespaceKey = '', namespaceMode } = useParams()
  const { navigateToNamespace } = useNavigation()
  const workspace = useSearchParam(WORKSPACE_SEARCH_PARAM)

  const [, setIdpAuthToken] = useLocalIdpAuthToken()

  const [namespaces, isLoading] = useNamespaces()
  const selectedNamespace = useMemo(
    () => namespaces.find(namespace => namespace.namespaceKey === namespaceKey) ?? null,
    [namespaceKey, namespaces],
  )

  const handleNamespaceChange = (_: SyntheticEvent, value: Namespace | null): void => {
    // A cleared field only starts a new search, and the page keeps its namespace
    if (!value) {
      return
    }
    setIdpAuthToken('')
    navigateToNamespace({
      agentId: agentId!,
      namespaceKey: value.namespaceKey,
      mode: namespaceMode ?? SERVICES_NAMESPACE_PAGE_MODE,
      search: { [WORKSPACE_SEARCH_PARAM]: { value: workspace } },
    })
  }

  return (
    <Tooltip title={!agentId && 'Select the Cloud first to select the Namespace'} placement="right">
      <Box width={240}>
        <Autocomplete<Namespace, false, boolean>
          loading={isLoading}
          forcePopupIcon={true}
          disabled={!agentId || disabled}
          value={selectedNamespace}
          options={namespaces}
          renderOption={(props, option) => (
            <OptionItem
              props={props}
              key={option.namespaceKey}
              title={option.namespaceKey}
            />
          )}
          isOptionEqualToValue={(option, value) => option.namespaceKey === value.namespaceKey}
          getOptionLabel={(option) => option?.namespaceKey ?? ''}
          renderInput={(params) => (
            <DefaultTextField
              {...params}
              placeholder={'Namespace'}
            />
          )}
          onChange={handleNamespaceChange}
          data-testid="NamespaceSelector"
          disableClearable={!selectedNamespace}
        />
      </Box>
    </Tooltip>
  )
})
