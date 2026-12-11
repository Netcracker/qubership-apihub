import ToggleButton from '@mui/material/ToggleButton'
import Typography from '@mui/material/Typography'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { type FC, useState } from 'react'

import { whiteBackground } from '../../stories/commons/decorators'
import { CustomToggleButtonGroup } from './CustomToggleButtonGroup'

const OPTIONS = ['First', 'Second', 'Third'] as const
const [FIRST_OPTION, SECOND_OPTION, THIRD_OPTION] = OPTIONS

type Option = typeof OPTIONS[number]

const meta: Meta<typeof CustomToggleButtonGroup> = {
  title: 'Buttons/Custom Toggle Button Group',
  component: CustomToggleButtonGroup,
  parameters: {
    layout: 'centered',
  },
  decorators: [whiteBackground],
}

export default meta

type Story = StoryObj<typeof meta>

export const SingleChoice: Story = {
  render: () => <SingleChoiceDemo />,
}

export const MultipleChoice: Story = {
  render: () => <MultipleChoiceDemo />,
}

export const WithDisabledButton: Story = {
  render: () => <SingleChoiceDemo disabledOption={THIRD_OPTION} />,
}

export const ReadOnly: Story = {
  render: () => (
    <CustomToggleButtonGroup value={[]}>
      {renderButtons()}
    </CustomToggleButtonGroup>
  ),
}

const SingleChoiceDemo: FC<{ disabledOption?: Option }> = ({ disabledOption }) => {
  const [value, setValue] = useState<Option | null>(FIRST_OPTION)

  return (
    <CustomToggleButtonGroup exclusive value={value} onClick={setValue}>
      {renderButtons(disabledOption)}
    </CustomToggleButtonGroup>
  )
}

const MultipleChoiceDemo: FC = () => {
  const [value, setValue] = useState<Option[]>([FIRST_OPTION, SECOND_OPTION])

  return (
    <CustomToggleButtonGroup value={value} onClick={setValue}>
      {renderButtons()}
    </CustomToggleButtonGroup>
  )
}

// The group passes its value and its styles only to its direct children, so this is a function and not a component
function renderButtons(disabledOption?: Option): JSX.Element[] {
  return OPTIONS.map(option => (
    <ToggleButton key={option} value={option} disabled={option === disabledOption}>
      <Typography variant="body2">{option}</Typography>
    </ToggleButton>
  ))
}
