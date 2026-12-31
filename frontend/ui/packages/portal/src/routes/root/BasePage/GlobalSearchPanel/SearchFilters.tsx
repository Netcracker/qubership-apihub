import { Autocomplete, Box, Button, debounce, ListItem, styled, TextField, Tooltip, Typography } from '@mui/material'
import { type ChangeEvent, type FC, memo, type SyntheticEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import DatePicker, { type DateObject } from 'react-multi-date-picker'
import { useDebounce } from 'react-use'

import { OptionItem } from '@netcracker/qubership-apihub-ui-shared/components/OptionItem'
import { VersionStatusChip } from '@netcracker/qubership-apihub-ui-shared/components/VersionStatusChip'
import { API_TYPE_REST, API_TYPES } from '@netcracker/qubership-apihub-ui-shared/entities/api-types'
import { CONTRACT_TYPES } from '@netcracker/qubership-apihub-ui-shared/entities/contract-types'
import type { Key } from '@netcracker/qubership-apihub-ui-shared/entities/keys'
import { GROUP_KIND, type Package, PACKAGE_KIND, WORKSPACE_KIND } from '@netcracker/qubership-apihub-ui-shared/entities/packages'
import {
  PUBLISH_STATUSES,
  RELEASE_VERSION_STATUS,
  VERSION_STATUSES,
  type VersionStatus,
} from '@netcracker/qubership-apihub-ui-shared/entities/version-status'
import { useLibrariesBackendEnabled } from '@netcracker/qubership-apihub-ui-shared/features/system-extensions/useSystemExtensions'
import { useSystemConfiguration } from '@netcracker/qubership-apihub-ui-shared/hooks/authorization/useSystemConfiguration'
import { usePackages } from '@netcracker/qubership-apihub-ui-shared/hooks/packages/usePackages'
import { usePackageVersions } from '@netcracker/qubership-apihub-ui-shared/hooks/versions/usePackageVersions'
import { CalendarIcon } from '@netcracker/qubership-apihub-ui-shared/icons/CalendarIcon'
import { DEFAULT_DEBOUNCE } from '@netcracker/qubership-apihub-ui-shared/utils/constants'
import { toISODateRange } from '@netcracker/qubership-apihub-ui-shared/utils/date'
import { disableAutocompleteSearch } from '@netcracker/qubership-apihub-ui-shared/utils/mui'
import { handleVersionsRevision } from '@netcracker/qubership-apihub-ui-shared/utils/versions'

import {
  type ApiContract,
  getGlobalSearchApiContractTitle,
  isJavaApiContract,
  JAVA_API_CONTRACT,
} from '@portal/entities/global-search'
import type { LibraryCatalogItem } from '@portal/entities/libraries'
import { useEventBus } from '@portal/routes/EventBusProvider'
import { useLibraryVersions } from '@portal/routes/root/LibraryPage/useLibraryVersions'
import { useLibraries } from '@portal/routes/root/useLibraries'
import { usePackage } from '@portal/routes/root/usePackage'

const DEFAULT_WORKSPACE_ID = ''

const API_CONTRACT_OPTIONS: ApiContract[] = [...API_TYPES, ...CONTRACT_TYPES]
const API_CONTRACT_OPTIONS_WITH_JAVA: ApiContract[] = [...API_CONTRACT_OPTIONS, JAVA_API_CONTRACT]

type FiltersData = Partial<{
  workspace: Package | null
  group: Package | null
  pkg: Package | null
  library: LibraryCatalogItem | null
  version: Key
  status: VersionStatus
  publicationDatePeriod: string[]
  apiContract: ApiContract
}>

type SearchFilters = {
  enabledFilters: boolean
}

type DatePickerRef = {
  openCalendar: () => void
}

export const SearchFilters: FC<SearchFilters> = memo(({ enabledFilters }) => {
  const librariesEnabled = useLibrariesBackendEnabled()
  const apiContractOptions = librariesEnabled ? API_CONTRACT_OPTIONS_WITH_JAVA : API_CONTRACT_OPTIONS
  const [librariesFilter, setLibrariesFilter] = useState('')

  const defaultPublicationDatePeriod = useMemo(() => {
    const oneYearAgo = new Date()
    oneYearAgo.setFullYear(oneYearAgo.getFullYear() - 1)
    return toISODateRange(oneYearAgo, new Date())
  }, [])
  const [systemConfiguration] = useSystemConfiguration()
  const defaultWorkspaceId = useMemo(() => {
    return systemConfiguration?.defaultWorkspaceId ?? DEFAULT_WORKSPACE_ID
  }, [systemConfiguration])

  const [defaultWorkspace] = usePackage({ packageKey: defaultWorkspaceId, hideError: true })

  const {
    control,
    setValue,
    reset,
    watch,
    formState: { errors },
    handleSubmit,
  } = useForm<FiltersData>({
    defaultValues: {
      workspace: null,
      group: null,
      pkg: null,
      library: null,
      status: RELEASE_VERSION_STATUS,
      apiContract: API_TYPE_REST,
      publicationDatePeriod: defaultPublicationDatePeriod,
    },
  })

  useEffect(() => {
    reset({
      workspace: defaultWorkspace,
      group: null,
      pkg: null,
      library: null,
      status: RELEASE_VERSION_STATUS,
      apiContract: API_TYPE_REST,
      publicationDatePeriod: defaultPublicationDatePeriod,
    })
    setLibrariesFilter('')
  }, [defaultPublicationDatePeriod, defaultWorkspace, reset])

  const {
    apiContract,
    workspace,
    group,
    pkg,
    library,
    version,
    status,
    publicationDatePeriod,
  } = watch()

  const workspaceKey = workspace?.key
  const groupKey = group?.key
  const packageKey = pkg?.key
  const libraryId = library?.libraryId
  const isJavaApi = librariesEnabled && isJavaApiContract(apiContract)

  useEffect(() => {
    if (!librariesEnabled && isJavaApiContract(apiContract)) {
      setValue('apiContract', API_TYPE_REST)
      setValue('library', null)
      setValue('version', '')
      setLibrariesFilter('')
    }
  }, [apiContract, librariesEnabled, setValue])

  const [workspacesFilter, setWorkspacesFilter] = useState('')
  const { packages: workspaces, isLoading: isWorkspacesLoading } = usePackages({
    kind: WORKSPACE_KIND,
    enabled: enabledFilters,
    textFilter: workspacesFilter,
  })
  const onWorkspaceInputChange = useMemo(() => debounce((_: SyntheticEvent, value: string, reason: string) =>
    reason === 'input' && setWorkspacesFilter(value), DEFAULT_DEBOUNCE), [])

  const [groupsFilter, setGroupsFilter] = useState('')
  const { packages: groups, isLoading: isGroupsLoading } = usePackages({
    kind: GROUP_KIND,
    parentId: workspaceKey,
    enabled: enabledFilters && !!workspaceKey && !isJavaApi,
    textFilter: groupsFilter,
    showAllDescendants: true,
  })
  const onGroupInputChange = useMemo(() => debounce((_: SyntheticEvent, value: string) =>
    setGroupsFilter(value), DEFAULT_DEBOUNCE), [])

  const [packagesFilter, setPackagesFilter] = useState('')
  const { packages, isLoading: isPackagesLoading } = usePackages({
    kind: PACKAGE_KIND,
    parentId: groupKey || workspaceKey,
    enabled: enabledFilters && !!workspaceKey && !isJavaApi,
    textFilter: packagesFilter,
    showAllDescendants: true,
  })
  const onPackageInputChange = useMemo(() => debounce((_: SyntheticEvent, value: string) =>
    setPackagesFilter(value), DEFAULT_DEBOUNCE), [])

  const [versionsFilter, setVersionsFilter] = useState('')
  const { versions: packageVersions, areVersionsInitiallyLoading } = usePackageVersions({
    packageKey: packageKey,
    enabled: enabledFilters && !!packageKey && !isJavaApi,
    textFilter: versionsFilter,
  })
  const handledVersions = handleVersionsRevision(packageVersions)
  const onVersionInputChange = useMemo(() => debounce((_: SyntheticEvent, value: string) =>
    setVersionsFilter(value), DEFAULT_DEBOUNCE), [])

  const { libraries, isLoading: areLibrariesLoading } = useLibraries({
    parentPackageId: workspaceKey,
    includeDescendants: true,
    includeDashboards: false,
    textFilter: librariesFilter,
    enabled: enabledFilters && isJavaApi && !!workspaceKey,
  })
  const onLibrariesInputChange = useMemo(() => debounce((_: SyntheticEvent, value: string, reason: string) =>
    setLibrariesFilter(reason === 'input' ? value : ''), DEFAULT_DEBOUNCE), [])
  const { versions: libraryVersions, isLoading: areLibraryVersionsLoading } =
    useLibraryVersions(libraryId ?? '', enabledFilters && isJavaApi && !!libraryId)

  const ref = useRef<DatePickerRef>()
  const { applyGlobalSearchFilters } = useEventBus()

  const formatPublicationDate = useCallback((periodOfTime: DateObject[] | null): void => {
    if (!periodOfTime) {
      setValue('publicationDatePeriod', undefined)
      return
    }
    const [start, end] = periodOfTime.map(dateObj => dateObj.toDate())
    setValue('publicationDatePeriod', toISODateRange(start, end))
  }, [setValue])

  const packageIdsDataForPackageAndGroup = useMemo(() => {
    if (packageKey) {
      return [packageKey]
    }
    if (groupKey) {
      return [groupKey]
    }
    return []
  }, [packageKey, groupKey])

  const onSubmit = useMemo(
    () => handleSubmit((value) => {
      const {
        version,
        status,
        publicationDatePeriod,
        apiContract,
      } = value

      if (isJavaApi) {
        const libraryKey = value.library?.libraryId
        applyGlobalSearchFilters({
          filters: {
            workspace: value.workspace?.key,
            workspaceName: value.workspace?.name,
            packageIds: libraryKey ? [libraryKey] : [],
            versions: libraryKey && version ? [version] : [],
            apiContract: JAVA_API_CONTRACT,
          },
        })
        return
      }

      const versionData = version ? [version] : []

      const globalSearchFilter = {
        filters: {
          workspace: workspaceKey,
          packageIds: packageIdsDataForPackageAndGroup,
          versions: versionData,
          status: status as VersionStatus,
          creationDateInterval: {
            startDate: publicationDatePeriod?.[0] ?? '',
            endDate: publicationDatePeriod?.[1] ?? '',
          },
          apiContract: apiContract,
        },
      }

      applyGlobalSearchFilters(globalSearchFilter)
    }),
    [handleSubmit, isJavaApi, workspaceKey, packageIdsDataForPackageAndGroup, applyGlobalSearchFilters],
  )

  useDebounce(
    onSubmit,
    500,
    [
      workspaceKey,
      workspace?.name,
      groupKey,
      packageKey,
      libraryId,
      isJavaApi,
      apiContract,
      status,
      version,
      publicationDatePeriod,
    ],
  )

  return <>
    <Typography sx={{ mb: 2, mt: 1 }} variant="h3">Filters</Typography>
    <Box component="form" sx={{ overflow: 'scroll', height: 'calc(100% - 60px)', pr: 1 }}>
      <Controller
        name="apiContract"
        control={control}
        render={({ field: { value, onChange } }) => <Autocomplete
          value={!librariesEnabled && isJavaApiContract(value) ? API_TYPE_REST : value ?? null}
          options={apiContractOptions}
          getOptionLabel={getGlobalSearchApiContractTitle}
          isOptionEqualToValue={(option, value) => option === value}
          renderOption={(props, option) => (
            <ListItem
              {...props}
              key={option}
              data-testid={`Option-${option}`}
            >
              {getGlobalSearchApiContractTitle(option)}
            </ListItem>
          )}
          onChange={(_, type) => {
            onChange(type)
            if (isJavaApiContract(type ?? undefined) !== isJavaApi) {
              setValue('group', null)
              setValue('pkg', null)
              setValue('library', null)
              setValue('version', '')
              onGroupInputChange.clear()
              onPackageInputChange.clear()
              onLibrariesInputChange.clear()
              onVersionInputChange.clear()
              setGroupsFilter('')
              setPackagesFilter('')
              setLibrariesFilter('')
              setVersionsFilter('')
            }
          }}
          renderInput={(params) => (
            <TextField
              required
              {...params}
              label="API Contract"
              sx={{ mt: 0 }}
              error={!!errors.apiContract}
            />
          )}
          data-testid="ApiTypeAutocomplete"
        />}
      />
      <Controller
        name="workspace"
        control={control}
        render={({ field: { value } }) => <Autocomplete<Package>
          sx={AUTOCOMPLETE_STYLE}
          value={value}
          isOptionEqualToValue={(option, value) => option.key === value.key}
          options={workspaces}
          filterOptions={disableAutocompleteSearch}
          loading={isWorkspacesLoading}
          getOptionLabel={({ name }: Package) => name}
          renderOption={(props, { key, name }) =>
            <OptionItem key={key} props={props} title={name} subtitle={key}/>}
          onChange={(_, value) => {
            setValue('workspace', value)
            setValue('group', null)
            setValue('pkg', null)
            if (isJavaApi) {
              setValue('library', null)
              setValue('version', '')
              onLibrariesInputChange.clear()
              setLibrariesFilter('')
            }
            onWorkspaceInputChange.clear()
            setWorkspacesFilter('')
          }}
          renderInput={(params) =>
            <TextField
              {...params}
              required
              label="Workspace"/>}
          onInputChange={onWorkspaceInputChange}
          onBlur={() => {
            onWorkspaceInputChange.clear()
            setWorkspacesFilter('')
          }}
          data-testid="WorkspaceAutocomplete"
        />}
      />

      <Tooltip
        disableHoverListener={!!workspaceKey}
        disableFocusListener={!!workspaceKey}
        title={isJavaApi ? '' : 'Specify Workspace for Group selection'}
      >
        <Box>
          <Controller
            name="group"
            control={control}
            render={({ field: { value } }) => <Autocomplete<Package>
              sx={AUTOCOMPLETE_STYLE}
              value={value}
              disabled={!workspaceKey || isJavaApi}
              isOptionEqualToValue={(option, value) => option.key === value.key}
              options={groups}
              filterOptions={disableAutocompleteSearch}
              loading={isGroupsLoading}
              getOptionLabel={({ name }: Package) => name}
              renderOption={(props, { key, name }) =>
                <OptionItem key={key} props={props} title={name} subtitle={key}/>}
              onChange={(_, value) => {
                setValue('group', value)
                setValue('pkg', null)
                onGroupInputChange.clear()
                setGroupsFilter('')
              }}
              renderInput={(params) =>
                <TextField {...params} label="Group"/>}
              onInputChange={onGroupInputChange}
              onBlur={() => {
                onGroupInputChange.clear()
                setGroupsFilter('')
              }}
              data-testid="GroupAutocomplete"
            />}
          />
        </Box>
      </Tooltip>

      {isJavaApi ? <Tooltip
        disableHoverListener={!!workspaceKey}
        disableFocusListener={!!workspaceKey}
        title="Specify Workspace for Library selection"
      >
        <Box>
          <Controller
            name="library"
            control={control}
            render={({ field: { value, onChange } }) => <Autocomplete<LibraryCatalogItem>
              key={workspaceKey}
              value={value ?? null}
              disabled={!workspaceKey}
              isOptionEqualToValue={(option, value) => option.libraryId === value.libraryId}
              options={value && !libraries.some(({ libraryId }) => libraryId === value.libraryId)
                ? [...libraries, value]
                : libraries}
              filterOptions={() => libraries}
              loading={areLibrariesLoading}
              getOptionLabel={({ name }) => name}
              renderOption={(props, { libraryId, name }) =>
                <OptionItem key={libraryId} props={props} title={name} subtitle={libraryId}/>}
              onChange={(_, library) => {
                onChange(library)
                setValue('version', '')
                onLibrariesInputChange.clear()
                setLibrariesFilter('')
              }}
              renderInput={(params) => <TextField {...params} label="Library"/>}
              onInputChange={onLibrariesInputChange}
              onBlur={() => {
                onLibrariesInputChange.clear()
                setLibrariesFilter('')
              }}
              data-testid="LibraryAutocomplete"
            />}
          />
        </Box>
      </Tooltip> : <Tooltip
        disableHoverListener={!!workspaceKey}
        disableFocusListener={!!workspaceKey}
        title="Specify Workspace for Package selection"
      >
        <Box>
          <Controller
            name="pkg"
            control={control}
            render={({ field: { value } }) => <Autocomplete<Package>
              sx={AUTOCOMPLETE_STYLE}
              value={value}
              disabled={!workspaceKey}
              isOptionEqualToValue={(option, value) => option.key === value.key}
              options={packages}
              filterOptions={disableAutocompleteSearch}
              loading={isPackagesLoading}
              getOptionLabel={({ name }: Package) => name}
              renderOption={(props, { key, name }) =>
                <OptionItem key={key} props={props} title={name} subtitle={key}/>}
              onChange={(_, value) => {
                setValue('pkg', value)
                onPackageInputChange.clear()
                setPackagesFilter('')
              }}
              renderInput={(params) =>
                <TextField {...params} label="Package"/>}
              onInputChange={onPackageInputChange}
              onBlur={() => {
                onPackageInputChange.clear()
                setPackagesFilter('')
              }}
              data-testid="PackageAutocomplete"
            />}
          />
        </Box>
      </Tooltip>}

      {isJavaApi ? <Controller
        key="libraryVersion"
        name="version"
        control={control}
        render={({ field: { value, onChange } }) => <Autocomplete
          key={libraryId}
          disabled={!libraryId}
          value={value || null}
          options={libraryVersions.map(({ version }) => version)}
          loading={areLibraryVersionsLoading}
          renderInput={(params) => <TextField {...params} label="Library version"/>}
          onChange={(_, version) => onChange(version ?? '')}
          data-testid="LibraryVersionAutocomplete"
        />}
      /> : <Controller
        key="packageVersion"
        name="version"
        control={control}
        render={({ field }) => <Autocomplete
          forcePopupIcon={false}
          value={field.value || null}
          options={handledVersions?.map(version => version.key)}
          isOptionEqualToValue={(option, value) => option === value}
          filterOptions={disableAutocompleteSearch}
          loading={areVersionsInitiallyLoading}
          renderInput={(params) => <TextField {...field} {...params} label="Package version"/>}
          onInputChange={onVersionInputChange}
          onChange={(_, version) => setValue('version', version ?? '')}
          data-testid="PackageVersionAutocomplete"
        />}
      />}

      <Controller
        name="status"
        control={control}
        render={({ field }) => <Autocomplete
          disabled={isJavaApi}
          freeSolo
          forcePopupIcon={true}
          value={field.value}
          options={VERSION_STATUSES}
          renderOption={(props, option) => <ListItem
            {...props}
            key={option}
            data-testid={`${PUBLISH_STATUSES.get(option)}Option`}
          >
            <VersionStatusChip
              status={option}
              data-testid={`${PUBLISH_STATUSES.get(option)}Chip`}
            />
          </ListItem>}
          onChange={(_, status) => setValue('status', status as VersionStatus)}
          renderInput={(params) =>
            <VersionStatusTextField
              {...field}
              {...params}
              label="Version status"
              required
              InputProps={{
                ...params.InputProps,
                startAdornment: status
                  ? <SelectedVersionStatusChip
                    disabled={isJavaApi}
                    status={status}
                    data-testid={`${PUBLISH_STATUSES.get(status)}Chip`}/>
                  : null,
              }}
            />
          }
          data-testid="VersionStatusAutocomplete"
        />}
      />

      <Controller
        control={control}
        name="publicationDatePeriod"
        render={({ field }) => <DatePicker
          range
          disabled={isJavaApi}
          containerStyle={{ width: '100%' }}
          ref={ref}
          value={field.value ?? null}
          calendarPosition="bottom"
          onChange={formatPublicationDate}
          render={(
            value: string | null,
            openCalendar: () => void,
            handleValueChange: (e: ChangeEvent) => void,
          ) =>
            <TextField
              {...field}
              disabled={isJavaApi}
              value={value ?? null}
              label="Version publication date"
              onClick={() => !isJavaApi && ref.current?.openCalendar()}
              onChange={handleValueChange}
              InputProps={{ endAdornment: <CalendarIcon/> }}
              data-testid="DatePicker"/>
          }
        />}
      />
    </Box>

    <Box sx={{ position: 'absolute', bottom: '16px', display: 'flex' }}>
      <Button
        variant="outlined"
        onClick={() => {
          reset()
          onLibrariesInputChange.clear()
          setLibrariesFilter('')
        }}
        data-testid="ResetButton"
      >
        Reset
      </Button>
    </Box>
  </>
})

SearchFilters.displayName = 'SearchFilters'

const VersionStatusTextField = styled(TextField)({
  '& .MuiInputBase-input': {
    color: 'transparent',
    caretColor: 'transparent',
    '::selection': {
      background: 'transparent',
      color: 'transparent',
    },
  },
  '& .MuiInputBase-input.Mui-disabled': {
    WebkitTextFillColor: 'transparent',
  },
})

const SelectedVersionStatusChip = styled(VersionStatusChip)(({ theme }) => ({
  height: 16,
  marginBottom: theme.spacing(1),
}))

const AUTOCOMPLETE_STYLE = {
  '& .MuiAutocomplete-tag': {
    height: '24px',
    marginTop: '4px',
  },
}
