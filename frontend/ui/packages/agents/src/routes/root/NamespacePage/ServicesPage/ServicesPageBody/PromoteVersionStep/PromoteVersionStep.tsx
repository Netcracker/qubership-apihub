import { Box, Button, MenuItem, styled } from '@mui/material'
import {
  type ChangeEvent,
  type FC,
  type FormEvent,
  memo,
  type SyntheticEvent,
  useCallback,
  useMemo,
} from 'react'

import { VersionSelectorAutocomplete } from '@netcracker/qubership-apihub-ui-shared/components/Autocompletes/VersionSelectorAutocomplete'
import { TryAgainButton } from '@netcracker/qubership-apihub-ui-shared/components/Buttons/TryAgainButton'
import { ErrorIndicator } from '@netcracker/qubership-apihub-ui-shared/components/ErrorIndicators/ErrorIndicator'
import { FAILED_PLACEHOLDER_VARIANT, Placeholder } from '@netcracker/qubership-apihub-ui-shared/components/Placeholder'
import { SearchBar } from '@netcracker/qubership-apihub-ui-shared/components/SearchBar'
import { OutlinedTextField } from '@netcracker/qubership-apihub-ui-shared/components/TextFields/OutlinedTextField'
import type { ServiceKey } from '@netcracker/qubership-apihub-ui-shared/entities/keys'
import { PUBLISH_STATUSES, VERSION_STATUSES } from '@netcracker/qubership-apihub-ui-shared/entities/version-status'
import { isNotEmpty } from '@netcracker/qubership-apihub-ui-shared/utils/arrays'
import type { Pixel } from '@netcracker/qubership-apihub-ui-shared/utils/types'

import type { VersionKey } from '@agents/entities/keys'
import {
  usePromotedVersions,
  usePromoteVersionFormData,
} from '../../ServicesPageProvider/ServicesPublicationOptionsProvider'
import { CHECK_AGENT_ACCESS_LINE } from '../messages'
import { STEP_FIELD_WIDTH, StepToolbar, StepToolbarFields, StepToolbarResetButton } from '../StepToolbar'
import { usePromotedVersionPublicationDetails } from '../useAllPublicationDetails'
import { BwcStatusFilter } from './BwcStatusFilter'
import { PromoteVersionStepSections } from './PromoteVersionStepSections'
import {
  type BwcStatus,
  getBwcStatusCounts,
  getPromotionVersionError,
  getPublicationFailedServiceKeys,
  getServiceKeysByBaselineVersion,
  getServicesOutsidePromotedVersions,
  type ServiceToPromote,
  splitByVersionPattern,
} from './servicesToPromote'
import { usePromoteVersion } from './usePromoteVersion'
import { useIsPromoteVersionStepRunning } from './usePromoteVersionStepStatus'
import { useServicesToPromote } from './useServicesToPromote'

// Leaves room for three digits in both BWC counters at the minimum width of the page
const FIELD_MIN_WIDTH: Pixel = 140

const EMPTY_SERVICES_TO_PROMOTE: ReadonlyArray<ServiceToPromote> = []
// "Version" offers no versions, as in the design; the autocomplete gives it the error icon of the other version fields
const EMPTY_VERSION_OPTIONS: ReadonlyArray<VersionKey> = []
const PROMOTION_FAILED_TITLE = 'Promote version failed'
const PROMOTION_FAILED_MESSAGE = (
  <>
    The promotion could not be started.
    <br/>
    {CHECK_AGENT_ACCESS_LINE}
  </>
)

export const PromoteVersionStep: FC = memo(() => {
  const {
    promoteVersionFormData: { status, version, serviceKeys, searchValue, bwcStatusFilter },
    isPromoteVersionFormDataEmpty,
    setPromoteVersionFormData,
  } = usePromoteVersionFormData()
  const {
    promotedVersions,
    isPromotionFailed,
    addPromotedVersion,
    setPromotionFailed,
    resetPromotedVersions,
  } = usePromotedVersions()
  const promoteVersion = usePromoteVersion({
    onPromoted: promotedVersion => {
      addPromotedVersion(promotedVersion)
      setPromoteVersionFormData(formData => ({ ...formData, status: undefined, version: '', serviceKeys: [] }))
    },
    onFailed: setPromotionFailed,
  })
  const isRunning = useIsPromoteVersionStepRunning()
  const { servicesToPromote, isLoading: areServicesToPromoteLoading } = useServicesToPromote()
  const allPublishDetails = usePromotedVersionPublicationDetails(promotedVersions)

  const listedServicesToPromote = areServicesToPromoteLoading ? EMPTY_SERVICES_TO_PROMOTE : servicesToPromote
  const servicesOutsidePromotedVersions = useMemo(
    () => getServicesOutsidePromotedVersions(listedServicesToPromote, promotedVersions, allPublishDetails),
    [allPublishDetails, listedServicesToPromote, promotedVersions],
  )
  const publicationFailedServiceKeys = useMemo(
    () => getPublicationFailedServiceKeys(promotedVersions, allPublishDetails),
    [allPublishDetails, promotedVersions],
  )
  const versionPatternSplit = useMemo(
    () => (status !== undefined && version !== ''
      ? splitByVersionPattern(servicesOutsidePromotedVersions, version, status, publicationFailedServiceKeys)
      : undefined),
    [publicationFailedServiceKeys, servicesOutsidePromotedVersions, status, version],
  )
  // A selected service that cannot be promoted with the status and the version keeps its key in the form data and is
  // not sent
  const selectedServiceKeys = useMemo(
    () => serviceKeys.filter(key => versionPatternSplit?.promotableServiceKeys.has(key) ?? false),
    [serviceKeys, versionPatternSplit],
  )
  const versionError = getPromotionVersionError(version, listedServicesToPromote, selectedServiceKeys)

  const isPromoteEnabled = versionError === undefined && isNotEmpty(selectedServiceKeys) && !isRunning
  const isResetEnabled = (isNotEmpty(promotedVersions) || !isPromoteVersionFormDataEmpty) && !isRunning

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
    promoteVersion({
      version: version,
      status: status,
      serviceKeysByBaselineVersion: getServiceKeysByBaselineVersion(listedServicesToPromote, selectedServiceKeys),
    })
  }

  // Nothing of the step runs while the page shows: a click starts only when nothing runs, and a click whose every
  // request failed started no build. The reset keeps the snapshots, so "Try Again" waits for no step
  if (isPromotionFailed) {
    return (
      <Placeholder
        variant={FAILED_PLACEHOLDER_VARIANT}
        title={PROMOTION_FAILED_TITLE}
        message={PROMOTION_FAILED_MESSAGE}
        action={<TryAgainButton onClick={resetPromotedVersions} data-testid="RetryPromotionButton"/>}
        data-testid="PromotionFailedState"
      />
    )
  }

  return (
    <Form onSubmit={handleSubmit}>
      <StepToolbar>
        <PromoteVersionFields>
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
        </PromoteVersionFields>

        <StepToolbarResetButton disabled={!isResetEnabled} onClick={resetPromotedVersions} />

        <Button
          data-testid="PromoteVersionButton"
          disabled={!isPromoteEnabled}
          variant="contained"
          type="submit"
        >
          Promote Version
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
        servicesOutsidePromotedVersions={servicesOutsidePromotedVersions}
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

const PromoteVersionFields = styled(StepToolbarFields)({
  gridTemplateColumns: `repeat(2, minmax(${FIELD_MIN_WIDTH}px, ${STEP_FIELD_WIDTH}px))`,
})

const SearchAndFilter = styled(Box)(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  gap: theme.spacing(1),
  marginLeft: 'auto',
}))
