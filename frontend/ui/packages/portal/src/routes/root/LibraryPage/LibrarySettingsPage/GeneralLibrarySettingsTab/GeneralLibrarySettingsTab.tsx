import { type FC, memo, useState } from 'react'

import type { LibrarySettingsTabProps } from '../library-settings'
import { GeneralLibrarySettingsTabEditor } from './GeneralLibrarySettingsTabEditor'
import { GeneralLibrarySettingsTabViewer } from './GeneralLibrarySettingsTabViewer'

export const GeneralLibrarySettingsTab: FC<LibrarySettingsTabProps> = memo<LibrarySettingsTabProps>(
  ({ library }) => {
    const [editable, setEditable] = useState(false)

    return (
      editable
        ? <GeneralLibrarySettingsTabEditor library={library} onCancel={() => setEditable(false)} />
        : <GeneralLibrarySettingsTabViewer library={library} onEdit={() => setEditable(true)} />
    )
  },
)
GeneralLibrarySettingsTab.displayName = 'GeneralLibrarySettingsTab'
