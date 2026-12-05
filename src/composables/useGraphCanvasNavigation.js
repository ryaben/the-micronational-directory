import { ref } from 'vue'

/** Shared pointer panning and cursor anchored zoom for graph canvases. */
export function useGraphCanvasNavigation({
  viewport,
  initialOffset = { x: 0, y: 0 },
  onZoom,
  getBounds
} = {}) {
  const zoom = ref(1)
  const offset = ref({ ...initialOffset })
  const draggingCanvas = ref(false)
  const canvasPointer = ref({ x: 0, y: 0 })

  // Optional screen-space clamp for the world offset so canvases cannot be
  // panned infinitely far away from their content.
  function clampOffset(next) {
    const bounds = getBounds?.()
    if (!bounds) return next
    const clampAxis = (value, min, max) =>
      min > max ? (min + max) / 2 : Math.min(max, Math.max(min, value))
    return {
      x: clampAxis(next.x, bounds.minX, bounds.maxX),
      y: clampAxis(next.y, bounds.minY, bounds.maxY)
    }
  }

  function startPan(event, { ignore = '[data-canvas-card], button, input, select', primaryOnly = true } = {}) {
    if (primaryOnly && event.button !== 0) return
    if (ignore && event.target.closest(ignore)) return
    draggingCanvas.value = true
    canvasPointer.value = { x: event.clientX, y: event.clientY }
    event.currentTarget.setPointerCapture?.(event.pointerId)
  }

  function movePan(event) {
    if (!draggingCanvas.value) return false
    offset.value = clampOffset({
      x: offset.value.x + event.clientX - canvasPointer.value.x,
      y: offset.value.y + event.clientY - canvasPointer.value.y
    })
    canvasPointer.value = { x: event.clientX, y: event.clientY }
    return true
  }

  function endPan() {
    draggingCanvas.value = false
  }

  function zoomAt(factor, clientX, clientY) {
    const bounds = viewport.value?.getBoundingClientRect()
    if (!bounds || bounds.width <= 0 || bounds.height <= 0) return
    const anchorX = clientX == null ? bounds.width / 2 : clientX - bounds.left
    const anchorY = clientY == null ? bounds.height / 2 : clientY - bounds.top
    const currentZoom = Number.isFinite(zoom.value) && zoom.value > 0 ? zoom.value : 1
    const nextZoom = Math.min(2.5, Math.max(0.3, currentZoom * factor))
    const worldX = (anchorX - offset.value.x) / currentZoom
    const worldY = (anchorY - offset.value.y) / currentZoom
    offset.value = clampOffset({
      x: anchorX - worldX * nextZoom,
      y: anchorY - worldY * nextZoom
    })
    zoom.value = nextZoom
    onZoom?.()
  }

  function wheelZoom(event, { normalizeDelta = false } = {}) {
    event.preventDefault()
    const multiplier = !normalizeDelta ? 1 : event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? viewport.value?.clientHeight || 600 : 1
    const delta = event.deltaY * multiplier
    zoomAt(Math.exp(Math.max(-0.22, Math.min(0.22, -delta * 0.001))), event.clientX, event.clientY)
  }

  return { zoom, offset, draggingCanvas, startPan, movePan, endPan, zoomAt, wheelZoom }
}
