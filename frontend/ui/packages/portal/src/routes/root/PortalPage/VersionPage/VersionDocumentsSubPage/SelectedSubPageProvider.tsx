import { createContext, type FC, type PropsWithChildren, useCallback, useContext } from 'react'

import { useSearchParam } from '@netcracker/qubership-apihub-ui-shared/hooks/searchparams/useSearchParam'
import { useSetSearchParams } from '@netcracker/qubership-apihub-ui-shared/hooks/searchparams/useSetSearchParams'
import { MODE_SEARCH_PARAM } from '@netcracker/qubership-apihub-ui-shared/utils/search-params'

import { type DocumentsTabSubPageKey, OPERATIONS_SUB_PAGE, OVERVIEW_SUB_PAGE } from '../OpenApiViewer/OpenApiViewer'

type SetSelectedSubPage = (value: DocumentsTabSubPageKey) => void

const SelectedSubPageContext = createContext<DocumentsTabSubPageKey>()
const SetSelectedSubPageContext = createContext<SetSelectedSubPage>()

export function useSelectedSubPage(): DocumentsTabSubPageKey {
  return useContext(SelectedSubPageContext)
}

export function useSetSelectedSubPage(): SetSelectedSubPage {
  return useContext(SetSelectedSubPageContext)
}

export const SelectedSubPageProvider: FC<PropsWithChildren> = ({ children }) => {
  const mode = useSearchParam(MODE_SEARCH_PARAM)
  const selectedSubPage = mode === OPERATIONS_SUB_PAGE ? OPERATIONS_SUB_PAGE : OVERVIEW_SUB_PAGE
  const setSearchParams = useSetSearchParams()
  const setSelectedSubPage = useCallback<SetSelectedSubPage>((value) => {
    setSearchParams({ [MODE_SEARCH_PARAM]: value === OVERVIEW_SUB_PAGE ? '' : value }, { replace: true })
  }, [setSearchParams])

  return (
    <SelectedSubPageContext.Provider value={selectedSubPage}>
      <SetSelectedSubPageContext.Provider value={setSelectedSubPage}>
        {children}
      </SetSelectedSubPageContext.Provider>
    </SelectedSubPageContext.Provider>
  )
}

SelectedSubPageProvider.displayName = 'SelectedSubPageProvider'
