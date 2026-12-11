const SNAPSHOT_VERSION = 1

export function downloadLineageSnapshot(snapshot, fileName) {
  const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: 'text/plain' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = fileName
  anchor.click()
  URL.revokeObjectURL(url)
}

function reviveDate(value) {
  if (typeof value !== 'string' || !value) return value
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date
}

export function parseLineageSnapshot(text) {
  let data
  try {
    data = JSON.parse(text)
  } catch {
    throw new Error('invalid-snapshot')
  }
  if (!data || !Array.isArray(data.nodes) || !Array.isArray(data.links)) {
    throw new Error('invalid-snapshot')
  }
  return {
    version: SNAPSHOT_VERSION,
    entryType: data.entryType === 'organization' ? 'organization' : 'micronation',
    currentStageId: String(data.currentStageId || ''),
    currentStage: data.currentStage && typeof data.currentStage === 'object'
      ? {
          ...(data.currentStage || {}),
          from: reviveDate(data.currentStage.from),
          to: reviveDate(data.currentStage.to)
        }
      : null,
    nodes: data.nodes.map((node) => ({
      ...(node || {}),
      from: reviveDate(node?.from),
      to: reviveDate(node?.to)
    })),
    links: data.links.map((link) => ({ ...(link || {}) }))
  }
}

export function lineageSnapshotToDraft(snapshot, currentStageId, entryId = '') {
  const targetCurrent = String(currentStageId || '')
  const nodes = (snapshot?.nodes || []).map((node) => ({ ...(node || {}) }))
  let oldCurrent = String(snapshot?.currentStageId || '')
  if (!oldCurrent) {
    oldCurrent = String(nodes.find((node) => node.current)?.lineageId || '')
  }
  const isOldCurrent = (value) => Boolean(oldCurrent) && String(value ?? '') === oldCurrent
  const remapId = (value) => {
    const id = String(value ?? '')
    return id === '$current' || isOldCurrent(id) ? targetCurrent : value
  }
  for (const node of nodes) {
    node.from = reviveDate(node.from)
    node.to = reviveDate(node.to)
    if (isOldCurrent(node.lineageId) || isOldCurrent(node.id)) {
      node.lineageId = targetCurrent
      if (node.id != null) node.id = targetCurrent
      node.current = true
      node.entryId = entryId || ''
    } else {
      // Stage entryIds point at the entry the snapshot came from; drop them so
      // the loaded map does not claim stages of unrelated directory entries.
      node.entryId = ''
    }
    if (isOldCurrent(node.occurrenceStageId)) node.occurrenceStageId = targetCurrent
  }
  const links = (snapshot?.links || []).map((link) => ({
    ...link,
    from: remapId(link.from),
    to: remapId(link.to)
  }))
  return { nodes, links }
}
