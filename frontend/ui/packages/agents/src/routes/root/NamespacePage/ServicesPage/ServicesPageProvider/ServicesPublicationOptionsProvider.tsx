import type { Dispatch, FC, PropsWithChildren, SetStateAction } from 'react'
import { createContext, memo, useCallback, useContext, useState } from 'react'
import isEqual from 'lodash-es/isEqual'
import type { ServiceKey, VersionKey } from '@netcracker/qubership-apihub-ui-shared/entities/keys'
import type { PublishConfig } from '@agents/entities/publish-config'
import type { BwcStatus } from '../ServicesPageBody/PromoteVersionStep/servicesToPromote'
import type { VersionStatus } from '@netcracker/qubership-apihub-ui-shared/entities/version-status'

export const ServicesPublicationOptionsProvider: FC<PropsWithChildren> = memo(({ children }) => {
  const [snapshotPublicationsState, setSnapshotPublicationsState] = useState<SnapshotPublicationsState>(
    EMPTY_SNAPSHOT_PUBLICATIONS_STATE,
  )
  const [createSnapshotFormData, setCreateSnapshotFormData] = useState<CreateSnapshotFormData>(EMPTY_CREATE_SNAPSHOT_FORM_DATA)
  const [promotedVersionsState, setPromotedVersionsState] = useState<PromotedVersionsState>(
    EMPTY_PROMOTED_VERSIONS_STATE,
  )
  const [promoteVersionFormData, setPromoteVersionFormData] = useState<PromoteVersionFormData>(
    EMPTY_PROMOTE_VERSION_FORM_DATA,
  )

  return (
    <SnapshotPublicationsStateContext.Provider value={snapshotPublicationsState}>
      <SetSnapshotPublicationsStateContext.Provider value={setSnapshotPublicationsState}>
        <CreateSnapshotFormDataContext.Provider value={createSnapshotFormData}>
          <SetCreateSnapshotFormDataContext.Provider value={setCreateSnapshotFormData}>
            <PromotedVersionsStateContext.Provider value={promotedVersionsState}>
              <SetPromotedVersionsStateContext.Provider value={setPromotedVersionsState}>
                <PromoteVersionFormDataContext.Provider value={promoteVersionFormData}>
                  <SetPromoteVersionFormDataContext.Provider value={setPromoteVersionFormData}>
                    {children}
                  </SetPromoteVersionFormDataContext.Provider>
                </PromoteVersionFormDataContext.Provider>
              </SetPromotedVersionsStateContext.Provider>
            </PromotedVersionsStateContext.Provider>
          </SetCreateSnapshotFormDataContext.Provider>
        </CreateSnapshotFormDataContext.Provider>
      </SetSnapshotPublicationsStateContext.Provider>
    </SnapshotPublicationsStateContext.Provider>
  )
})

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
export type CreateSnapshotFormData = Readonly<
  & Pick<CreateSnapshotPublicationOptions, 'name' | 'baseline' | 'serviceKeys'>
  & { searchValue: string }
>

export type PromoteVersionFormData = Readonly<{
  status: VersionStatus | undefined
  version: VersionKey
  serviceKeys: ServiceKey[]
  searchValue: string
  bwcStatusFilter: BwcStatus | undefined
}>

/** The services promoted together by one click of "Promote Version", under one status and one version. */
export type PromotedVersion = Readonly<{
  version: VersionKey
  status: VersionStatus
  /** The selected services, also those whose promote request failed. */
  serviceKeys: ReadonlyArray<ServiceKey>
  /** The configs of the promote requests that succeeded, one per baseline version of their services. */
  configs: ReadonlyArray<PublishConfig>
}>

type SnapshotPublicationsState = Readonly<{
  snapshotPublications: ReadonlyArray<SnapshotPublication>
  isSnapshotCreationFailed: boolean
}>

type PromotedVersionsState = Readonly<{
  promotedVersions: ReadonlyArray<PromotedVersion>
  isPromotionFailed: boolean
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

const EMPTY_PROMOTE_VERSION_FORM_DATA: PromoteVersionFormData = {
  status: undefined,
  version: '',
  serviceKeys: [],
  searchValue: '',
  bwcStatusFilter: undefined,
}

const EMPTY_PROMOTED_VERSIONS_STATE: PromotedVersionsState = {
  promotedVersions: [],
  isPromotionFailed: false,
}

const SnapshotPublicationsStateContext = createContext<SnapshotPublicationsState>()
const SetSnapshotPublicationsStateContext = createContext<Dispatch<SetStateAction<SnapshotPublicationsState>>>()
const CreateSnapshotFormDataContext = createContext<CreateSnapshotFormData>()
const SetCreateSnapshotFormDataContext = createContext<Dispatch<SetStateAction<CreateSnapshotFormData>>>()
const PromoteVersionFormDataContext = createContext<PromoteVersionFormData>()
const SetPromoteVersionFormDataContext = createContext<Dispatch<SetStateAction<PromoteVersionFormData>>>()
const PromotedVersionsStateContext = createContext<PromotedVersionsState>()
const SetPromotedVersionsStateContext = createContext<Dispatch<SetStateAction<PromotedVersionsState>>>()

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

type PromoteVersionFormDataContext = {
  promoteVersionFormData: PromoteVersionFormData
  isPromoteVersionFormDataEmpty: boolean
  setPromoteVersionFormData: Dispatch<SetStateAction<PromoteVersionFormData>>
}

export function usePromoteVersionFormData(): PromoteVersionFormDataContext {
  const promoteVersionFormData = useContext(PromoteVersionFormDataContext)

  return {
    promoteVersionFormData: promoteVersionFormData,
    isPromoteVersionFormDataEmpty: isEqual(promoteVersionFormData, EMPTY_PROMOTE_VERSION_FORM_DATA),
    setPromoteVersionFormData: useContext(SetPromoteVersionFormDataContext),
  }
}

type ResetPromotedVersions = () => void

type PromotedVersionsContext = {
  /** The versions promoted on Promote Version, in the order they were promoted. */
  promotedVersions: ReadonlyArray<PromotedVersion>
  /** Set when every promote request of a click fails. */
  isPromotionFailed: boolean
  addPromotedVersion: (promotedVersion: PromotedVersion) => void
  setPromotionFailed: () => void
  /** Clears the promoted versions, the failed promotion, and the fields of Promote Version. */
  resetPromotedVersions: ResetPromotedVersions
}

export function usePromotedVersions(): PromotedVersionsContext {
  const { promotedVersions, isPromotionFailed } = useContext(PromotedVersionsStateContext)
  const setState = useContext(SetPromotedVersionsStateContext)
  const resetPromotedVersions = useResetPromotedVersions()

  const addPromotedVersion = (promotedVersion: PromotedVersion): void =>
    setState(state => ({ ...state, promotedVersions: [...state.promotedVersions, promotedVersion] }))

  const setPromotionFailed = (): void => setState(state => ({ ...state, isPromotionFailed: true }))

  return {
    promotedVersions: promotedVersions,
    isPromotionFailed: isPromotionFailed,
    addPromotedVersion: addPromotedVersion,
    setPromotionFailed: setPromotionFailed,
    resetPromotedVersions: resetPromotedVersions,
  }
}

function useResetPromotedVersions(): ResetPromotedVersions {
  const setPromotedVersionsState = useContext(SetPromotedVersionsStateContext)
  const setFormData = useContext(SetPromoteVersionFormDataContext)
  return useCallback<ResetPromotedVersions>(() => {
    setPromotedVersionsState(EMPTY_PROMOTED_VERSIONS_STATE)
    setFormData(EMPTY_PROMOTE_VERSION_FORM_DATA)
  }, [setFormData, setPromotedVersionsState])
}
