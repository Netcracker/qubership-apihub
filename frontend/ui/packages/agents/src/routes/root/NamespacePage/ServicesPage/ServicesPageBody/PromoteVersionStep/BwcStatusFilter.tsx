import { Box, styled, ToggleButton, Typography } from '@mui/material'
import type { FC } from 'react'

import { CustomToggleButtonGroup } from '@netcracker/qubership-apihub-ui-shared/components/Buttons/CustomToggleButtonGroup'

import { BWC_STATUS_FILTER_ICONS } from '../bwcStatusIcons'
import { BWC_STATUS_MESSAGES } from '../validationMessages'
import { BWC_STATUSES, type BwcStatus, type BwcStatusCounts } from './servicesToPromote'

type BwcStatusFilterProps = {
  counts: BwcStatusCounts
  value: BwcStatus | undefined
  onChange: (value: BwcStatus | undefined) => void
}

export const BwcStatusFilter: FC<BwcStatusFilterProps> = ({ counts, value, onChange }) => {
  const handleClick = (bwcStatus: BwcStatus | null): void => onChange(bwcStatus ?? undefined)

  return (
    <CustomToggleButtonGroup exclusive value={value ?? null} onClick={handleClick}>
      {BWC_STATUSES.map(bwcStatus => (
        <ToggleButton
          key={bwcStatus}
          value={bwcStatus}
          disabled={counts[bwcStatus] === 0}
          aria-label={`${BWC_STATUS_MESSAGES[bwcStatus]}: ${counts[bwcStatus]}`}
          data-testid={`BwcStatusFilterButton-${bwcStatus}`}
        >
          <BwcStatusCount>
            {BWC_STATUS_FILTER_ICONS[bwcStatus]}
            <Typography variant="body2" data-testid="BwcStatusCount">{counts[bwcStatus]}</Typography>
          </BwcStatusCount>
        </ToggleButton>
      ))}
    </CustomToggleButtonGroup>
  )
}

BwcStatusFilter.displayName = 'BwcStatusFilter'

const BwcStatusCount = styled(Box)(({ theme }) => ({
  display: 'flex',
  alignItems: 'center',
  gap: theme.spacing(0.5),
}))
