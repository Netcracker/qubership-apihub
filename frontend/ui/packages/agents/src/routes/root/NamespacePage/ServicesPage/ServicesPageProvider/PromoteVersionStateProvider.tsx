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

import type { ServiceKey, VersionKey } from '@netcracker/qubership-apihub-ui-shared/entities/keys'
import type { VersionStatus } from '@netcracker/qubership-apihub-ui-shared/entities/version-status'

import type { PublishConfig } from '@agents/entities/publish-config'
import type { BwcStatus } from '../ServicesPageBody/PromoteVersionStep/bwcStatuses'
import { useWizardState } from './useWizardState'

export const PromoteVersionStateProvider: FC<PropsWithChildren> = memo(({ children }) => {
  const [promotedVersionsState, setPromotedVersionsState] = useWizardState<PromotedVersionsState>(
    EMPTY_PROMOTED_VERSIONS_STATE,
  )
  const [promoteVersionFormData, setPromoteVersionFormData] = useWizardState<PromoteVersionFormData>(
    EMPTY_PROMOTE_VERSION_FORM_DATA,
  )

  return (
    <PromotedVersionsStateContext.Provider value={promotedVersionsState}>
      <SetPromotedVersionsStateContext.Provider value={setPromotedVersionsState}>
        <PromoteVersionFormDataContext.Provider value={promoteVersionFormData}>
          <SetPromoteVersionFormDataContext.Provider value={setPromoteVersionFormData}>
            {children}
          </SetPromoteVersionFormDataContext.Provider>
        </PromoteVersionFormDataContext.Provider>
      </SetPromotedVersionsStateContext.Provider>
    </PromotedVersionsStateContext.Provider>
  )
})

PromoteVersionStateProvider.displayName = 'PromoteVersionStateProvider'

type PromoteVersionFormData = Readonly<{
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

type PromotedVersionsState = Readonly<{
  promotedVersions: ReadonlyArray<PromotedVersion>
  isPromotionFailed: boolean
}>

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

const PromoteVersionFormDataContext = createContext<PromoteVersionFormData>()
const SetPromoteVersionFormDataContext = createContext<Dispatch<SetStateAction<PromoteVersionFormData>>>()
const PromotedVersionsStateContext = createContext<PromotedVersionsState>()
const SetPromotedVersionsStateContext = createContext<Dispatch<SetStateAction<PromotedVersionsState>>>()

type PromoteVersionFormDataContext = {
  promoteVersionFormData: PromoteVersionFormData
  setPromoteVersionFormData: Dispatch<SetStateAction<PromoteVersionFormData>>
}

export function usePromoteVersionFormData(): PromoteVersionFormDataContext {
  return {
    promoteVersionFormData: useContext(PromoteVersionFormDataContext),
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

/** Reads only setters, so a component that needs only the reset does not render on each change of Promote Version. */
export function useResetPromotedVersions(): ResetPromotedVersions {
  const setPromotedVersionsState = useContext(SetPromotedVersionsStateContext)
  const setFormData = useContext(SetPromoteVersionFormDataContext)
  return useCallback<ResetPromotedVersions>(() => {
    setPromotedVersionsState(EMPTY_PROMOTED_VERSIONS_STATE)
    setFormData(EMPTY_PROMOTE_VERSION_FORM_DATA)
  }, [setFormData, setPromotedVersionsState])
}
