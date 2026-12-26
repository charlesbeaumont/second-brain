import {
  useEffect,
  useRef,
  type MouseEvent as ReactMouseEvent,
  type RefObject,
} from 'react'

// A list that opens or scrolls under a resting pointer also fires mouse events;
// those must not steal the keyboard's highlight
export const pointerMoved = (event: ReactMouseEvent): boolean =>
  event.movementX !== 0 || event.movementY !== 0

// Escape is caught on the way down, so it closes the popover even when the
// search bar or another field holds the focus
export const useDismiss = (
  rootRef: RefObject<HTMLElement | null>,
  onClose: () => void,
): void => {
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose
  useEffect(() => {
    const onPointerDown = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        onCloseRef.current()
      }
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      onCloseRef.current()
    }
    document.addEventListener('mousedown', onPointerDown)
    window.addEventListener('keydown', onKeyDown, true)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      window.removeEventListener('keydown', onKeyDown, true)
    }
  }, [rootRef])
}
