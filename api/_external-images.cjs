// Shared helpers for importing externally hosted images into the repository.
// Used by api/github.js (importExternalImage action) and by the
// approve-entry GitHub Actions workflow, so both paths behave identically.

const IMAGE_MIME_EXTENSIONS = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/avif': 'avif'
}

const MAX_IMAGE_BYTES = 5 * 1024 * 1024

function isExternalImageUrl(value) {
  return /^https?:\/\//i.test(String(value || '').trim())
}

function sanitizeImageName(name) {
  return (
    String(name || 'entry')
      .normalize('NFKC')
      .replace(/[^\p{L}\p{N}._-]+/gu, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 80) || 'entry'
  )
}

function isBlockedHostname(hostname) {
  return (
    !hostname ||
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    /^127\.|^10\.|^192\.168\.|^169\.254\.|^172\.(?:1[6-9]|2\d|3[01])\./.test(hostname) ||
    hostname === '::1' ||
    hostname === '[::1]'
  )
}

// Downloads a public HTTPS image and returns { buffer, extension, mimeType }.
// Throws a descriptive Error for invalid URLs, unsupported types and oversize files.
async function fetchExternalImage(url) {
  let imageUrl
  try {
    imageUrl = new URL(String(url || ''))
  } catch {
    throw new Error('Enter a valid external image URL.')
  }
  if (
    imageUrl.protocol !== 'https:' ||
    imageUrl.username ||
    imageUrl.password ||
    isBlockedHostname(imageUrl.hostname)
  ) {
    throw new Error('Only public HTTPS image URLs can be imported.')
  }
  // Image hosts commonly redirect to a CDN or a resized image. Follow those
  // redirects explicitly, validating every destination to keep the import
  // restricted to public HTTPS hosts.
  let response
  for (let redirects = 0; redirects <= 5; redirects += 1) {
    if (
      imageUrl.protocol !== 'https:' || imageUrl.username || imageUrl.password ||
      isBlockedHostname(imageUrl.hostname)
    ) {
      throw new Error('The external image redirected to a URL that cannot be imported.')
    }
    try {
      response = await fetch(imageUrl, {
        redirect: 'manual',
        signal: AbortSignal.timeout(15000)
      })
    } catch {
      throw new Error(`Could not reach the external image host (${imageUrl.hostname}). It may be unavailable or block server requests.`)
    }
    if (![301, 302, 303, 307, 308].includes(response.status)) break
    const location = response.headers.get('location')
    if (!location || redirects === 5) {
      throw new Error('The external image redirected too many times or returned an invalid redirect.')
    }
    try {
      imageUrl = new URL(location, imageUrl)
    } catch {
      throw new Error('The external image returned an invalid redirect URL.')
    }
  }
  if (!response.ok) throw new Error(`Could not fetch the external image (HTTP ${response.status}).`)
  const mimeType = (response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase()
  const extension = IMAGE_MIME_EXTENSIONS[mimeType]
  if (!extension) {
    throw new Error('The external URL did not return a supported JPEG, PNG, WebP, GIF, or AVIF image.')
  }
  const declaredLength = Number(response.headers.get('content-length') || 0)
  if (declaredLength > MAX_IMAGE_BYTES) {
    throw new Error('The external image exceeds the 5 MB import limit.')
  }
  const buffer = Buffer.from(await response.arrayBuffer())
  if (!buffer.length || buffer.length > MAX_IMAGE_BYTES) {
    throw new Error('The external image is empty or exceeds the 5 MB import limit.')
  }
  return { buffer, extension, mimeType }
}

function imageFieldsForEntry(isMicronation) {
  return isMicronation ? ['flag', 'flagEnhanced'] : ['logo']
}

// Replaces every external http(s) image URL in an entry — the root fields and
// all historical `periods` and v2 lineage stages — with the value returned by
// `replacer(url, { field, periodId })`. `ref` stubs, local paths and empty
// values are left untouched.
async function replaceExternalImages(entryData, isMicronation, replacer) {
  const fields = imageFieldsForEntry(isMicronation)
  const visit = async (holder, periodId) => {
    if (!holder || typeof holder !== 'object' || holder.ref) return
    for (const field of fields) {
      const value = String(holder[field] || '').trim()
      if (!isExternalImageUrl(value)) continue
      holder[field] = await replacer(value, { field, periodId })
    }
  }
  const walk = async (periods) => {
    for (const item of periods || []) {
      if (Array.isArray(item)) {
        await walk(item)
        continue
      }
      await visit(item, item && item.id)
    }
  }
  await visit(entryData, null)
  await walk(entryData.periods)
  for (const stage of entryData.historicalLineage?.stages || []) {
    await visit(stage?.period, stage?.id || stage?.period?.id)
  }
}

module.exports = {
  IMAGE_MIME_EXTENSIONS,
  MAX_IMAGE_BYTES,
  isExternalImageUrl,
  sanitizeImageName,
  fetchExternalImage,
  imageFieldsForEntry,
  replaceExternalImages
}
