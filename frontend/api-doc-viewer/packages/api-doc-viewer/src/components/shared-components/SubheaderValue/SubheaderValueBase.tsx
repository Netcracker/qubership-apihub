import { cn } from "@apihub/utils/common/cn"
import { type FC, isValidElement, memo, type ReactElement } from "react"

export type SubheaderValueBaseProps = {
  isVisible: boolean
  value: string | ReactElement
  className?: string
}

export const SubheaderValueBase: FC<SubheaderValueBaseProps> = memo<SubheaderValueBaseProps>((props) => {
  const { isVisible, value, className } = props

  if (!isVisible) {
    return null
  }

  return (
    <span className={cn(className)}>
      {isValidElement(value) ? value : String(value)}
    </span>
  )
})
