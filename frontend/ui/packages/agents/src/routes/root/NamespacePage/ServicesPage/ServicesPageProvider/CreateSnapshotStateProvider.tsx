import isEqual from 'lodash-es/isEqual'
import {
  createContext,
  type Dispatch,
  type FC,
  memo,
  type PropsWithChildren,
  type SetStateAction,
  useCallback,
  useContext,
} from 'react'

import type { ServiceKey } from '@netcracker/qubership-apihub-ui-shared/entities/keys'

import type { PublishConfig } from '@agents/entities/publish-config'
import { useResetPromotedVersions } from './PromoteVersionStateProvider'
import { useWizardState } from './useWizardState'

export const CreateSnapshotStateProvider: FC<PropsWithChildren> = memo(({ children }) => {
  const [snapshotPublicationsState, setSnapshotPublicationsState] = useWizardState<SnapshotPublicationsState>(
    EMPTY_SNAPSHOT_PUBLICATIONS_STATE,
  )
  const [createSnapshotFormData, setCreateSnapshotFormData] = useWizardState<CreateSnapshotFormData>(
    EMPTY_CREATE_SNAPSHOT_FORM_DATA,
  )

  return (
    <SnapshotPublicationsStateContext.Provider value={snapshotPublicationsState}>
      <SetSnapshotPublicationsStateContext.Provider value={setSnapshotPublicationsState}>
        <CreateSnapshotFormDataContext.Provider value={createSnapshotFormData}>
          <SetCreateSnapshotFormDataContext.Provider value={setCreateSnapshotFormData}>
            {children}
          </SetCreateSnapshotFormDataContext.Provider>
        </CreateSnapshotFormDataContext.Provider>
      </SetSnapshotPublicationsStateContext.Provider>
    </SnapshotPublicationsStateContext.Provider>
  )
})

CreateSnapshotStateProvider.displayName = 'CreateSnapshotStateProvider'

export type CreateSnapshotPublicationOptions = {
  name: string
  baseline: string
  serviceKeys: ServiceKey[]
}

/** A snapshot created on Create Snapshot, with the publication that the backend started for it. */
export type SnapshotPublication = Readonly<
  & Pick<CreateSnapshotPublicationOptions, 'name' | 'baseline'>
  & { config: PublishConfig }
>

/** The fields of Create Snapshot that the user has not submitted yet. */
type CreateSnapshotFormData = Readonly<
  & CreateSnapshotPublicationOptions
  & { searchValue: string }
>

type SnapshotPublicationsState = Readonly<{
  snapshotPublications: ReadonlyArray<SnapshotPublication>
  isSnapshotCreationFailed: boolean
}>

const EMPTY_SNAPSHOT_PUBLICATIONS_STATE: SnapshotPublicationsState = {
  snapshotPublications: [],
  isSnapshotCreationFailed: false,
}

const EMPTY_CREATE_SNAPSHOT_FORM_DATA: CreateSnapshotFormData = {
  name: '',
  baseline: '',
  serviceKeys: [],
  searchValue: '',
}

const SnapshotPublicationsStateContext = createContext<SnapshotPublicationsState>()
const SetSnapshotPublicationsStateContext = createContext<Dispatch<SetStateAction<SnapshotPublicationsState>>>()
const CreateSnapshotFormDataContext = createContext<CreateSnapshotFormData>()
const SetCreateSnapshotFormDataContext = createContext<Dispatch<SetStateAction<CreateSnapshotFormData>>>()

type SnapshotPublicationsContext = {
  /** The snapshots created on Create Snapshot, in the order they were created. */
  snapshotPublications: ReadonlyArray<SnapshotPublication>
  isSnapshotCreationFailed: boolean
  addSnapshotPublication: (snapshotPublication: SnapshotPublication) => void
  setSnapshotCreationFailed: () => void
  /**
   * Clears the snapshots, the failed create request, the fields of Create Snapshot and Promote Version, the promoted
   * versions, and the failed promotion.
   */
  resetSnapshotPublications: () => void
}

export function useSnapshotPublications(): SnapshotPublicationsContext {
  const { snapshotPublications, isSnapshotCreationFailed } = useContext(SnapshotPublicationsStateContext)
  const setState = useContext(SetSnapshotPublicationsStateContext)
  const setFormData = useContext(SetCreateSnapshotFormDataContext)
  const resetPromotedVersions = useResetPromotedVersions()

  const addSnapshotPublication = (snapshotPublication: SnapshotPublication): void =>
    setState(state => ({ ...state, snapshotPublications: [...state.snapshotPublications, snapshotPublication] }))

  const setSnapshotCreationFailed = (): void => setState(state => ({ ...state, isSnapshotCreationFailed: true }))

  const resetSnapshotPublications = useCallback(() => {
    setState(EMPTY_SNAPSHOT_PUBLICATIONS_STATE)
    setFormData(EMPTY_CREATE_SNAPSHOT_FORM_DATA)
    resetPromotedVersions()
  }, [resetPromotedVersions, setFormData, setState])

  return {
    snapshotPublications,
    isSnapshotCreationFailed,
    addSnapshotPublication,
    setSnapshotCreationFailed,
    resetSnapshotPublications,
  }
}

type CreateSnapshotFormDataContext = {
  createSnapshotFormData: CreateSnapshotFormData
  isCreateSnapshotFormDataEmpty: boolean
  setCreateSnapshotFormData: Dispatch<SetStateAction<CreateSnapshotFormData>>
}

export function useCreateSnapshotFormData(): CreateSnapshotFormDataContext {
  const createSnapshotFormData = useContext(CreateSnapshotFormDataContext)

  return {
    createSnapshotFormData: createSnapshotFormData,
    isCreateSnapshotFormDataEmpty: isEqual(createSnapshotFormData, EMPTY_CREATE_SNAPSHOT_FORM_DATA),
    setCreateSnapshotFormData: useContext(SetCreateSnapshotFormDataContext),
  }
}
