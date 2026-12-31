import KeyboardArrowLeftIcon from '@mui/icons-material/KeyboardArrowLeft'
import KeyboardArrowRightIcon from '@mui/icons-material/KeyboardArrowRight'
import { Box, Button, styled } from '@mui/material'
import { type FC, memo } from 'react'

import { COMPLETE_STEP_STATUS } from './ServicesPageProvider/servicesSteps'
import { useOpenStep, useStartStepsOver, useSteps } from './ServicesPageProvider/ServicesStepsProvider'
import { useOpenableSteps } from './useOpenableSteps'

export const ServicesPageFooter: FC = memo(() => {
  const steps = useSteps()
  const openStep = useOpenStep()
  const startStepsOver = useStartStepsOver()
  const openableSteps = useOpenableSteps()

  const activeStepIndex = steps.findIndex(({ active }) => active)
  const isFirstStep = activeStepIndex === 0
  const isLastStep = activeStepIndex === steps.length - 1
  // Finish clears the promoted versions, so it waits until no promotion is running
  const isFinishEnabled = steps[activeStepIndex].status === COMPLETE_STEP_STATUS

  const handleBackClick = (): void => openStep(steps[activeStepIndex - 1].key)
  const handleNextClick = (): void => openStep(steps[activeStepIndex + 1].key)

  return (
    <Footer>
      {!isFirstStep && (
        <BackButton data-testid="BackButton" variant="outlined" onClick={handleBackClick}>
          <KeyboardArrowLeftIcon fontSize="small" />
          Back
        </BackButton>
      )}
      {isLastStep
        ? (
          <Button data-testid="FinishButton" variant="contained" disabled={!isFinishEnabled} onClick={startStepsOver}>
            Finish
          </Button>
        )
        : (
          <NextButton
            data-testid="NextButton"
            variant="contained"
            disabled={!openableSteps[activeStepIndex + 1]}
            onClick={handleNextClick}
          >
            Next
            <KeyboardArrowRightIcon fontSize="small" />
          </NextButton>
        )}
    </Footer>
  )
})

ServicesPageFooter.displayName = 'ServicesPageFooter'

// The card body has no bottom padding, so the footer keeps the buttons off the edge of the card
const Footer = styled(Box)(({ theme }) => ({
  display: 'flex',
  justifyContent: 'flex-end',
  gap: theme.spacing(1),
  paddingTop: theme.spacing(2),
  paddingBottom: theme.spacing(3),
}))

// The arrows are children rather than startIcon and endIcon, which a small Button makes 18 px with an 8 px gap; the
// arrow side has less padding, since the arrow shape leaves room of its own
const BackButton = styled(Button)(({ theme }) => ({
  paddingLeft: theme.spacing(1.5),
}))

const NextButton = styled(Button)(({ theme }) => ({
  paddingRight: theme.spacing(1.5),
}))
