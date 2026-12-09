const SPLIT_RELATION = 'split'

/**
 * Return terminal lineage instances. An occurrence can terminate an entry's
 * path while still mirroring its owning stage, so its ID is eligible here even
 * though it is not a directory stage. Continuity, refoundation, and split
 * links advance a path. An occurrence only counts as an endpoint when no
 * later stage or occurrence follows it, regardless of the relation type.
 */
export function historicalLineageTerminalIds(nodes = [], links = [], currentId = '') {
  const currentKey = String(currentId || '')
  const normalizeId = (value) => {
    const id = String(value ?? '')
    return id === '$current' ? currentKey : id
  }
  const nodeById = new Map()
  for (const node of nodes || []) {
    const id = normalizeId(node?.lineageId ?? node?.id)
    if (id) nodeById.set(id, node)
  }
  if (currentKey && !nodeById.has(currentKey)) {
    nodeById.set(currentKey, { lineageId: currentKey, currentRoot: true })
  }

  const outgoing = new Map()
  for (const link of links || []) {
    const from = normalizeId(link?.from)
    const to = normalizeId(link?.to)
    if (!from || !to || from === to) continue
    const edges = outgoing.get(from) || []
    edges.push({ to, relation: link.relation || link.linkType || link.type || 'continuity' })
    outgoing.set(from, edges)
  }

  const hasContinuation = (startId) => {
    const visited = new Set([startId])
    const pending = [startId]
    while (pending.length) {
      const from = pending.shift()
      for (const edge of outgoing.get(from) || []) {
        const target = nodeById.get(edge.to)
        // A cross-entry edge can point outside the loaded subgraph; it still
        // means this node is not a historical endpoint.
        if (!target) return true
        if (target.occurrence) {
          // A later appearance supersedes the earlier instance on this path.
          return true
        }
        if (target.contextOnly || target.containerParent) {
          if (visited.has(edge.to)) continue
          visited.add(edge.to)
          pending.push(edge.to)
          continue
        }
        // Continuity, refoundation, and split all move the path forward.
        return true
      }
    }
    return false
  }

  return new Set(
    [...nodeById.entries()]
      .filter(([id, node]) =>
        !node.contextOnly && !node.containerParent && !hasContinuation(id)
      )
      .map(([id]) => id)
  )
}

/** Find terminals reachable through the graph, treating occurrences as nodes. */
export function reachableLineageTerminalIds(startId, terminalIds, links = [], currentId = '') {
  const normalizeId = (value) => {
    const id = String(value ?? '')
    return id === '$current' ? String(currentId || '') : id
  }
  const terminals = new Set([...terminalIds].map(normalizeId))
  const pending = [normalizeId(startId)]
  const visited = new Set()
  const reachable = new Set()
  while (pending.length) {
    const id = pending.shift()
    if (!id || visited.has(id)) continue
    visited.add(id)
    if (terminals.has(id)) reachable.add(id)
    for (const link of links || []) {
      if (normalizeId(link?.from) === id) pending.push(normalizeId(link?.to))
    }
  }
  return reachable
}

/** Find terminals on the source's main path, ignoring split edges to stages. */
export function reachableMainPathTerminalIds(startId, terminalIds, nodes = [], links = [], currentId = '') {
  const normalizeId = (value) => {
    const id = String(value ?? '')
    return id === '$current' ? String(currentId || '') : id
  }
  const terminals = new Set([...terminalIds].map(normalizeId))
  const nodeById = new Map((nodes || []).map((node) => [
    normalizeId(node?.lineageId ?? node?.id), node
  ]))
  const pending = [normalizeId(startId)]
  const visited = new Set()
  const reachable = new Set()
  while (pending.length) {
    const id = pending.shift()
    if (!id || visited.has(id)) continue
    visited.add(id)
    if (terminals.has(id)) reachable.add(id)
    for (const link of links || []) {
      if (normalizeId(link?.from) !== id) continue
      const next = normalizeId(link?.to)
      const target = nodeById.get(next)
      const relation = link?.relation || link?.linkType || link?.type || 'continuity'
      if (relation === SPLIT_RELATION && target && !target.occurrence) continue
      pending.push(next)
    }
  }
  return reachable
}

/** Return the weakly connected component containing the root stage. */
export function connectedLineageIds(rootId, nodes = [], links = []) {
  const root = String(rootId || '')
  const known = new Set((nodes || []).map((node) => String(node?.lineageId ?? node?.id ?? '')).filter(Boolean))
  if (root) known.add(root)
  const adjacent = new Map()
  for (const link of links || []) {
    const from = String(link?.from ?? '') === '$current' ? root : String(link?.from ?? '')
    const to = String(link?.to ?? '') === '$current' ? root : String(link?.to ?? '')
    if (!known.has(from) || !known.has(to) || from === to) continue
    adjacent.set(from, [...(adjacent.get(from) || []), to])
    adjacent.set(to, [...(adjacent.get(to) || []), from])
  }
  const connected = new Set(root ? [root] : [])
  const pending = root ? [root] : []
  while (pending.length) {
    for (const next of adjacent.get(pending.shift()) || []) {
      if (connected.has(next)) continue
      connected.add(next)
      pending.push(next)
    }
  }
  return connected
}
