import { Box, Button, MenuItem, styled } from '@mui/material'
import {
  type ChangeEvent,
  type FC,
  type FormEvent,
  memo,
  type SyntheticEvent,
  useCallback,
  useEffect,
  useMemo,
} from 'react'

import { VersionSelectorAutocomplete } from '@netcracker/qubership-apihub-ui-shared/components/Autocompletes/VersionSelectorAutocomplete'
import { ErrorIndicator } from '@netcracker/qubership-apihub-ui-shared/components/ErrorIndicators/ErrorIndicator'
import { SearchBar } from '@netcracker/qubership-apihub-ui-shared/components/SearchBar'
import { OutlinedTextField } from '@netcracker/qubership-apihub-ui-shared/components/TextFields/OutlinedTextField'
import type { ServiceKey } from '@netcracker/qubership-apihub-ui-shared/entities/keys'
import { PUBLISH_STATUSES, VERSION_STATUSES } from '@netcracker/qubership-apihub-ui-shared/entities/version-status'
import { isNotEmpty } from '@netcracker/qubership-apihub-ui-shared/utils/arrays'

import type { VersionKey } from '@agents/entities/keys'
import {
  useLastSnapshotPublication,
  usePromoteVersionFormData,
  usePromoteVersionPublicationOptions,
} from '../../ServicesPageProvider/ServicesPublicationOptionsProvider'
import {
  COMPLETE_STEP_STATUS,
  PROMOTE_VERSION_STEP_KEY,
  RUNNING_STEP_STATUS,
} from '../../ServicesPageProvider/servicesSteps'
import { useSetStepStatus } from '../../ServicesPageProvider/ServicesStepsProvider'
import { StepToolbar, StepToolbarFields } from '../StepToolbar'
import { BwcStatusFilter } from './BwcStatusFilter'
import { PromoteVersionStepSections } from './PromoteVersionStepSections'
import {
  type BwcStatus,
  getBwcStatusCounts,
  getPromotionVersionError,
  type ServiceToPromote,
  splitByVersionPattern,
} from './servicesToPromote'
import { usePromoteVersion } from './usePromoteVersion'
import { usePromoteVersionStepStatus } from './usePromoteVersionStepStatus'
import { useServicesToPromote } from './useServicesToPromote'

const EMPTY_SERVICES_TO_PROMOTE: ReadonlyArray<ServiceToPromote> = []
// "Version" offers no versions, as in the design; the autocomplete gives the field the error icon of the other version
// fields
const EMPTY_VERSION_OPTIONS: ReadonlyArray<VersionKey> = []

export const PromoteVersionStep: FC = memo(() => {
  const {
    promoteVersionFormData: { status, version, serviceKeys, searchValue, bwcStatusFilter },
    setPromoteVersionFormData,
  } = usePromoteVersionFormData()
  const {
    promotePublicationOptions: { isPromoted },
    setPromotePublicationOptions,
  } = usePromoteVersionPublicationOptions()
  const lastSnapshotPublication = useLastSnapshotPublication()
  const [promoteVersion, isPromoting] = usePromoteVersion()
  const { servicesToPromote, isLoading: areServicesToPromoteLoading } = useServicesToPromote()

  const setStepStatus = useSetStepStatus()
  const publishStatus = usePromoteVersionStepStatus()
  // The promote request counts as the run, so the tab spins and the controls stay disabled from the click on
  const stepStatus = isPromoting ? RUNNING_STEP_STATUS : publishStatus
  useEffect(() => setStepStatus(PROMOTE_VERSION_STEP_KEY, stepStatus), [setStepStatus, stepStatus])
  const isRunning = stepStatus === RUNNING_STEP_STATUS
  const isRepromotion = !!isPromoted || stepStatus === COMPLETE_STEP_STATUS

  const listedServicesToPromote = areServicesToPromoteLoading ? EMPTY_SERVICES_TO_PROMOTE : servicesToPromote
  const versionPatternSplit = useMemo(
    () => (status !== undefined && version !== ''
      ? splitByVersionPattern(listedServicesToPromote, version, status)
      : undefined),
    [listedServicesToPromote, status, version],
  )
  // A selected service that cannot be promoted with the status and the version keeps its key in the form data and is
  // not sent
  const selectedServiceKeys = useMemo(
    () => serviceKeys.filter(key => versionPatternSplit?.promotableServiceKeys.has(key) ?? false),
    [serviceKeys, versionPatternSplit],
  )
  const versionError = getPromotionVersionError(version, listedServicesToPromote, selectedServiceKeys)

  const isPromoteEnabled = versionError === undefined && isNotEmpty(selectedServiceKeys) && !isRunning

  const handleStatusChange = (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>): void => {
    const selectedStatus = VERSION_STATUSES.find(versionStatus => versionStatus === event.target.value)
    setPromoteVersionFormData(formData => ({ ...formData, status: selectedStatus }))
  }

  const handleVersionInputChange = (_: SyntheticEvent, value: string): void =>
    setPromoteVersionFormData(formData => ({ ...formData, version: value }))

  // The sections are memoized, so the handler keeps its identity
  const handleSelect = useCallback(
    (selected: ServiceKey[]) => setPromoteVersionFormData(formData => ({ ...formData, serviceKeys: selected })),
    [setPromoteVersionFormData],
  )

  const handleSearchValueChange = (value: string): void =>
    setPromoteVersionFormData(formData => ({ ...formData, searchValue: value }))

  const handleBwcStatusFilterChange = (value: BwcStatus | undefined): void =>
    setPromoteVersionFormData(formData => ({ ...formData, bwcStatusFilter: value }))

  const handleSubmit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault()
    // The button is disabled without a status; the check narrows the type
    if (status === undefined) {
      return
    }
    // Once this promotion starts, the step status no longer shows that the last one completed, so the options keep it
    if (stepStatus === COMPLETE_STEP_STATUS) {
      setPromotePublicationOptions(options => ({ ...options, isPromoted: true }))
    }
    // TODO(ui): send one request per baseline version of the selected services
    promoteVersion({
      version: version,
      previousVersion: lastSnapshotPublication?.baseline ?? '',
      status: status,
      serviceKeys: selectedServiceKeys,
    })
  }

  return (
    <Form onSubmit={handleSubmit}>
      <StepToolbar>
        <StepToolbarFields>
          <OutlinedTextField
            data-testid="StatusSelect"
            select
            required
            disabled={isRunning}
            label="Status"
            value={status ?? ''}
            onChange={handleStatusChange}
          >
            {VERSION_STATUSES.map(versionStatus => (
              <MenuItem key={versionStatus} value={versionStatus}>{PUBLISH_STATUSES.get(versionStatus)}</MenuItem>
            ))}
          </OutlinedTextField>

          <VersionSelectorAutocomplete
            freeSolo
            disabled={isRunning}
            // MUI counts an empty string as a value and would show the clear button in an empty field
            value={version || null}
            inputValue={version}
            options={EMPTY_VERSION_OPTIONS}
            inputIndicator={versionError !== undefined && (
              <ErrorIndicator hasProblems tooltip={versionError} data-testid="PromotionVersionErrorIndicator" />
            )}
            renderInput={(params) => (
              <OutlinedTextField
                {...params}
                data-testid="VersionAutocomplete"
                required
                label="Version"
                error={versionError !== undefined}
              />
            )}
            onInputChange={handleVersionInputChange}
          />
        </StepToolbarFields>

        <Button
          data-testid={isRepromotion ? 'RePromoteVersionButton' : 'PromoteVersionButton'}
          sx={{ width: isRepromotion ? 180 : 160 }}
          disabled={!isPromoteEnabled}
          variant={isRepromotion ? 'outlined' : 'contained'}
          type="submit"
        >
          {isRepromotion ? 'Re-promote Version' : 'Promote Version'}
        </Button>

        <SearchAndFilter>
          <BwcStatusFilter
            counts={getBwcStatusCounts(listedServicesToPromote)}
            value={bwcStatusFilter}
            onChange={handleBwcStatusFilterChange}
          />
          <SearchBar value={searchValue} onValueChange={handleSearchValueChange} />
        </SearchAndFilter>
      </StepToolbar>

      <PromoteVersionStepSections
        servicesToPromote={listedServicesToPromote}
        versionPatternSplit={versionPatternSplit}
        promoteStatus={status}
        selectable={!isRunning}
        selected={selectedServiceKeys}
        onSelect={handleSelect}
        searchValue={searchValue}
        bwcStatusFilter={bwcStatusFilter}
        isLoading={areServicesToPromoteLoading}
      />
    </Form>
  )
})

PromoteVersionStep.displayName = 'PromoteVersionStep'

const Form = styled('form')({
  display: 'flex',
  flexDirection: 'column',
  flex: 1,
  minHeight: 0,
})

const SearchAndFilter = styled(Box)(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  alignSelf: 'center',
  gap: theme.spacing(1),
  marginLeft: 'auto',
}))
