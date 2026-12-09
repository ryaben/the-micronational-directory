export function calculateTooltipPosition(
  anchor,
  {
    width = 340,
    height = 0,
    offsetX = 12,
    offsetY = 12,
    margin = 12,
    rightInset = margin,
    bottomInset = margin,
    maxTopRatio = null
  } = {}
) {
  const viewportWidth = window.innerWidth
  const viewportHeight = window.innerHeight
  const maxX = Math.max(margin, viewportWidth - width - rightInset)
  const maxY = Math.max(
    margin,
    maxTopRatio == null
      ? viewportHeight - height - bottomInset
      : viewportHeight * maxTopRatio
  )

  return {
    x: Math.max(margin, Math.min(anchor.x + offsetX, maxX)),
    y: Math.max(margin, Math.min(anchor.y + offsetY, maxY))
  }
}
