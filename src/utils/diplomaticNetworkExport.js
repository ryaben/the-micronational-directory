export async function createDiplomaticNetworkImage(viewport) {
  let colorProbe
  try {
    const viewportBounds = viewport.getBoundingClientRect()
    const width = Math.ceil(viewportBounds.width)
    const height = Math.ceil(viewportBounds.height)
    const visibleImages = Array.from(viewport.querySelectorAll('img')).filter((image) => {
      const bounds = image.getBoundingClientRect()
      const collapse = image.closest('.card-members-collapse')
      return bounds.width > 0 && bounds.height > 0 && (!collapse || collapse.getBoundingClientRect().height > 0) &&
        bounds.right > viewportBounds.left && bounds.left < viewportBounds.right &&
        bounds.bottom > viewportBounds.top && bounds.top < viewportBounds.bottom
    })
    await Promise.all(visibleImages.map((image) => {
      if (image.complete) return Promise.resolve()
      return new Promise((resolve) => {
        image.addEventListener('load', resolve, { once: true })
        image.addEventListener('error', resolve, { once: true })
      })
    }))
    const imageCache = new Map()
    await Promise.all(visibleImages.map(async (source) => {
      try {
        let dataUrl = source.currentSrc || source.src
        if (!dataUrl.startsWith('data:')) {
          const response = await fetch(dataUrl)
          if (!response.ok) throw new Error(`Could not load ${dataUrl}`)
          const blob = await response.blob()
          // SVGs can reference external resources and taint a canvas even when
          // the outer SVG was fetched successfully. Keep export inputs raster-only.
          if (!['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/avif'].includes(blob.type)) return
          dataUrl = await new Promise((resolve, reject) => {
            const reader = new FileReader()
            reader.onload = () => resolve(reader.result)
            reader.onerror = () => reject(reader.error)
            reader.readAsDataURL(blob)
          })
        } else if (!/^data:image\/(png|jpeg|webp|gif|avif);/i.test(dataUrl)) {
          return
        }
        const image = new Image()
        await new Promise((resolve, reject) => {
          image.onload = resolve
          image.onerror = reject
          image.src = dataUrl
        })
        imageCache.set(source, image)
      } catch (error) {
        console.warn('Skipping an image that could not be embedded in the export:', error)
      }
    }))

    const scale = Math.min(3, Math.max(2, window.devicePixelRatio || 1))
    const canvas = document.createElement('canvas')
    canvas.width = Math.ceil(width * scale)
    canvas.height = Math.ceil(height * scale)
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Could not create the diplomatic network image canvas')
    context.scale(scale, scale)
    colorProbe = document.createElement('span')
    document.body.appendChild(colorProbe)
    const paint = (value, fallback) => {
      context.fillStyle = fallback
      context.fillStyle = value || fallback
      if (context.fillStyle === fallback && value && value !== fallback) {
        colorProbe.style.color = ''
        colorProbe.style.color = value
        if (colorProbe.style.color) context.fillStyle = getComputedStyle(colorProbe).color
      }
      return context.fillStyle
    }
    const box = (element) => {
      const rect = element.getBoundingClientRect()
      return { x: rect.left - viewportBounds.left, y: rect.top - viewportBounds.top, width: rect.width, height: rect.height }
    }
    const roundedBox = (rect, radius, fill, stroke, lineWidth = 0) => {
      if (rect.width <= 0 || rect.height <= 0) return
      context.beginPath()
      context.roundRect(rect.x, rect.y, rect.width, rect.height, Math.min(radius, rect.width / 2, rect.height / 2))
      context.fillStyle = fill
      context.fill()
      if (stroke && lineWidth > 0) {
        context.strokeStyle = stroke
        context.lineWidth = lineWidth
        context.stroke()
      }
    }
    const drawText = (element) => {
      if (!element) return
      const text = element.textContent?.trim()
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
      const lineHeight = style.lineHeight === 'normal' ? fontSize * 1.3 : (parseFloat(style.lineHeight) || fontSize * 1.3)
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
      const verticalOffset = verticalAlign === 'center'
        ? Math.max(0, (rect.height - textHeight) / 2)
        : verticalAlign === 'flex-end' || verticalAlign === 'end'
        ? Math.max(0, rect.height - textHeight)
        : 0
      const horizontalAlign = flexLayout && style.justifyContent === 'center'
        ? 'center'
        : flexLayout && (style.justifyContent === 'flex-end' || style.justifyContent === 'end')
        ? 'right'
        : context.textAlign
      context.textAlign = horizontalAlign
      const textX = horizontalAlign === 'center'
        ? rect.x + rect.width / 2
        : horizontalAlign === 'right'
        ? rect.x + rect.width
        : rect.x
      visibleLines.forEach((line, index) => context.fillText(line, textX, rect.y + verticalOffset + index * lineHeight, rect.width))
      context.restore()
    }
    const drawImage = (source, contain = false) => {
      const image = imageCache.get(source)
      if (!image?.naturalWidth || !image.naturalHeight) return
      const rect = box(source)
      if (rect.width <= 0 || rect.height <= 0) return
      if (!contain) {
        context.drawImage(image, rect.x, rect.y, rect.width, rect.height)
        return
      }
      const factor = Math.min(rect.width / image.naturalWidth, rect.height / image.naturalHeight)
      const width = image.naturalWidth * factor
      const height = image.naturalHeight * factor
      context.drawImage(image, rect.x + (rect.width - width) / 2, rect.y + (rect.height - height) / 2, width, height)
    }

    context.fillStyle = paint(getComputedStyle(viewport).backgroundColor, '#101722')
    context.fillRect(0, 0, width, height)
    context.fillStyle = paint(getComputedStyle(document.documentElement).getPropertyValue('--color-border'), 'rgba(148, 163, 184, 0.18)')
    for (let x = 12; x < width; x += 24) for (let y = 12; y < height; y += 24) context.fillRect(x, y, 1, 1)

    const world = viewport.querySelector('.canvas-world')
    const transformValue = world ? getComputedStyle(world).transform : 'none'
    const transform = new DOMMatrixReadOnly(transformValue === 'none' ? undefined : transformValue)
    viewport.querySelectorAll('.connection-lines line').forEach((line) => {
      const sourceX1 = parseFloat(line.getAttribute('x1'))
      const sourceY1 = parseFloat(line.getAttribute('y1'))
      const sourceX2 = parseFloat(line.getAttribute('x2'))
      const sourceY2 = parseFloat(line.getAttribute('y2'))
      const x1 = transform.a * sourceX1 + transform.c * sourceY1 + transform.e
      const y1 = transform.b * sourceX1 + transform.d * sourceY1 + transform.f
      const x2 = transform.a * sourceX2 + transform.c * sourceY2 + transform.e
      const y2 = transform.b * sourceX2 + transform.d * sourceY2 + transform.f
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

    viewport.querySelectorAll('.canvas-card').forEach((wrapper) => {
      const card = wrapper.querySelector('.comparison-card')
      if (!card) return
      const rect = box(card)
      const footer = card.querySelector('.card-actions')
      if (footer) rect.height = Math.max(0, box(footer).y - rect.y)
      const style = getComputedStyle(card)
      roundedBox(rect, parseFloat(style.borderRadius) || 10, paint(style.backgroundColor, '#202d3d'), paint(style.borderColor, '#334155'), parseFloat(style.borderWidth) || 1)
      context.save()
      context.beginPath()
      context.roundRect(rect.x, rect.y, rect.width, rect.height, parseFloat(style.borderRadius) || 10)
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

      const headerElement = card.querySelector('.card-header') || card.querySelector('.card-title-toggle')
      if (headerElement) {
        const header = box(headerElement)
        const headerStyle = getComputedStyle(headerElement)
        context.fillStyle = paint(headerStyle.backgroundColor, 'rgba(0,0,0,0)')
        context.fillRect(header.x, header.y, header.width, header.height)
        const logo = card.querySelector('.organization-logo-source') || card.querySelector('.organization-logo')
        if (logo) {
          const source = logo.classList.contains('source-container') ? logo : logo.querySelector('.source-container') || logo
          const sourceStyle = getComputedStyle(source)
          roundedBox(box(source), parseFloat(sourceStyle.borderRadius) || 0, paint(sourceStyle.backgroundColor, '#ffffff'), paint(sourceStyle.borderColor, '#000000'), parseFloat(sourceStyle.borderWidth) || 0)
          const image = source.tagName === 'IMG' ? source : source.querySelector('img')
          if (image) drawImage(image, true)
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
          roundedBox(box(source), parseFloat(sourceStyle.borderRadius) || 0, paint(sourceStyle.backgroundColor, '#ffffff'), paint(sourceStyle.borderColor, '#000000'), parseFloat(sourceStyle.borderWidth) || 0)
          const image = source.querySelector('img')
          if (image) drawImage(image)
        })
      } else {
        drawText(card.querySelector('.empty-members'))
      }

      context.restore()
    })
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))
    if (!blob) throw new Error('Could not create the diplomatic network image')
    return blob
  } finally {
    colorProbe?.remove()
  }
}
