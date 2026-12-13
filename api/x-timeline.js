const ACCOUNT = 'the_micro_direc'

async function fetchJson(url) {
  const result = await fetch(url, { headers: { Accept: 'application/json' } })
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

  try {
    let payload
    try {
      payload = await fetchJson(
        `https://api.fxtwitter.com/2/profile/${ACCOUNT}/statuses?count=10`
      )
    } catch {
      payload = await fetchJson(
        `https://api.fxtwitter.com/2/profile/${ACCOUNT}/media?count=10`
      )
    }

    return response.status(200).json(toIds(payload))
  } catch {
    return response.status(502).json({ error: 'Could not load X timeline' })
  }
}
