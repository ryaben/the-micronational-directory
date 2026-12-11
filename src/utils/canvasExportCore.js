const COLOR_PROBE_FALLBACK = '#cbd5e1'

export function getCanvasWorldTransform(viewport, worldSelector) {
  const world = viewport.querySelector(worldSelector)
  if (!world) throw new Error(`Could not find canvas world (${worldSelector})`)
  const viewportBounds = viewport.getBoundingClientRect()
  const transformValue = getComputedStyle(world).transform
  const transform = new DOMMatrixReadOnly(transformValue === 'none' ? undefined : transformValue)
  return { world, viewportBounds, transform, zoom: transform.a || 1 }
}

export function canvasWorldRect(element, { viewportBounds, transform, zoom }) {
  const rect = element.getBoundingClientRect()
  const left = (rect.left - viewportBounds.left - transform.e) / zoom
  const top = (rect.top - viewportBounds.top - transform.f) / zoom
  return { left, top, width: rect.width / zoom, height: rect.height / zoom }
}

function imageDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
}

async function preloadImages(root, filter = () => true) {
  const images = Array.from(root.querySelectorAll('img')).filter((image) => {
    const bounds = image.getBoundingClientRect()
    return bounds.width > 0 && bounds.height > 0 && filter(image)
  })
  await Promise.all(
    images.map((image) =>
      image.complete
        ? Promise.resolve()
        : new Promise((resolve) => {
            image.addEventListener('load', resolve, { once: true })
            image.addEventListener('error', resolve, { once: true })
          })
    )
  )
  const cache = new Map()
  await Promise.all(
    images.map(async (source) => {
      try {
        let dataUrl = source.currentSrc || source.src
        if (!dataUrl.startsWith('data:')) {
          const response = await fetch(dataUrl)
          if (!response.ok) throw new Error(`Could not load ${dataUrl}`)
          const blob = await response.blob()
          if (
            !['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/avif'].includes(blob.type)
          )
            return
          dataUrl = await imageDataUrl(blob)
        } else if (!/^data:image\/(png|jpeg|webp|gif|avif);/i.test(dataUrl)) {
          return
        }
        const image = new Image()
        await new Promise((resolve, reject) => {
          image.onload = resolve
          image.onerror = reject
          image.src = dataUrl
        })
        cache.set(source, image)
      } catch (error) {
        console.warn('Skipping an image that could not be embedded in the export:', error)
      }
    })
  )
  return cache
}

const SVG_SHAPE_SELECTOR =
  'svg path, svg line, svg rect, svg circle, svg ellipse, svg polyline, svg polygon'

function svgPathFor(shape) {
  const points = (value) =>
    String(value || '')
      .trim()
      .split(/[\s,]+/)
      .filter(Boolean)
      .map(Number)
  if (shape.tagName === 'path') return new Path2D(shape.getAttribute('d') || '')
  if (shape.tagName === 'line') {
    const [x1, y1, x2, y2] = points(shape.getAttribute('points') || `${shape.getAttribute('x1') || 0},${shape.getAttribute('y1') || 0} ${shape.getAttribute('x2') || 0},${shape.getAttribute('y2') || 0}`)
    const path = new Path2D()
    path.moveTo(x1 || 0, y1 || 0)
    path.lineTo(x2 || 0, y2 || 0)
    return path
  }
  if (shape.tagName === 'polyline' || shape.tagName === 'polygon') {
    const coords = points(shape.getAttribute('points'))
    const path = new Path2D()
    coords.forEach((value, index) => {
      if (index % 2 === 0) path.moveTo(value, coords[index + 1] || 0)
      else path.lineTo(value, coords[index + 1] || 0)
    })
    if (shape.tagName === 'polygon' && coords.length >= 4) path.closePath()
    return path
  }
  if (shape.tagName === 'rect') {
    const path = new Path2D()
    const x = Number(shape.getAttribute('x')) || 0
    const y = Number(shape.getAttribute('y')) || 0
    const w = Number(shape.getAttribute('width')) || 0
    const h = Number(shape.getAttribute('height')) || 0
    path.rect(x, y, w, h)
    return path
  }
  if (shape.tagName === 'circle' || shape.tagName === 'ellipse') {
    const path = new Path2D()
    const cx = Number(shape.getAttribute('cx')) || 0
    const cy = Number(shape.getAttribute('cy')) || 0
    const rx = shape.tagName === 'circle' ? Number(shape.getAttribute('r')) || 0 : Number(shape.getAttribute('rx')) || 0
    const ry = shape.tagName === 'circle' ? rx : Number(shape.getAttribute('ry')) || 0
    path.ellipse(cx, cy, Math.max(rx, 0.01), Math.max(ry, 0.01), 0, 0, Math.PI * 2)
    return path
  }
  return null
}

function markerElement(shape, attribute) {
  const ref = shape.getAttribute(attribute)
  if (!ref || !ref.startsWith('url(')) return null
  const id = ref.slice(ref.indexOf('#') + 1, ref.indexOf(')')).trim()
  if (!id) return null
  const root = shape.ownerSVGElement || shape.getRootNode()
  return root?.querySelector?.(`marker[id="${CSS.escape(id)}"]`) || document.getElementById(id)
}

export async function createCanvasExportScene({
  viewport,
  worldSelector,
  bounds,
  padding = 36,
  maxScale = 3,
  minScale = 2
}) {
  const { world, viewportBounds, transform, zoom } = getCanvasWorldTransform(viewport, worldSelector)

  const { minX, minY, maxX, maxY } = bounds
  const pad =
    typeof padding === 'number'
      ? { top: padding, right: padding, bottom: padding, left: padding }
      : { top: 0, right: 0, bottom: 0, left: 0, ...padding }
  const originX = minX - pad.left
  const originY = minY - pad.top
  const width = Math.ceil(maxX - minX + pad.left + pad.right)
  const height = Math.ceil(maxY - minY + pad.top + pad.bottom)

  const scale = Math.min(maxScale, Math.max(minScale, window.devicePixelRatio || 1))
  const canvas = document.createElement('canvas')
  canvas.width = Math.ceil(width * scale)
  canvas.height = Math.ceil(height * scale)
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Could not create the export canvas')
  context.scale(scale, scale)

  const colorProbe = document.createElement('span')
  document.body.appendChild(colorProbe)

  const paint = (value, fallback = COLOR_PROBE_FALLBACK) => {
    context.fillStyle = fallback
    context.fillStyle = value || fallback
    if (context.fillStyle === fallback && value && value !== fallback) {
      colorProbe.style.color = ''
      colorProbe.style.color = value
      if (colorProbe.style.color) context.fillStyle = getComputedStyle(colorProbe).color
    }
    return context.fillStyle
  }

  const toCanvasPoint = (worldX, worldY) => ({
    x: worldX - originX,
    y: worldY - originY
  })

  const box = (element) => {
    const rect = element.getBoundingClientRect()
    const worldX = (rect.left - viewportBounds.left - transform.e) / zoom
    const worldY = (rect.top - viewportBounds.top - transform.f) / zoom
    return {
      x: worldX - originX,
      y: worldY - originY,
      width: rect.width / zoom,
      height: rect.height / zoom
    }
  }

  const worldBox = (element) => canvasWorldRect(element, { viewportBounds, transform, zoom })

  const roundedBox = (rect, radius, fill, stroke, lineWidth = 0) => {
    if (rect.width <= 0 || rect.height <= 0) return
    context.beginPath()
    context.roundRect(
      rect.x,
      rect.y,
      rect.width,
      rect.height,
      Math.min(radius, rect.width / 2, rect.height / 2)
    )
    context.fillStyle = fill
    context.fill()
    if (stroke && lineWidth > 0) {
      context.strokeStyle = stroke
      context.lineWidth = lineWidth
      context.stroke()
    }
  }

  const drawText = (element, textOverride) => {
    if (!element) return
    const text = (textOverride ?? element.textContent)?.trim()
    if (!text) return
    const rect = box(element)
    if (rect.width <= 0 || rect.height <= 0) return
    const style = getComputedStyle(element)
    context.save()
    context.beginPath()
    context.rect(rect.x, rect.y, rect.width, rect.height)
    context.clip()
    context.font = style.font || `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`
    context.fillStyle = paint(style.color, '#cbd5e1')
    context.textBaseline = 'top'
    context.textAlign = style.textAlign || 'left'
    const fontSize = parseFloat(style.fontSize) || 13
    const lineHeight =
      style.lineHeight === 'normal'
        ? fontSize * 1.3
        : parseFloat(style.lineHeight) || fontSize * 1.3
    const lines = []
    let current = ''
    for (const word of text.split(/\s+/)) {
      const candidate = current ? `${current} ${word}` : word
      if (current && context.measureText(candidate).width > rect.width) {
        lines.push(current)
        current = word
      } else current = candidate
    }
    if (current) lines.push(current)
    const maxLines = Math.max(1, Math.ceil(rect.height / lineHeight))
    const visibleLines = lines.slice(0, maxLines)
    const textHeight = visibleLines.length * lineHeight
    const flexLayout = style.display.includes('flex') || style.display.includes('grid')
    const verticalAlign = flexLayout
      ? style.alignItems
      : element.tagName === 'BUTTON'
      ? 'center'
      : 'flex-start'
    const verticalOffset =
      verticalAlign === 'center'
        ? Math.max(0, (rect.height - textHeight) / 2)
        : verticalAlign === 'flex-end' || verticalAlign === 'end'
        ? Math.max(0, rect.height - textHeight)
        : 0
    const horizontalAlign =
      flexLayout && style.justifyContent === 'center'
        ? 'center'
        : flexLayout && (style.justifyContent === 'flex-end' || style.justifyContent === 'end')
        ? 'right'
        : context.textAlign
    context.textAlign = horizontalAlign
    const textX =
      horizontalAlign === 'center'
        ? rect.x + rect.width / 2
        : horizontalAlign === 'right'
        ? rect.x + rect.width
        : rect.x
    visibleLines.forEach((line, index) =>
      context.fillText(line, textX, rect.y + verticalOffset + index * lineHeight, rect.width)
    )
    context.restore()
  }

  const drawImage = (source, contain = false, imageCache) => {
    const image = imageCache?.get(source)
    if (!image?.naturalWidth || !image.naturalHeight) return
    const rect = box(source)
    if (rect.width <= 0 || rect.height <= 0) return
    if (!contain) {
      context.drawImage(image, rect.x, rect.y, rect.width, rect.height)
      return
    }
    const factor = Math.min(rect.width / image.naturalWidth, rect.height / image.naturalHeight)
    const w = image.naturalWidth * factor
    const h = image.naturalHeight * factor
    context.drawImage(image, rect.x + (rect.width - w) / 2, rect.y + (rect.height - h) / 2, w, h)
  }

  const svgShapeMatrix = (shape) => {
    const ctm = shape.getScreenCTM()
    if (!ctm) return null
    return {
      a: ctm.a / zoom,
      b: ctm.b / zoom,
      c: ctm.c / zoom,
      d: ctm.d / zoom,
      e: (ctm.e - viewportBounds.left - transform.e) / zoom - originX,
      f: (ctm.f - viewportBounds.top - transform.f) / zoom - originY
    }
  }

  const drawMarker = (shape, attribute, pathLengthInfo, matrix) => {
    const marker = markerElement(shape, attribute)
    if (!marker) return
    const markerPath = marker.querySelector('path')
    if (!markerPath?.getAttribute('d')) return
    const markerStyle = getComputedStyle(markerPath)
    const fill = paint(markerStyle.fill !== 'none' ? markerStyle.fill : markerPath.getAttribute('fill'), '#8ba9ff')
    if (!fill || fill === 'none') return
    const refX = Number(marker.getAttribute('refX')) || 0
    const refY = Number(marker.getAttribute('refY')) || 0
    const orient = marker.getAttribute('orient') || 'auto'
    let point, angle
    if (attribute === 'marker-end') {
      point = pathLengthInfo.end
      angle = pathLengthInfo.endAngle
    } else {
      point = pathLengthInfo.start
      angle = pathLengthInfo.startAngle
    }
    if (!point) return
    let rotation = angle
    if (orient !== 'auto' && orient !== 'auto-start-reverse') {
      const parsed = Number(orient)
      if (Number.isFinite(parsed)) rotation = (parsed * Math.PI) / 180
    } else if (attribute === 'marker-start') {
      rotation = angle + Math.PI
    }
    const cos = Math.cos(rotation)
    const sin = Math.sin(rotation)
    const translateX = point.x - refX * cos + refY * sin
    const translateY = point.y - refX * sin - refY * cos
    const m = matrix
    context.save()
    context.transform(
      m.a * cos + m.c * sin,
      m.b * cos + m.d * sin,
      m.c * cos - m.a * sin,
      m.d * cos - m.b * sin,
      m.a * translateX + m.c * translateY + m.e,
      m.b * translateX + m.d * translateY + m.f
    )
    context.fillStyle = fill
    context.fill(new Path2D(markerPath.getAttribute('d')))
    context.restore()
  }

  const pathLengthInfo = (shape) => {
    if (typeof shape.getTotalLength !== 'function') return null
    try {
      const length = shape.getTotalLength()
      if (!length) return null
      const start = shape.getPointAtLength(0.001)
      const end = shape.getPointAtLength(Math.max(0, length - 0.001))
      const beforeEnd = shape.getPointAtLength(Math.max(0, length - 3))
      const afterStart = shape.getPointAtLength(Math.min(length, 3))
      return {
        start,
        end,
        startAngle: Math.atan2(afterStart.y - start.y, afterStart.x - start.x),
        endAngle: Math.atan2(end.y - beforeEnd.y, end.x - beforeEnd.x)
      }
    } catch {
      return null
    }
  }

  const drawSvgShapes = (root) => {
    root.querySelectorAll(SVG_SHAPE_SELECTOR).forEach((shape) => {
      if (shape.closest('defs') || shape.closest('marker')) return
      const style = getComputedStyle(shape)
      if (style.display === 'none' || style.visibility === 'hidden') return
      const path = svgPathFor(shape)
      if (!path) return
      const matrix = svgShapeMatrix(shape)
      if (!matrix) return
      const stroke = style.stroke && style.stroke !== 'none' ? style.stroke : null
      const fill = style.fill && style.fill !== 'none' ? style.fill : null
      if (!stroke && !fill) return
      const opacity = (parseFloat(style.opacity) || 1) * (parseFloat(style.fillOpacity) || 1)
      context.save()
      context.globalAlpha *= opacity
      context.transform(matrix.a, matrix.b, matrix.c, matrix.d, matrix.e, matrix.f)
      if (fill) {
        context.fillStyle = paint(fill, 'rgba(0,0,0,0)')
        context.fill(path)
      }
      if (stroke) {
        const dash = style.strokeDasharray && style.strokeDasharray !== 'none'
          ? style.strokeDasharray.split(/[\s,]+/).filter(Boolean).map((value) => parseFloat(value) || 0)
          : []
        context.strokeStyle = paint(stroke, '#8ba9ff')
        context.lineWidth = parseFloat(style.strokeWidth) || 1
        context.lineCap = style.strokeLinecap || 'butt'
        context.lineJoin = style.strokeLinejoin || 'miter'
        context.setLineDash(dash)
        context.stroke(path)
        context.setLineDash([])
      }
      const info = pathLengthInfo(shape)
      if (info && (shape.getAttribute('marker-end') || shape.getAttribute('marker-start'))) {
        if (shape.getAttribute('marker-end')) drawMarker(shape, 'marker-end', info, matrix)
        if (shape.getAttribute('marker-start')) drawMarker(shape, 'marker-start', info, matrix)
      }
      context.restore()
    })
  }

  const drawDotGrid = () => {
    context.fillStyle = paint(getComputedStyle(viewport).backgroundColor, '#101722')
    context.fillRect(0, 0, width, height)
    const dotColor = getComputedStyle(document.documentElement).getPropertyValue('--color-border')
    context.fillStyle = paint(dotColor, 'rgba(148, 163, 184, 0.18)')
    for (let x = 12; x < width; x += 24) {
      for (let y = 12; y < height; y += 24) {
        context.fillRect(x, y, 1, 1)
      }
    }
  }

  const toBlob = () =>
    new Promise((resolve, reject) =>
      canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Could not create the image'))), 'image/png')
    )

  const dispose = () => colorProbe.remove()

  return {
    world,
    canvas,
    context,
    viewportBounds,
    transform,
    zoom,
    originX,
    originY,
    width,
    height,
    scale,
    paint,
    box,
    worldBox,
    toCanvasPoint,
    roundedBox,
    drawText,
    drawImage,
    drawSvgShapes,
    drawDotGrid,
    preloadImages,
    toBlob,
    dispose
  }
}
