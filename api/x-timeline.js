const ACCOUNT = 'the_micro_direc'

async function fetchJson(url) {
  const result = await fetch(url, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(10000)
  })
  if (!result.ok) throw new Error(`FxTwitter responded ${result.status}`)
  return result.json()
}

module.exports = async function handler(request, response) {
  if (request.method !== 'GET') {
    response.setHeader('Allow', 'GET')
    return response.status(405).json({ error: 'Method not allowed' })
  }

  response.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=3600')

  const toIds = (payload) =>
    (payload.results || [])
      .filter((item) => item?.type === 'status' && item.id)
      .map((item) => String(item.id))
      .slice(0, 10)

  const endpoints = [
    `https://api.fxtwitter.com/2/profile/${ACCOUNT}/media?count=10`,
    `https://api.fxtwitter.com/2/profile/${ACCOUNT}/statuses?count=10`
  ]

  let lastError
  for (const url of endpoints) {
    try {
      const payload = await fetchJson(url)
      const ids = toIds(payload)
      if (ids.length) return response.status(200).json(ids)
      lastError = new Error('FxTwitter returned no statuses')
    } catch (error) {
      lastError = error
      console.warn(`x-timeline: ${url} failed:`, error.message)
    }
  }

  console.error('x-timeline: all FxTwitter endpoints failed:', lastError?.message)
  return response.status(502).json({ error: 'Could not load X timeline' })
}
