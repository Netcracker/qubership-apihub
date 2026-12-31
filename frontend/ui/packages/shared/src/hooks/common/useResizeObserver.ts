import type { RefObject } from 'react'
import { useEffect } from 'react'
import { flushSync } from 'react-dom'

export function useResizeObserver(
  ref: RefObject<HTMLDivElement>,
  resizeContainerWidth: (width: number) => void,
): void {
  useEffect(() => {
    const container = ref.current
    if (!container) {
      return
    }

    let appliedWidth = 0
    let resumeFrameId = 0

    const observer = new ResizeObserver(([firstEntry]) => {
      const width = getContainerWidth(firstEntry)
      if (!width || width === appliedWidth) {
        return
      }
      appliedWidth = width

      // New column widths can wrap a text and change the height of the container. The observer pauses until the next
      // frame, or the browser reports that change as a ResizeObserver loop error.
      observer.disconnect()
      // Scheduled before the update, so that the cleanup cancels the frame when the update unmounts the table
      resumeFrameId = requestAnimationFrame(() => observer.observe(container))

      // Applies the width before the browser paints this frame, so the table never shows the widths of the previous one
      flushSync(() => resizeContainerWidth(width))
    })
    observer.observe(container)

    return () => {
      cancelAnimationFrame(resumeFrameId)
      observer.disconnect()
    }
  }, [ref, resizeContainerWidth])
}

// Rounds down: a fractional width rounded up makes the columns wider than the container, so the table scrolls sideways
// by a fraction of a pixel.
export function getContainerWidth({ contentRect }: { contentRect: Pick<DOMRectReadOnly, 'width'> }): number {
  return Math.floor(contentRect.width)
}
