import ArrowOutwardRoundedIcon from '@mui/icons-material/ArrowOutwardRounded'
import { Button, styled } from '@mui/material'
import type { FC } from 'react'

import type { TestableProps } from '@netcracker/qubership-apihub-ui-shared/components/Testable'

type HoverLinkProps =
  & TestableProps
  & {
    label: string
  }
  & (
    | { url: string | undefined }
    | { onClick: () => void }
  )

/**
 * A link hidden until the pointer is over its table row: the theme shows the `hoverable` class of a hovered row. With
 * `url` it opens the page in a new tab, and renders nothing while `url` is empty; with `onClick` it is a button
 * without the arrow, since it leads to no page.
 */
export const HoverLink: FC<HoverLinkProps> = props => {
  const { label, 'data-testid': dataTestId } = props

  if ('onClick' in props) {
    return (
      <HoverLinkButton
        data-testid={dataTestId}
        className="hoverable"
        variant="text"
        onClick={props.onClick}
      >
        {label}
      </HoverLinkButton>
    )
  }

  if (!props.url) {
    return null
  }

  return (
    <HoverLinkButton
      data-testid={dataTestId}
      className="hoverable"
      component="a"
      variant="text"
      href={props.url}
      target="_blank"
      startIcon={<ArrowOutwardRoundedIcon />}
    >
      {label}
    </HoverLinkButton>
  )
}

HoverLink.displayName = 'HoverLink'

const HoverLinkButton = styled(Button)({
  visibility: 'hidden',
  padding: 0,
  height: 10,
  whiteSpace: 'nowrap',
}) as typeof Button
