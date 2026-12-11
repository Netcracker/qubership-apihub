import Box from '@mui/material/Box'
import Checkbox from '@mui/material/Checkbox'
import FormControlLabel from '@mui/material/FormControlLabel'
import { styled } from '@mui/material/styles'
import Typography from '@mui/material/Typography'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { type FC, Fragment } from 'react'

import { whiteBackground } from './commons/decorators'

type CheckboxState = {
  title: string
  checked?: boolean
  indeterminate?: boolean
}

type CheckboxRow = {
  title: string
  disabled: boolean
}

const STATES: readonly CheckboxState[] = [
  { title: 'Unchecked' },
  { title: 'Checked', checked: true },
  { title: 'Indeterminate', indeterminate: true },
]
const ROWS: readonly CheckboxRow[] = [
  { title: 'Enabled', disabled: false },
  { title: 'Disabled', disabled: true },
]

const meta: Meta<typeof Checkbox> = {
  title: 'Inputs/Checkbox',
  component: Checkbox,
  parameters: {
    layout: 'centered',
  },
  decorators: [whiteBackground],
}

export default meta

type Story = StoryObj<typeof meta>

export const Default: Story = {
  render: () => <CheckboxMatrix />,
}

export const WithLabel: Story = {
  render: () => <CheckboxMatrix label="Label" />,
}

const CheckboxMatrix: FC<{ label?: string }> = ({ label }) => (
  <MatrixGrid>
    <span />
    {STATES.map(({ title }) => <Typography key={title} variant="subtitle2">{title}</Typography>)}
    {ROWS.map(({ title: rowTitle, disabled }) => (
      <Fragment key={rowTitle}>
        <Typography variant="subtitle2">{rowTitle}</Typography>
        {STATES.map(({ title, checked, indeterminate }) => {
          const checkbox = (
            <Checkbox
              defaultChecked={checked}
              indeterminate={indeterminate}
              disabled={disabled}
              inputProps={label ? undefined : { 'aria-label': `${title}, ${rowTitle}` }}
            />
          )
          return (
            <div key={title}>
              {label ? <FormControlLabel control={checkbox} label={label} /> : checkbox}
            </div>
          )
        })}
      </Fragment>
    ))}
  </MatrixGrid>
)

const MatrixGrid = styled(Box)(({ theme }) => ({
  display: 'grid',
  gridTemplateColumns: `repeat(${STATES.length + 1}, 120px)`,
  alignItems: 'center',
  gap: theme.spacing(2),
}))
