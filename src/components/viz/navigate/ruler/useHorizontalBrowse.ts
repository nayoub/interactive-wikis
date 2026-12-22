/**
 * Let readers browse dates independently of the article. Native scrolling
 * (including snapping and momentum) stays in charge of moving the strip.
 */
export function useHorizontalBrowse() {
  let lastInput = -Infinity
  const markUser = () => (lastInput = performance.now())
  const recent = (ms = 1500) => performance.now() - lastInput < ms
  let start: Touch | undefined
  let horizontal = false

  function onTouchStart(event: TouchEvent) {
    start = event.touches.length === 1 ? event.touches[0] : undefined
    horizontal = false
  }
  function onTouchMove(event: TouchEvent) {
    if (!start || event.touches.length !== 1) return
    const finger = event.touches[0]
    const dx = Math.abs(finger.clientX - start.clientX)
    const dy = Math.abs(finger.clientY - start.clientY)
    if (dx > 6 && dx > dy) horizontal = true
    if (horizontal) markUser()
  }
  function onTouchEnd() {
    if (horizontal) markUser()
    horizontal = false
    start = undefined
  }
  function onWheel(event: WheelEvent) {
    if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) markUser()
  }
  function onPointerDown(event: PointerEvent) {
    if (event.pointerType !== 'touch') markUser()
  }

  return {
    markUser,
    recent,
    browsing: () => horizontal || recent(),
    onTouchStart, onTouchMove, onTouchEnd, onWheel, onPointerDown,
  }
}
