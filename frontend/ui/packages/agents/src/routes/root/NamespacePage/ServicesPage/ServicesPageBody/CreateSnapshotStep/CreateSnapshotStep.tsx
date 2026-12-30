import { Button } from '@mui/material'
import {
  type FC,
  type FormEvent,
  memo,
  type SyntheticEvent,
  useCallback,
  useId,
  useMemo,
} from 'react'

import { VersionSelectorAutocomplete } from '@netcracker/qubership-apihub-ui-shared/components/Autocompletes/VersionSelectorAutocomplete'
import { TryAgainButton } from '@netcracker/qubership-apihub-ui-shared/components/Buttons/TryAgainButton'
import { ErrorIndicator } from '@netcracker/qubership-apihub-ui-shared/components/ErrorIndicators/ErrorIndicator'
import { VersionErrorIndicator } from '@netcracker/qubership-apihub-ui-shared/components/ErrorIndicators/VersionErrorIndicator'
import { VersionFieldErrorIndicator } from '@netcracker/qubership-apihub-ui-shared/components/ErrorIndicators/VersionFieldErrorIndicator'
import { OutlinedTextField } from '@netcracker/qubership-apihub-ui-shared/components/TextFields/OutlinedTextField'
import { InfoHint } from '@netcracker/qubership-apihub-ui-shared/components/InfoHint'
import { OptionItem } from '@netcracker/qubership-apihub-ui-shared/components/OptionItem'
import { FAILED_PLACEHOLDER_VARIANT, Placeholder } from '@netcracker/qubership-apihub-ui-shared/components/Placeholder'
import { SearchBar } from '@netcracker/qubership-apihub-ui-shared/components/SearchBar'
import type { ServiceKey } from '@netcracker/qubership-apihub-ui-shared/entities/keys'
import type { VersionProblemDetails } from '@netcracker/qubership-apihub-ui-shared/hooks/versions/versionProblemDetails'
import { isNotEmpty } from '@netcracker/qubership-apihub-ui-shared/utils/arrays'
import { agent } from '@netcracker/qubership-apihub-ui-shared/utils/version-info'

import type { VersionKey } from '@agents/entities/keys'
import { getPreviousVersionOptionLabel } from '@agents/entities/snapshots'
import { useVersionOptions } from '../../../AutomationPage/useVersionOptions'
import {
  useCreateSnapshotFormData,
  useSnapshotPublications,
} from '../../ServicesPageProvider/CreateSnapshotStateProvider'
import { CHECK_AGENT_ACCESS_LINE } from '../messages'
import { useIsPromoteVersionStepRunning } from '../PromoteVersionStep/usePromoteVersionStepStatus'
import { StepToolbar, StepToolbarFields, StepToolbarSearch } from '../StepToolbar'
import { CreateSnapshotStepSections } from './CreateSnapshotStepSections'
import { getSnapshotVersionError, splitByBaselineVersion } from './snapshotForm'
import { getServicesOutsideSnapshots } from './snapshotPublications'
import { useCreateSnapshot } from './useCreateSnapshot'
import { useIsCreateSnapshotStepRunning } from './useCreateSnapshotStepStatus'
import { useSnapshotBaseline } from './useSnapshotBaseline'

const BASELINE_VERSION_TOOLTIP =
  'Released baseline version to compare against when publishing the selected services in this snapshot.'
const SNAPSHOT_CREATION_FAILED_TITLE = 'Snapshot creation failed'
const SNAPSHOT_CREATION_FAILED_MESSAGE = `The snapshot could not be started.\n${CHECK_AGENT_ACCESS_LINE}`

export const CreateSnapshotStep: FC = memo(() => {
  const {
    createSnapshotFormData: { name, baseline, serviceKeys, searchValue },
    isCreateSnapshotFormDataEmpty,
    setCreateSnapshotFormData,
  } = useCreateSnapshotFormData()
  const {
    snapshotPublications,
    isSnapshotCreationFailed,
    addSnapshotPublication,
    setSnapshotCreationFailed,
    resetSnapshotPublications,
  } = useSnapshotPublications()
  const createSnapshot = useCreateSnapshot({
    onCreated: snapshotPublication => {
      addSnapshotPublication(snapshotPublication)
      // The next snapshot starts from empty fields; the search stays
      setCreateSnapshotFormData(formData => ({ ...formData, name: '', baseline: '', serviceKeys: [] }))
    },
    onFailed: setSnapshotCreationFailed,
  })
  const isRunning = useIsCreateSnapshotStepRunning()
  const isPromoteVersionStepRunning = useIsPromoteVersionStepRunning()
  const snapshotNameOptions = useVersionOptions()
  const formId = useId()
  const baselineHintId = useId()

  // `serviceKeys` stays the same while "Snapshot Version" is empty, unlike `selectedServiceKeys`, so the errors of
  // "Baseline Version" do not change while the user edits the name
  const { services, areServicesLoading, options, problem } = useSnapshotBaseline(baseline, serviceKeys)

  const createdSnapshotVersions = snapshotPublications.map(({ name }) => name)
  const nameError = getSnapshotVersionError(name, baseline, createdSnapshotVersions)
  const canSplitByBaselineVersion = name !== '' && baseline !== ''

  const servicesOutsideSnapshots = useMemo(
    () => getServicesOutsideSnapshots(services, snapshotPublications),
    [services, snapshotPublications],
  )
  const baselineVersionSplit = useMemo(
    () => (canSplitByBaselineVersion ? splitByBaselineVersion(servicesOutsideSnapshots, baseline) : undefined),
    [canSplitByBaselineVersion, baseline, servicesOutsideSnapshots],
  )
  // A selected service that left "Matching Baseline Version" keeps its key in the form data and is not sent
  const selectedServiceKeys = useMemo(() => {
    if (!baselineVersionSplit) {
      return []
    }
    const matchingServiceKeys = new Set(baselineVersionSplit.matching.map(({ key }) => key))
    return serviceKeys.filter(key => matchingServiceKeys.has(key))
  }, [serviceKeys, baselineVersionSplit])

  const isCreateSnapshotEnabled = baselineVersionSplit !== undefined &&
    nameError === undefined &&
    !problem.isBlocking &&
    isNotEmpty(selectedServiceKeys) &&
    !isRunning

  // The reset clears the promoted versions too, and the outcome of a running promotion would then show nowhere
  const isEitherStepRunning = isRunning || isPromoteVersionStepRunning
  const isResetEnabled = (isNotEmpty(snapshotPublications) || !isCreateSnapshotFormDataEmpty) &&
    !isEitherStepRunning

  const handleNameInputChange = (_: SyntheticEvent, value: string): void =>
    setCreateSnapshotFormData(formData => ({ ...formData, name: value }))

  const handleBaselineChange = (_: SyntheticEvent, value: VersionKey | null): void =>
    setCreateSnapshotFormData(formData => ({ ...formData, baseline: value ?? '' }))

  // The sections are memoized, so the handler keeps its identity
  const handleSelect = useCallback(
    (selected: ServiceKey[]) => setCreateSnapshotFormData(formData => ({ ...formData, serviceKeys: selected })),
    [setCreateSnapshotFormData],
  )

  const handleSearchValueChange = (value: string): void =>
    setCreateSnapshotFormData(formData => ({ ...formData, searchValue: value }))

  const handleSubmit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault()
    createSnapshot({ name: name, baseline: baseline, serviceKeys: selectedServiceKeys })
  }

  if (isSnapshotCreationFailed) {
    return (
      <Placeholder
        variant={FAILED_PLACEHOLDER_VARIANT}
        title={SNAPSHOT_CREATION_FAILED_TITLE}
        message={SNAPSHOT_CREATION_FAILED_MESSAGE}
        action={
          <TryAgainButton
            disabled={isEitherStepRunning}
            onClick={resetSnapshotPublications}
            data-testid="RetrySnapshotCreationButton"
          />
        }
        data-testid="SnapshotCreationFailedState"
      />
    )
  }

  return (
    <>
      <StepToolbar>
        <StepToolbarFields id={formId} onSubmit={handleSubmit}>
          <VersionSelectorAutocomplete
            data-testid="SnapshotNameAutocomplete"
            freeSolo
            disabled={isRunning}
            // MUI counts an empty string as a value and would show the clear button in an empty field
            value={name || null}
            // A free-solo field keeps its text when the value is cleared, so the form data drives the text as well
            // and a created snapshot empties the field
            inputValue={name}
            options={snapshotNameOptions.filter(version => !createdSnapshotVersions.includes(version))}
            inputIndicator={nameError !== undefined && (
              <ErrorIndicator hasProblems tooltip={nameError} data-testid="SnapshotNameErrorIndicator" />
            )}
            renderOption={(props, snapshotName) => (
              <OptionItem key={snapshotName} props={props} title={snapshotName} />
            )}
            renderInput={(params) => (
              <OutlinedTextField
                {...params}
                required
                label="Snapshot Version"
                error={nameError !== undefined}
              />
            )}
            onInputChange={handleNameInputChange}
          />

          <VersionSelectorAutocomplete
            data-testid="BaselineAutocomplete"
            // The info icon stays in the field, so the clear button would make three icons with the magnifier. An
            // empty field shows no clear button anyway, and a literal `true` would not let the empty field take `null`.
            disableClearable={baseline !== ''}
            disabled={isRunning}
            value={baseline || null}
            options={options.versionKeys}
            getOptionLabel={getPreviousVersionOptionLabel}
            inputIndicator={<BaselineFieldIndicator problem={problem} descriptionId={baselineHintId} />}
            renderOption={(props, versionKey) => {
              const flags = options.flagsByVersionKey.get(versionKey)
              return (
                <OptionItem
                  key={versionKey}
                  props={props}
                  title={getPreviousVersionOptionLabel(versionKey)}
                  indicator={flags && (
                    <VersionErrorIndicator
                      app={agent}
                      versionKey={versionKey}
                      hasErrors={flags.hasErrors}
                      changelogHasErrors={flags.changelogHasErrors}
                      apiProcessorVersion={flags.apiProcessorVersion}
                      fontSize="extra-small"
                      showTooltip={false}
                    />
                  )}
                />
              )
            }}
            renderInput={(params) => (
              <OutlinedTextField
                {...params}
                required
                label="Baseline Version"
                error={problem.isBlocking}
                inputProps={{
                  ...params.inputProps,
                  'aria-describedby': problem.hasProblems ? undefined : baselineHintId,
                }}
              />
            )}
            onChange={handleBaselineChange}
          />
        </StepToolbarFields>

        <Button
          data-testid="ResetButton"
          disabled={!isResetEnabled}
          variant="outlined"
          onClick={resetSnapshotPublications}
        >
          Reset
        </Button>

        <Button
          data-testid="CreateSnapshotButton"
          type="submit"
          form={formId}
          variant="contained"
          disabled={!isCreateSnapshotEnabled}
        >
          Create Snapshot
        </Button>

        <StepToolbarSearch>
          <SearchBar value={searchValue} onValueChange={handleSearchValueChange} />
        </StepToolbarSearch>
      </StepToolbar>

      <CreateSnapshotStepSections
        services={services}
        servicesOutsideSnapshots={servicesOutsideSnapshots}
        areServicesLoading={areServicesLoading}
        baselineVersionSplit={baselineVersionSplit}
        baselineVersion={baseline}
        selectable={!isRunning}
        selected={selectedServiceKeys}
        onSelect={handleSelect}
        searchValue={searchValue}
      />
    </>
  )
})

CreateSnapshotStep.displayName = 'CreateSnapshotStep'

type BaselineFieldIndicatorProps = {
  problem: VersionProblemDetails
  descriptionId: string
}

// The error indicator takes the place of the info icon, so the text of the field keeps its width
const BaselineFieldIndicator: FC<BaselineFieldIndicatorProps> = memo<BaselineFieldIndicatorProps>(({
  problem,
  descriptionId,
}) => {
  // Every problem of a baseline version blocks it, so the tooltip asks for another version whatever the problem is
  if (problem.hasProblems) {
    return <VersionFieldErrorIndicator problem={problem} tooltip={problem.formHelperText} />
  }
  return (
    <InfoHint
      alwaysVisible
      tooltip={BASELINE_VERSION_TOOLTIP}
      descriptionId={descriptionId}
      data-testid="BaselineInfoHint"
    />
  )
})

BaselineFieldIndicator.displayName = 'BaselineFieldIndicator'
