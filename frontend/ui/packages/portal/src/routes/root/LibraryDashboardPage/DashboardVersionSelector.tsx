import KeyboardArrowDownOutlinedIcon from '@mui/icons-material/KeyboardArrowDownOutlined'
import { Button, Menu, MenuItem, styled, Typography } from '@mui/material'
import { type FC, useState } from 'react'
import { Link } from 'react-router'

import { VersionTitle } from '@netcracker/qubership-apihub-ui-shared/components/Titles/VersionTitle'

import { getCatalogError } from '../catalog/catalogErrors'
import { useDashboardVersions } from './api/useDashboardVersions'
import { getDashboardPath, parseDashboardVersion } from './dashboardPaths'

export const DashboardVersionSelector: FC<{ id: string; pin: string }> = ({ id, pin }) => {
  const [anchor, setAnchor] = useState<{ element: HTMLElement; history: boolean }>()
  const parsed = parseDashboardVersion(pin)
  const history = !!anchor?.history
  const { data, error, isInitialLoading } = useDashboardVersions(
    anchor ? id : '',
    history ? { name: parsed?.name } : {},
  )
  return (
    <>
      <Typography variant="subtitle3" sx={{ ml: 2 }}>Version</Typography>
      <SelectorButton
        aria-label="Select dashboard version"
        aria-haspopup="menu"
        aria-expanded={!!anchor && !history}
        endIcon={<KeyboardArrowDownOutlinedIcon />}
        onClick={event => setAnchor({ element: event.currentTarget, history: false })}
      >
        <VersionTitle version={parsed?.name ?? pin} revision={undefined} latestRevision />
      </SelectorButton>
      {parsed?.revision !== undefined && (
        <SelectorButton
          aria-label="Select dashboard revision"
          aria-haspopup="menu"
          aria-expanded={history}
          endIcon={<KeyboardArrowDownOutlinedIcon />}
          onClick={event => setAnchor({ element: event.currentTarget, history: true })}
        >
          Revision {parsed.revision}
        </SelectorButton>
      )}
      <Menu anchorEl={anchor?.element} open={!!anchor} onClose={() => setAnchor(undefined)}>
        {error && <MenuItem disabled>{getCatalogError(error)}</MenuItem>}
        {!error && !data?.length && <MenuItem disabled>{isInitialLoading ? 'Loading…' : 'No versions'}</MenuItem>}
        {data?.map(item => (
          <MenuItem
            component={Link}
            key={item.version}
            to={getDashboardPath(id, item.version)}
            selected={history ? item.version === pin : parseDashboardVersion(item.version)?.name === parsed?.name}
            onClick={() => setAnchor(undefined)}
          >
            {history ? item.version : parseDashboardVersion(item.version)?.name ?? item.version}
          </MenuItem>
        ))}
      </Menu>
    </>
  )
}
DashboardVersionSelector.displayName = 'DashboardVersionSelector'
const SelectorButton = styled(Button)(({ theme }) => ({
  whiteSpace: 'nowrap',
  flexShrink: 0,
  minWidth: 0,
  paddingInline: theme.spacing(1),
  '& .MuiTypography-root': { maxWidth: '20vw', textOverflow: 'ellipsis', overflow: 'hidden' },
}))
