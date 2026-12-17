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
  const [promotedVersions, setPromotedVersions] = useState<ReadonlyArray<PromotedVersion>>(EMPTY_PROMOTED_VERSIONS)
  const [promoteVersionFormData, setPromoteVersionFormData] = useState<PromoteVersionFormData>(
    EMPTY_PROMOTE_VERSION_FORM_DATA,
  )

  return (
    <SnapshotPublicationsStateContext.Provider value={snapshotPublicationsState}>
      <SetSnapshotPublicationsStateContext.Provider value={setSnapshotPublicationsState}>
        <CreateSnapshotFormDataContext.Provider value={createSnapshotFormData}>
          <SetCreateSnapshotFormDataContext.Provider value={setCreateSnapshotFormData}>
            <PromotedVersionsContext.Provider value={promotedVersions}>
              <SetPromotedVersionsContext.Provider value={setPromotedVersions}>
                <PromoteVersionFormDataContext.Provider value={promoteVersionFormData}>
                  <SetPromoteVersionFormDataContext.Provider value={setPromoteVersionFormData}>
                    {children}
                  </SetPromoteVersionFormDataContext.Provider>
                </PromoteVersionFormDataContext.Provider>
              </SetPromotedVersionsContext.Provider>
            </PromotedVersionsContext.Provider>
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
  failedCreateSnapshotOptions?: CreateSnapshotPublicationOptions
}>

const EMPTY_SNAPSHOT_PUBLICATIONS_STATE: SnapshotPublicationsState = {
  snapshotPublications: [],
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

const EMPTY_PROMOTED_VERSIONS: ReadonlyArray<PromotedVersion> = []

const SnapshotPublicationsStateContext = createContext<SnapshotPublicationsState>()
const SetSnapshotPublicationsStateContext = createContext<Dispatch<SetStateAction<SnapshotPublicationsState>>>()
const CreateSnapshotFormDataContext = createContext<CreateSnapshotFormData>()
const SetCreateSnapshotFormDataContext = createContext<Dispatch<SetStateAction<CreateSnapshotFormData>>>()
const PromoteVersionFormDataContext = createContext<PromoteVersionFormData>()
const SetPromoteVersionFormDataContext = createContext<Dispatch<SetStateAction<PromoteVersionFormData>>>()
const PromotedVersionsContext = createContext<ReadonlyArray<PromotedVersion>>()
const SetPromotedVersionsContext = createContext<Dispatch<SetStateAction<ReadonlyArray<PromotedVersion>>>>()

type SnapshotPublicationsContext = {
  /** The snapshots created on Create Snapshot, in the order they were created. */
  snapshotPublications: ReadonlyArray<SnapshotPublication>
  failedCreateSnapshotOptions: CreateSnapshotPublicationOptions | undefined
  /** Adds a created snapshot; the last create request then no longer counts as failed. */
  addSnapshotPublication: (snapshotPublication: SnapshotPublication) => void
  setFailedCreateSnapshotOptions: (options: CreateSnapshotPublicationOptions) => void
  /**
   * Clears the snapshots, the failed create request, the fields of Create Snapshot and Promote Version, and the
   * promoted versions.
   */
  resetSnapshotPublications: () => void
}

export function useSnapshotPublications(): SnapshotPublicationsContext {
  const { snapshotPublications, failedCreateSnapshotOptions } = useContext(SnapshotPublicationsStateContext)
  const setState = useContext(SetSnapshotPublicationsStateContext)
  const setFormData = useContext(SetCreateSnapshotFormDataContext)
  const resetPromotedVersions = useResetPromotedVersions()

  const addSnapshotPublication = (snapshotPublication: SnapshotPublication): void =>
    setState(state => ({ snapshotPublications: [...state.snapshotPublications, snapshotPublication] }))

  const setFailedCreateSnapshotOptions = (options: CreateSnapshotPublicationOptions): void =>
    setState(state => ({ ...state, failedCreateSnapshotOptions: options }))

  const resetSnapshotPublications = useCallback(() => {
    setState(EMPTY_SNAPSHOT_PUBLICATIONS_STATE)
    setFormData(EMPTY_CREATE_SNAPSHOT_FORM_DATA)
    resetPromotedVersions()
  }, [resetPromotedVersions, setFormData, setState])

  return {
    snapshotPublications,
    failedCreateSnapshotOptions,
    addSnapshotPublication,
    setFailedCreateSnapshotOptions,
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
  addPromotedVersion: (promotedVersion: PromotedVersion) => void
  /** Clears the promoted versions and the fields of Promote Version. */
  resetPromotedVersions: ResetPromotedVersions
}

export function usePromotedVersions(): PromotedVersionsContext {
  const setPromotedVersions = useContext(SetPromotedVersionsContext)
  const resetPromotedVersions = useResetPromotedVersions()
  const addPromotedVersion = (promotedVersion: PromotedVersion): void =>
    setPromotedVersions(promotedVersions => [...promotedVersions, promotedVersion])

  return {
    promotedVersions: useContext(PromotedVersionsContext),
    addPromotedVersion: addPromotedVersion,
    resetPromotedVersions: resetPromotedVersions,
  }
}

function useResetPromotedVersions(): ResetPromotedVersions {
  const setPromotedVersions = useContext(SetPromotedVersionsContext)
  const setFormData = useContext(SetPromoteVersionFormDataContext)
  return useCallback<ResetPromotedVersions>(() => {
    setPromotedVersions(EMPTY_PROMOTED_VERSIONS)
    setFormData(EMPTY_PROMOTE_VERSION_FORM_DATA)
  }, [setFormData, setPromotedVersions])
}
