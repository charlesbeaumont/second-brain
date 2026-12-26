import { useLayoutEffect, useState, type RefObject } from 'react'

const ROW_OFFSET = 36
const ROW_OVERLAP = 4
const TITLE_BAR = 40
const EDGE = 8

export type Placement = { side: 'below' | 'above'; maxHeight: number }

export const choosePlacement = (
  rowTop: number,
  height: number,
  viewportHeight: number,
): Placement => {
  const below = viewportHeight - EDGE - (rowTop + ROW_OFFSET)
  const above = rowTop + ROW_OVERLAP - TITLE_BAR
  return height <= below || below >= above
    ? { side: 'below', maxHeight: below }
    : { side: 'above', maxHeight: above }
}

export const usePlacement = (rootRef: RefObject<HTMLElement | null>) => {
  const [style, setStyle] = useState<{
    top?: number
    bottom?: string
    maxHeight?: number
    minHeight?: number
  }>({ top: ROW_OFFSET })

  useLayoutEffect(() => {
    const root = rootRef.current
    const row = root?.parentElement
    if (!root || !row) return
    const { height } = root.getBoundingClientRect()
    const { side, maxHeight } = choosePlacement(
      row.getBoundingClientRect().top,
      height,
      window.innerHeight,
    )
    setStyle(
      side === 'below'
        ? { top: ROW_OFFSET, maxHeight }
        : {
            bottom: `calc(100% - ${ROW_OVERLAP}px)`,
            maxHeight,
            // Keeps the filter field still while the list shrinks above the row
            minHeight: Math.min(height, maxHeight),
          },
    )
  }, [rootRef])

  return style
}
