import type { FC, ReactNode } from 'react'
import * as React from 'react'
import { memo, useCallback, useMemo } from 'react'
import Box from '@mui/material/Box'
import List from '@mui/material/List'
import { Tooltip } from '@mui/material'
import ListItem from '@mui/material/ListItem'
import ListItemButton from '@mui/material/ListItemButton'
import ListItemIcon from '@mui/material/ListItemIcon'
import type { CSSObject, Theme } from '@mui/material/styles'
import { styled } from '@mui/material/styles'
import Typography, { type TypographyProps } from '@mui/material/Typography'
import MuiDrawer from '@mui/material/Drawer'
import { KeyboardDoubleArrowLeftIcon } from '../icons/KeyboardDoubleArrowLeftIcon'
import { KeyboardDoubleArrowRightIcon } from '../icons/KeyboardDoubleArrowRightIcon'
import type { SxProps } from '@mui/system'
import type { Pixel } from '../utils/types'

// Expand/Collapse Sidebar Button
export const TOGGLE_SIDEBAR_BUTTON = 'toggle-sidebar'

export type SidebarMenu = {
  id: string
  route?: string
  title: string
  icon?: ReactNode
  disabled?: boolean
  tooltip?: string
  'data-testid': string
}

export type NavigationMenuProps = {
  open: boolean
  setOpen: (value: boolean) => void
  activeItem: string
  sidebarMenuItems: SidebarMenu[]
  onSelectItem: (newActiveItemId: string) => void
  sidebarServiceMenuItems?: SidebarMenu[]
}

export const NavigationMenu: FC<NavigationMenuProps> = memo<NavigationMenuProps>(({
  open,
  setOpen,
  activeItem,
  sidebarMenuItems,
  sidebarServiceMenuItems,
  onSelectItem,
}) => {

  const handleDrawerToggle = useCallback((): void => {
    setOpen(!open)
  }, [open, setOpen])

  const onClickItem = useCallback((itemId: string) => {
    if (itemId === TOGGLE_SIDEBAR_BUTTON) {
      handleDrawerToggle()
    } else {
      onSelectItem(itemId)
    }
  }, [handleDrawerToggle, onSelectItem])

  const serviceItems: SidebarMenu[] = useMemo(() => [
    ...(sidebarServiceMenuItems ?? []),
    {
      id: TOGGLE_SIDEBAR_BUTTON,
      title: open ? 'Collapse' : 'Expand',
      tooltip: open ? '' : 'Expand',
      icon: (
        open
          ? <KeyboardDoubleArrowLeftIcon size={TOGGLE_ICON_SIZE}/>
          : <KeyboardDoubleArrowRightIcon size={TOGGLE_ICON_SIZE}/>
      ),
      'data-testid': open ? 'CollapseButton' : 'ExpandButton',
    },
  ], [open, sidebarServiceMenuItems])

  return (
    <Box
      height="100%"
      display="grid"
      sx={{ backgroundColor: '#F5F5FA' }}
      borderRadius="10px 0 0 0"
    >
      <Drawer
        variant="permanent"
        open={open}
        sx={{
          borderRadius: '10px 0 0 0',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
        }}
      >
        <List sx={{ flex: '1 1 0', height: 'auto' }}>
          {sidebarMenuItems.map(menuItem => {
            const { id, route, title, disabled, tooltip, icon, 'data-testid': dataTestId } = menuItem
            return (
              <Tooltip key={`tooltip-${id}`} title={tooltip} disableHoverListener={open && !disabled} placement="right">
                <ListItem key={id} disablePadding sx={{ display: 'block' }}>
                  <ListItemButton
                    sx={LIST_ITEM_BUTTON_STYLE(activeItem, id)}
                    onClick={() => onClickItem(route ?? id)}
                    disabled={disabled}
                    data-testid={dataTestId}
                  >
                    <ListItemIcon sx={LIST_ITEM_ICON_STYLE}>
                      {icon}
                    </ListItemIcon>
                    {open && <Typography component="span" variant={getListItemTextVariant(id)} color="inherit" noWrap>{title}</Typography>}
                  </ListItemButton>
                </ListItem>
              </Tooltip>
            )
          })}
        </List>
        <List sx={{ flexShrink: 0, height: 'auto', pb: 2 }}>
          {serviceItems.map(menuItem => {
            const { id, route, title, disabled, tooltip, icon, 'data-testid': dataTestId } = menuItem
            return (
              <Tooltip key={`tooltip-${id}`} title={tooltip} disableHoverListener={open && !disabled} placement="right">
                <ListItem key={id} disablePadding sx={{ display: 'block' }}>
                  <ListItemButton
                    sx={LIST_ITEM_BUTTON_STYLE(activeItem, id)}
                    onClick={() => onClickItem(route ?? id)}
                    disabled={disabled}
                    data-testid={dataTestId}
                  >
                    <ListItemIcon sx={LIST_ITEM_ICON_STYLE}>
                      {icon}
                    </ListItemIcon>
                    {open && <Typography component="span" variant={getListItemTextVariant(id)} color="inherit" noWrap>{title}</Typography>}
                  </ListItemButton>
                </ListItem>
              </Tooltip>
            )
          })}
        </List>
      </Drawer>
    </Box>
  )
})

export const DRAWER_WIDTH: Pixel = 178
export const COLLAPSED_DRAWER_WIDTH: Pixel = 50

const TOGGLE_ICON_SIZE: Pixel = 12

const openedMixin = (theme: Theme): CSSObject => ({
  width: DRAWER_WIDTH,
  transition: theme.transitions.create('width', {
    easing: theme.transitions.easing.sharp,
    duration: theme.transitions.duration.enteringScreen,
  }),
  position: 'relative',
  backgroundColor: '#F5F5FA',
  overflowX: 'hidden',
  border: 'none',
})

const closedMixin = (theme: Theme): CSSObject => ({
  transition: theme.transitions.create('width', {
    easing: theme.transitions.easing.sharp,
    duration: theme.transitions.duration.leavingScreen,
  }),
  overflowX: 'hidden',
  border: 'none',
  position: 'relative',
  backgroundColor: '#F5F5FA',
  width: COLLAPSED_DRAWER_WIDTH,
})

const Drawer = styled(MuiDrawer, { shouldForwardProp: (prop) => prop !== 'open' })(
  ({ theme, open }) => ({
    width: DRAWER_WIDTH,
    flexShrink: 0,
    whiteSpace: 'nowrap',
    boxSizing: 'border-box',
    ...(open && {
      ...openedMixin(theme),
      '& .MuiDrawer-paper': openedMixin(theme),
    }),
    ...(!open && {
      ...closedMixin(theme),
      '& .MuiDrawer-paper': closedMixin(theme),
    }),
  }),
)

const LIST_ITEM_BUTTON_STYLE = (activeItem: string, id: string): SxProps => ({
  height: id === TOGGLE_SIDEBAR_BUTTON ? 32 : 44,
  display: 'flex',
  flexDirection: 'row',
  alignItems: 'center',
  gap: id === TOGGLE_SIDEBAR_BUTTON ? 0.5 : 1,
  color: id === TOGGLE_SIDEBAR_BUTTON ? 'primary.main' : 'common.black',
  backgroundColor: activeItem === id ? '#FFFFFF' : 'transparent',
})

const LIST_ITEM_ICON_STYLE = {
  width: 20,
  minWidth: 0,
  mt: 0,
  justifyContent: 'center',
}

function getListItemTextVariant(id: string): TypographyProps['variant'] {
  return id === TOGGLE_SIDEBAR_BUTTON ? 'subtitle4' : 'subtitle2'
}
