import { canvasWorldRect, createCanvasExportScene } from './canvasExportCore.js'

function unionWorldRects(rects) {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const rect of rects) {
    if (rect.left < minX) minX = rect.left
    if (rect.top < minY) minY = rect.top
    if (rect.left + rect.width > maxX) maxX = rect.left + rect.width
    if (rect.top + rect.height > maxY) maxY = rect.top + rect.height
  }
  if (!Number.isFinite(minX)) return null
  return { left: minX, top: minY, width: maxX - minX, height: maxY - minY }
}

// Painted SVG shapes that can extend past the outermost cards: sovereign
// container outlines wrap member lanes with padding, and edge curves can
// overshoot the card union. The interactive guide hit-lines span
// y=-10000..height+10000, so they must stay out of the bounds.
const PAINTED_SVG_SHAPE_SELECTOR = [
  '.lineage-container-shape',
  '.lineage-edge path',
  '.lineage-present-links path',
  '.lineage-end-links path'
].join(', ')

function computeBounds(viewport, frame) {
  const positions = Array.from(viewport.querySelectorAll('.lineage-card-position'))
  const rects = []
  const pushRect = (element) => {
    const union = canvasWorldRect(element, frame)
    rects.push({
      left: union.left,
      top: union.top,
      width: union.width,
      height: union.height
    })
  }
  for (const position of positions) {
    const parts = [position]
    position
      .querySelectorAll('.lineage-stage-extension, .lineage-container-coverage, .lineage-sovereign-continuity-mark, .lineage-external-continuation-mark, .lineage-state-tabs, .lineage-mini-state-tabs')
      .forEach((element) => parts.push(element))
    for (const part of parts) pushRect(part)
  }
  viewport.querySelectorAll(PAINTED_SVG_SHAPE_SELECTOR).forEach(pushRect)
  if (!rects.length) {
    const world = viewport.querySelector('.lineage-world')
    return {
      minX: 0,
      minY: 0,
      maxX: world?.offsetWidth || viewport.clientWidth,
      maxY: world?.offsetHeight || viewport.clientHeight
    }
  }
  const bounds = unionWorldRects(rects)
  return { minX: bounds.left, minY: bounds.top, maxX: bounds.left + bounds.width, maxY: bounds.top + bounds.height }
}

function drawCoverageBars(position, scene) {
  const { context, box, paint } = scene
  position.querySelectorAll('.lineage-container-coverage').forEach((coverage) => {
    const rect = box(coverage)
    if (rect.width <= 0 || rect.height <= 0) return
    const style = getComputedStyle(coverage)
    context.fillStyle = paint(style.backgroundColor, 'rgba(0,0,0,0)')
    context.fillRect(rect.x, rect.y, rect.width, rect.height)
  })
}

function cornerRadii(value, fallback = 10) {
  const parts = String(value || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => parseFloat(part) || 0)
  if (!parts.length) return [fallback, fallback, fallback, fallback]
  const [topLeft, topRight = topLeft, bottomRight = topLeft, bottomLeft = topRight] = parts
  return [topLeft, topRight, bottomRight, bottomLeft]
}

function drawStageCard(position, scene, imageCache) {
  const { context, box, paint, drawText, drawImage, drawSvgShapes } = scene
  const card = position.querySelector('.lineage-stage-card')
  const mini = position.querySelector('.lineage-stage-mini')

  // Full cards are embedded: the visible chrome (background, border, radius)
  // lives on `.lineage-card-position` via `:has(> .lineage-stage-card)` while
  // the article itself is transparent. Mini stages carry their own styles.
  const chrome = card ? position : mini || card || position
  const chromeRect = box(chrome)

  // La tarjeta se dibuja hasta arriba del toolbar (que se omite en el export),
  // igual que el footer de las tarjetas del diplomatic network.
  const toolbar = card?.querySelector('.lineage-card-toolbar')
  const visibleRect = toolbar
    ? { ...chromeRect, height: Math.max(0, box(toolbar).y - chromeRect.y) }
    : chromeRect
  const style = getComputedStyle(chrome)
  const radii = cornerRadii(style.borderRadius)
  const borderWidth = parseFloat(style.borderWidth) || 0
  context.beginPath()
  context.roundRect(
    visibleRect.x,
    visibleRect.y,
    visibleRect.width,
    visibleRect.height,
    radii.map((radius) => Math.min(radius, visibleRect.width / 2, visibleRect.height / 2))
  )
  context.fillStyle = paint(style.backgroundColor, '#202d3d')
  context.fill()
  if (borderWidth > 0) {
    context.strokeStyle = paint(style.borderColor, '#334155')
    context.lineWidth = borderWidth
    context.stroke()
  }
  context.save()
  context.clip()

  drawCoverageBars(position, scene)
  drawSvgShapes(position)

  const image = position.querySelector('img.lineage-card-image')
  if (image) drawImage(image, true, imageCache)

  const textSelectors = [
    '.lineage-card-text strong',
    '.lineage-card-text span',
    '.lineage-current-pill',
    '.lineage-occurrence-pill',
    '.lineage-sovereign-continuity-mark'
  ]
  textSelectors.forEach((selector) => {
    position.querySelectorAll(selector).forEach((element) => drawText(element))
  })

  context.restore()
  drawCardOverlay(position, scene)
}

// Decorations that live outside the card's clipped rect: sovereign/constituent
// state tabs ride above the card (translateY(-100%)) and the [...] continuation
// marks sit past the left/right edges — the card clip would cut them off.
function drawCardOverlay(position, scene) {
  const { context, box, paint, drawText } = scene

  const drawPill = (tab) => {
    const rect = box(tab)
    if (rect.width <= 0 || rect.height <= 0) return
    const style = getComputedStyle(tab)
    context.beginPath()
    context.roundRect(
      rect.x,
      rect.y,
      rect.width,
      rect.height,
      [6, 6, 0, 0].map((radius) => Math.min(radius, rect.width / 2, rect.height))
    )
    context.fillStyle = paint(style.backgroundColor, 'rgba(0,0,0,0)')
    context.fill()
    const borderWidth = parseFloat(style.borderWidth) || 0
    if (borderWidth > 0) {
      context.strokeStyle = paint(style.borderColor, '#334155')
      context.lineWidth = borderWidth
      // State tabs have border-bottom: 0 — stroke only left/top/right so the
      // pill blends into the card edge like in the UI.
      context.beginPath()
      context.moveTo(rect.x, rect.y + rect.height)
      context.lineTo(rect.x, rect.y)
      context.lineTo(rect.x + rect.width, rect.y)
      context.lineTo(rect.x + rect.width, rect.y + rect.height)
      context.stroke()
    }
    // Canvas fillText ignores text-transform — apply it manually.
    const text =
      style.textTransform === 'uppercase' ? tab.textContent?.toUpperCase() : undefined
    drawText(tab, text ?? tab.textContent)
  }

  position
    .querySelectorAll('.lineage-state-tab, .lineage-mini-state-tab')
    .forEach(drawPill)
  position
    .querySelectorAll('.lineage-external-continuation-mark')
    .forEach((mark) => drawText(mark))
}

function drawViewportGuides(viewport, scene) {
  const { context, paint, viewportBounds, transform, zoom, originX, originY, width, height } = scene
  const toCanvasX = (viewportRelativeX) => (viewportRelativeX - transform.e) / zoom - originX
  const toCanvasY = (viewportRelativeY) => (viewportRelativeY - transform.f) / zoom - originY

  viewport.querySelectorAll('.lineage-screen-guide').forEach((guide) => {
    const rect = guide.getBoundingClientRect()
    const relLeft = rect.left - viewportBounds.left
    const x = toCanvasX(relLeft)
    if (x < -8 || x > width + 8) return
    const style = getComputedStyle(guide)
    const isSegment = guide.classList.contains('is-segment')
    const top = isSegment ? toCanvasY(rect.top - viewportBounds.top) : 0
    const guideHeight = isSegment ? rect.height / zoom : height
    context.save()
    context.globalAlpha *= parseFloat(style.opacity) || 1
    context.strokeStyle = paint(style.borderLeftColor, '#64748b')
    context.lineWidth = Math.max(0.5, (parseFloat(style.borderLeftWidth) || 1) / zoom)
    if (style.borderLeftStyle === 'dashed') context.setLineDash([8 / zoom, 5 / zoom])
    context.beginPath()
    context.moveTo(x, top)
    context.lineTo(x, top + guideHeight)
    context.stroke()
    context.restore()
  })
}

function drawAxisLabel(context, paint, label, scene) {
  const text = label.textContent?.trim()
  if (!text) return
  const { viewportBounds, transform, zoom, originX, originY } = scene
  const rect = label.getBoundingClientRect()
  const x = (rect.left - viewportBounds.left - transform.e) / zoom - originX
  const top = (rect.top - viewportBounds.top - transform.f) / zoom - originY
  const style = getComputedStyle(label)
  context.save()
  context.font = `${style.fontWeight} ${parseFloat(style.fontSize) / zoom}px ${style.fontFamily}`
  context.fillStyle = paint(style.color, '#94a3b8')
  context.textBaseline = 'bottom'
  context.textAlign = 'left'
  context.fillText(text, x, top + rect.height / zoom - 1 / zoom)
  context.restore()
}

function drawTimeAxis(viewport, scene) {
  const axis = viewport.querySelector('.lineage-time-axis')
  if (!axis) return
  const { context, paint, viewportBounds, transform, zoom, originX, width, height } = scene
  const axisRect = axis.getBoundingClientRect()
  const axisHeight = axisRect.height / zoom
  const axisTop = height - axisHeight
  const toCanvasX = (viewportRelativeX) => (viewportRelativeX - transform.e) / zoom - originX

  const axisStyle = getComputedStyle(axis)
  context.fillStyle = paint(axisStyle.backgroundColor, '#202d3d')
  context.fillRect(0, axisTop, width, axisHeight)
  const borderWidth = Math.max(1, (parseFloat(axisStyle.borderTopWidth) || 1) / zoom)
  context.fillStyle = paint(axisStyle.borderTopColor, '#334155')
  context.fillRect(0, axisTop, width, borderWidth)

  axis.querySelectorAll('.lineage-axis-tick').forEach((tick) => {
    const tickRect = tick.getBoundingClientRect()
    const relLeft = tickRect.left - viewportBounds.left
    const x = toCanvasX(relLeft)
    if (x < -8 || x > width + 8) return
    const style = getComputedStyle(tick)
    context.save()
    context.globalAlpha *= parseFloat(style.opacity) || 1
    context.strokeStyle = paint(style.borderLeftColor, '#64748b')
    context.lineWidth = Math.max(0.5, (parseFloat(style.borderLeftWidth) || 1) / zoom)
    if (style.borderLeftStyle === 'dashed') context.setLineDash([8 / zoom, 5 / zoom])
    context.beginPath()
    context.moveTo(x, axisTop)
    context.lineTo(x, axisTop + axisHeight)
    context.stroke()
    context.restore()
    const label = tick.querySelector('.lineage-axis-tick-label')
    if (label) drawAxisLabel(context, paint, label, scene)
  })
}

export async function createLineageMapImage(viewport, padding = 36) {
  const world = viewport.querySelector('.lineage-world')
  if (!world) throw new Error('Could not find lineage world')
  const viewportBounds = viewport.getBoundingClientRect()
  const transformValue = getComputedStyle(world).transform
  const transform = new DOMMatrixReadOnly(transformValue === 'none' ? undefined : transformValue)
  const frame = { viewportBounds, transform, zoom: transform.a || 1 }

  const bounds = computeBounds(viewport, frame)
  // The time axis is painted at the very bottom of the canvas, so the bottom
  // padding must fit the whole axis strip — otherwise it overlaps (and cuts)
  // the lowest lane whenever the axis is taller than `padding` world units.
  const axis = viewport.querySelector('.lineage-time-axis')
  const axisWorldHeight = axis ? axis.getBoundingClientRect().height / frame.zoom : 0
  const bottomPadding = Math.max(padding, Math.ceil(axisWorldHeight) + 10)
  const scene = await createCanvasExportScene({
    viewport,
    worldSelector: '.lineage-world',
    bounds,
    padding: { top: padding, right: padding, bottom: bottomPadding, left: padding }
  })

  try {
    const imageCache = await scene.preloadImages(world)
    scene.drawDotGrid()
    drawViewportGuides(viewport, scene)

    // Dibujar en orden DOM: edges SVG de fondo → tarjetas → edges SVG de primer plano.
    Array.from(world.children).forEach((child) => {
      if (child.tagName === 'svg' || child.classList?.contains('lineage-edges')) {
        scene.drawSvgShapes(child)
      } else if (child.classList?.contains('lineage-card-position')) {
        drawStageCard(child, scene, imageCache)
      }
    })

    drawTimeAxis(viewport, scene)
    return await scene.toBlob()
  } finally {
    scene.dispose()
  }
}
