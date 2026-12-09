import { canvasWorldRect, createCanvasExportScene } from './canvasExportCore.js'

export async function createDiplomaticNetworkImage(viewport, padding = 36) {
    // 1. Calcular el bounding box de todas las tarjetas en coordenadas del mundo (escala 1:1)
    const cards = Array.from(viewport.querySelectorAll('.canvas-card'))
    let minX = Infinity
    let minY = Infinity
    let maxX = -Infinity
    let maxY = -Infinity

    // Se necesita el transform antes de medir; se resuelve dentro de la scene,
    // pero los bounds se calculan aquí con la misma matemática.
    const world = viewport.querySelector('.canvas-world')
    if (!world) throw new Error('Could not find canvas world')
    const viewportBounds = viewport.getBoundingClientRect()
    const transformValue = getComputedStyle(world).transform
    const transform = new DOMMatrixReadOnly(transformValue === 'none' ? undefined : transformValue)
    const currentZoom = transform.a || 1
    const frame = { viewportBounds, transform, zoom: currentZoom }

    for (const wrapper of cards) {
      const target = wrapper.querySelector('.comparison-card') || wrapper
      const worldRect = canvasWorldRect(target, frame)
      const footer = target.querySelector('.card-actions')

      // En el export ocultás .card-actions, así que usamos esa altura real para el borde inferior
      const visibleHeight = footer
        ? Math.max(0, canvasWorldRect(footer, frame).top - worldRect.top)
        : worldRect.height

      const left = worldRect.left
      const top = worldRect.top
      const right = left + worldRect.width
      const bottom = top + visibleHeight

      if (left < minX) minX = left
      if (top < minY) minY = top
      if (right > maxX) maxX = right
      if (bottom > maxY) maxY = bottom
    }

    // Fallback por si no hay tarjetas
    if (!Number.isFinite(minX)) {
      minX = 0
      minY = 0
      maxX = viewportBounds.width
      maxY = viewportBounds.height
    }

    const scene = await createCanvasExportScene({
      viewport,
      worldSelector: '.canvas-world',
      bounds: { minX, minY, maxX, maxY },
      padding
    })

    try {
      const { context, box, paint, roundedBox, drawText, drawImage, world } = scene

      // 2. Cargar TODAS las imágenes visibles en las tarjetas (sin recortar por viewportBounds)
      const imageCache = await scene.preloadImages(world, (image) => {
        const collapse = image.closest('.card-members-collapse')
        return !collapse || collapse.getBoundingClientRect().height > 0
      })

      // 3. Fondo y grilla de puntos sobre toda el área exportada
      scene.drawDotGrid()

      // 4. Dibujar líneas de conexión usando directamente sus coordenadas del mundo menos el origen
      viewport.querySelectorAll('.connection-lines line').forEach((line) => {
        const x1 = parseFloat(line.getAttribute('x1')) - scene.originX
        const y1 = parseFloat(line.getAttribute('y1')) - scene.originY
        const x2 = parseFloat(line.getAttribute('x2')) - scene.originX
        const y2 = parseFloat(line.getAttribute('y2')) - scene.originY
        const style = getComputedStyle(line)
        context.beginPath()
        context.setLineDash([7, 5])
        context.strokeStyle = paint(style.stroke, '#8ba9ff')
        context.lineWidth = parseFloat(style.strokeWidth) || 2
        context.moveTo(x1, y1)
        context.lineTo(x2, y2)
        context.stroke()
      })
      context.setLineDash([])

      // 5. Dibujar todas las tarjetas
      viewport.querySelectorAll('.canvas-card').forEach((wrapper) => {
        const card = wrapper.querySelector('.comparison-card')
        if (!card) return
        const rect = box(card)
        const footer = card.querySelector('.card-actions')
        if (footer) rect.height = Math.max(0, box(footer).y - rect.y)
        const style = getComputedStyle(card)
        roundedBox(
          rect,
          parseFloat(style.borderRadius) || 10,
          paint(style.backgroundColor, '#202d3d'),
          paint(style.borderColor, '#334155'),
          parseFloat(style.borderWidth) || 1
        )
        context.save()
        context.beginPath()
        context.roundRect(
          rect.x,
          rect.y,
          rect.width,
          rect.height,
          parseFloat(style.borderRadius) || 10
        )
        context.clip()

        const dragRail = card.querySelector('.card-drag-handle')
        if (dragRail) {
          const rail = box(dragRail)
          context.fillStyle = paint(getComputedStyle(card).backgroundColor, '#202d3d')
          context.fillRect(rail.x, rail.y, rail.width, rail.height)
          context.strokeStyle = paint(getComputedStyle(dragRail).borderRightColor, '#334155')
          context.lineWidth = 1
          context.beginPath()
          context.moveTo(rail.x + rail.width, rail.y)
          context.lineTo(rail.x + rail.width, rail.y + rail.height)
          context.stroke()
          drawText(dragRail)
        }

        const headerElement =
          card.querySelector('.card-header') || card.querySelector('.card-title-toggle')
        if (headerElement) {
          const header = box(headerElement)
          const headerStyle = getComputedStyle(headerElement)
          context.fillStyle = paint(headerStyle.backgroundColor, 'rgba(0,0,0,0)')
          context.fillRect(header.x, header.y, header.width, header.height)
          const logo =
            card.querySelector('.organization-logo-source') ||
            card.querySelector('.organization-logo')
          if (logo) {
            const source = logo.classList.contains('source-container')
              ? logo
              : logo.querySelector('.source-container') || logo
            const sourceStyle = getComputedStyle(source)
            roundedBox(
              box(source),
              parseFloat(sourceStyle.borderRadius) || 0,
              paint(sourceStyle.backgroundColor, '#ffffff'),
              paint(sourceStyle.borderColor, '#000000'),
              parseFloat(sourceStyle.borderWidth) || 0
            )
            const image = source.tagName === 'IMG' ? source : source.querySelector('img')
            if (image) drawImage(image, true, imageCache)
          }
          drawText(card.querySelector('.card-title'))
          drawText(card.querySelector('.card-subtitle'))
          drawText(card.querySelector('.disclosure-indicator'))
        }

        const members = card.querySelector('.member-grid')
        if (members && members.getBoundingClientRect().height > 0) {
          const memberRect = box(members)
          context.strokeStyle = paint(getComputedStyle(members).borderTopColor, '#334155')
          context.lineWidth = parseFloat(getComputedStyle(members).borderTopWidth) || 1
          context.beginPath()
          context.moveTo(memberRect.x, memberRect.y)
          context.lineTo(memberRect.x + memberRect.width, memberRect.y)
          context.stroke()
          members.querySelectorAll('.source-container').forEach((source) => {
            const sourceStyle = getComputedStyle(source)
            roundedBox(
              box(source),
              parseFloat(sourceStyle.borderRadius) || 0,
              paint(sourceStyle.backgroundColor, '#ffffff'),
              paint(sourceStyle.borderColor, '#000000'),
              parseFloat(sourceStyle.borderWidth) || 0
            )
            const image = source.querySelector('img')
            if (image) drawImage(image, false, imageCache)
          })
        } else {
          drawText(card.querySelector('.empty-members'))
        }

        context.restore()
      })

      return await scene.toBlob()
    } finally {
      scene.dispose()
    }
}
