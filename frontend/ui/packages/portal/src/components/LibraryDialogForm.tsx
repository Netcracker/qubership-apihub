import ErrorRoundedIcon from '@mui/icons-material/ErrorRounded'
import { Alert, MenuItem, styled, TextField, Typography } from '@mui/material'
import { type FC, useEffect, useRef } from 'react'
import { Controller, FormProvider, useForm } from 'react-hook-form'
import { Link } from 'react-router'

import {
  CatalogItemDialogForm,
  type CatalogItemDialogFormProps,
  type CatalogItemDialogFormValues,
} from '@netcracker/qubership-apihub-ui-shared/components/Forms/CatalogItemDialogForm'
import { type Package, PRIVATE_PACKAGE_ROLE } from '@netcracker/qubership-apihub-ui-shared/entities/packages'
import { HttpError } from '@netcracker/qubership-apihub-ui-shared/utils/responses'

import {
  LIBRARY_ERROR_MESSAGES,
  LibraryErrorCodes,
  LibraryLanguages,
  type MavenLibraryCreateDto,
} from '@portal/entities/libraries'
import { getLibraryPath } from '@portal/routes/root/LibraryPage/LibraryVersionPage/libraryVersion'
import { useLibraryRepositories } from '@portal/routes/root/useLibraryRepositories'

type LibraryDialogFormValues = CatalogItemDialogFormValues & Pick<MavenLibraryCreateDto, 'repository' | 'coordinates'>

type LibraryDialogErrorState = {
  coordinatesErrorMessage?: string
  repositoryErrorMessage?: string
  errorMessage?: string
  libraryId?: string
}

const LIBRARY_ERROR_FIELDS: ReadonlyMap<string, 'coordinates' | 'repository'> = new Map([
  [LibraryErrorCodes.ALREADY_EXISTS, 'coordinates'],
  [LibraryErrorCodes.INVALID_COORDINATES, 'coordinates'],
  [LibraryErrorCodes.REPOSITORY_NOT_CONFIGURED, 'repository'],
])

type LibraryDialogFormProps =
  & Omit<
    CatalogItemDialogFormProps,
    'onSubmit' | 'title' | 'showParent' | 'children' | 'formError' | 'submitError' | 'submitDisabled'
  >
  & {
    parentPackage: Package
    onSubmit: (value: MavenLibraryCreateDto) => void
    error?: Error | null
    onCoordinatesChange: () => void
  }

const MAVEN_FIELDS = [
  { name: 'repository', label: 'Maven Repository Name', testId: 'MavenRepositorySelect' },
  { name: 'coordinates.groupId', label: 'Maven GroupId', testId: 'MavenGroupIdTextField' },
  { name: 'coordinates.artifactId', label: 'Maven ArtifactId', testId: 'MavenArtifactIdTextField' },
] as const

export const LibraryDialogForm: FC<LibraryDialogFormProps> = ({
  parentPackage,
  onSubmit,
  error,
  onCoordinatesChange,
  submitText = 'Create',
  ...props
}) => {
  const { repositories, isLoading: areRepositoriesLoading, error: repositoriesError } = useLibraryRepositories()
  const repositoryInitialized = useRef(false)
  const form = useForm<LibraryDialogFormValues>({
    defaultValues: {
      name: '',
      alias: '',
      parentGroup: parentPackage.key,
      description: '',
      isPrivate: false,
      repository: '',
      coordinates: { groupId: '', artifactId: '' },
    },
    mode: 'onChange',
  })
  const { isValid } = form.formState
  const { coordinatesErrorMessage, repositoryErrorMessage, errorMessage, libraryId } = getLibraryDialogErrorState(error)
  const repositoriesUnavailable = areRepositoriesLoading || !!repositoriesError || !repositories.length
  const repositoryHelperText = repositoriesError?.message ?? repositoryErrorMessage ??
    (!areRepositoriesLoading && !repositories.length ? 'No repositories are configured in APIHUB.' : undefined)

  const { getValues, setValue } = form
  useEffect(() => {
    if (areRepositoriesLoading || repositoriesError || repositoryInitialized.current) {
      return
    }
    repositoryInitialized.current = true
    if (repositories.length === 1 && !getValues('repository')) {
      setValue('repository', repositories[0].repository, { shouldValidate: true })
    }
  }, [repositories, areRepositoriesLoading, repositoriesError, getValues, setValue])

  return (
    <FormProvider {...form}>
      <CatalogItemDialogForm
        {...props}
        title="Create Library"
        parentPackage={parentPackage}
        onSubmit={form.handleSubmit(value => {
          if (repositoriesUnavailable) {
            return
          }
          onSubmit({
            alias: value.alias,
            name: value.name.trim(),
            language: LibraryLanguages.JAVA,
            parentPackageId: value.parentGroup,
            description: value.description,
            // Omitted means "viewer".
            defaultRole: value.isPrivate ? PRIVATE_PACKAGE_ROLE : undefined,
            repository: value.repository.trim(),
            coordinates: {
              groupId: value.coordinates.groupId.trim(),
              artifactId: value.coordinates.artifactId.trim(),
            },
          })
        })}
        submitText={submitText}
        submitDisabled={repositoriesUnavailable || !isValid || !!coordinatesErrorMessage || !!repositoryErrorMessage}
        formError={errorMessage && (
          <CoordinatesError severity="error" icon={<ErrorRoundedIcon />}>
            {libraryId
              ? (
                <>
                  Duplicate Maven coordinates. Library{' '}
                  <Link
                    to={getLibraryPath(libraryId)}
                    data-testid="ExistingLibraryLink"
                  >
                    {libraryId}
                  </Link>{' '}
                  already has this repository name and Maven GA. Use it to publish versions, or change the coordinates.
                </>
              )
              : errorMessage}
          </CoordinatesError>
        )}
      >
        <CoordinatesHeading variant="h3">Maven Coordinates</CoordinatesHeading>
        {MAVEN_FIELDS.map(({ name, label, testId }) => {
          const isRepository = name === 'repository'
          const fieldServerError = isRepository ? repositoryErrorMessage : coordinatesErrorMessage
          return (
            <Controller
              key={name}
              name={name}
              control={form.control}
              rules={{ validate: value => !!value.trim() || 'This field is required.' }}
              render={({ field, fieldState }) => (
                <TextField
                  {...field}
                  select={isRepository}
                  required
                  label={label}
                  disabled={isRepository && repositoriesUnavailable}
                  onChange={event => {
                    field.onChange(event)
                    if (!repositoryErrorMessage || isRepository) {
                      onCoordinatesChange()
                    }
                  }}
                  error={!!fieldState.error || !!fieldServerError || isRepository && !!repositoriesError}
                  helperText={isRepository
                    ? repositoryHelperText ?? fieldState.error?.message
                    : fieldState.error?.message}
                  data-testid={testId}
                >
                  {isRepository &&
                    repositories.map(({ repository, registryId, registryName }) => (
                      <MenuItem key={`${registryId}/${repository}`} value={repository}>
                        {repository} ({registryName})
                      </MenuItem>
                    ))}
                </TextField>
              )}
            />
          )
        })}
      </CatalogItemDialogForm>
    </FormProvider>
  )
}
LibraryDialogForm.displayName = 'LibraryDialogForm'

const CoordinatesHeading = styled(Typography)(({ theme }) => ({
  display: 'flex',
  gap: theme.spacing(1),
  paddingTop: theme.spacing(2),
  paddingBottom: theme.spacing(1),
}))

const CoordinatesError = styled(Alert)(({ theme }) => ({
  color: theme.palette.common.black,
  backgroundColor: theme.palette.error.light,
  marginTop: theme.spacing(1),
  marginBottom: theme.spacing(1),
  '& .MuiAlert-icon': { color: theme.palette.error.main },
}))

export function getLibraryDialogErrorState(error?: Error | null): LibraryDialogErrorState {
  if (!(error instanceof HttpError) || !LIBRARY_ERROR_FIELDS.has(error.code)) {
    return { errorMessage: error?.message }
  }
  const message = LIBRARY_ERROR_MESSAGES.get(error.code)
  if (LIBRARY_ERROR_FIELDS.get(error.code) === 'repository') {
    return { repositoryErrorMessage: message }
  }
  return {
    coordinatesErrorMessage: message,
    errorMessage: message,
    libraryId: error.code === LibraryErrorCodes.ALREADY_EXISTS ? error.params?.libraryId : undefined,
  }
}
