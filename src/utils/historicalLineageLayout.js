export function dateSeconds(value) {
  if (value instanceof Date) {
    const time = value.getTime()
    return Number.isNaN(time) ? null : Math.floor(time / 1000)
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? (value < 1e12 ? value : Math.floor(value / 1000)) : null
  }
  const seconds = value?._seconds ?? value?.seconds
  if (seconds != null) {
    const numeric = Number(seconds)
    return Number.isFinite(numeric) ? numeric : null
  }
  if (value == null || value === '') return null
  const parsed = new Date(value)
  return Number.isNaN(parsed.getTime()) ? null : Math.floor(parsed.getTime() / 1000)
}

export function layoutStartSeconds(node) {
  return dateSeconds(node.from ?? node.foundationDate ?? node.start)
}

export function layoutEndSeconds(node) {
  return dateSeconds(node.to ?? node.dissolutionDate ?? node.defunctionDate ?? node.end)
}

export function buildStateTabMap({ nodes, links, isStaged, hasInMapSovereign = false, inMapSovereignIds = null, sovereignStageIds = null }) {
  const hasSovereignContainer = nodes.some((node) => node.containerKind === 'parent')
  const hasConstituentBranches = nodes.some((node) => node.containerKind === 'constituent')
  const hasSovereignContext = hasSovereignContainer || hasInMapSovereign
  const ownMembershipIsActive = (node) => {
    const values = Array.isArray(node.constituentOf) ? node.constituentOf : [node.constituentOf]
    const start = layoutStartSeconds(node)
    const end = layoutEndSeconds(node)
    return values.some((value) => {
      if (!value) return false
      const phases = Array.isArray(value?.phases) && value.phases.length
        ? value.phases
        : [value]
      return phases.some((phase) => {
        const from = dateSeconds(phase?.from ?? phase?.joinedDate ?? phase?.foundationDate)
        const to = dateSeconds(phase?.to ?? phase?.leftDate ?? phase?.dissolutionDate)
        return (start ?? -Infinity) < (to ?? Infinity) && (end ?? Infinity) > (from ?? -Infinity)
      })
    })
  }
  const roleFor = (node) => {
    if (node.containerKind === 'parent') return 'sovereign'
    // An in-map sovereign (a stage/occurrence sovereign over another branch
    // of the same project) is marked even when it is itself a constituent of
    // an imported sovereign during other phases — including injected
    // constituent nodes, which would otherwise always report 'constituent'.
    if (inMapSovereignIds?.has(String(node.lineageId))) return 'sovereign'
    if (node.containerKind === 'constituent') return 'constituent'
    if (hasConstituentBranches) return 'sovereign'
    if (hasSovereignContext && ownMembershipIsActive(node)) return 'constituent'
    return ''
  }
  const cohortFor = (node, role) =>
    `${role}:${node.containerParent || (inMapSovereignIds?.has(String(node.lineageId)) ? `inmap:${node.lineageId}` : 'own')}:${node.constituentEntry?.id || node.constituentEntryName || ''}`
  const groups = new Map()

  for (const node of nodes) {
    const role = roleFor(node)
    if (!role) continue
    const cohort = cohortFor(node, role)
    if (!groups.has(cohort)) groups.set(cohort, { role, nodes: new Map() })
    groups.get(cohort).nodes.set(String(node.lineageId), node)
  }

  const tabs = new Map()
  for (const { role, nodes: groupNodes } of groups.values()) {
    const incoming = new Set()
    const outgoing = new Map()
    for (const link of links) {
      const from = String(link.from)
      const to = String(link.to)
      if (!groupNodes.has(from) || !groupNodes.has(to) || link.relation === 'split') continue
      incoming.add(to)
      if (!outgoing.has(from)) outgoing.set(from, [])
      outgoing.get(from).push(to)
    }

    const roots = [...groupNodes.keys()].filter((id) => !incoming.has(id))
    for (const rootId of roots) {
      const branch = new Set()
      const pending = [rootId]
      while (pending.length) {
        const id = pending.pop()
        if (branch.has(id)) continue
        branch.add(id)
        pending.push(...(outgoing.get(id) || []))
      }
      const branchNodes = [...branch].map((id) => groupNodes.get(id)).filter(Boolean)
      const qualifies = role === 'sovereign'
        ? (groupNodes.get(rootId)?.containerKind !== 'parent' || branchNodes.some((node) => node.containerInside))
        : branchNodes.some((node) => node.containerInside || ownMembershipIsActive(node))
      // The sovereign tab belongs on the stage the container band actually
      // wraps (the membership-era stage), not blindly on the earliest stage
      // of the branch — e.g. a federation stage, not the kingdom that
      // preceded it.
      const stagedBranch = branchNodes
        .filter(isStaged)
        .sort((a, b) => (layoutStartSeconds(a) ?? Infinity) - (layoutStartSeconds(b) ?? Infinity))
      const visibleStages = stagedBranch.find((node) =>
        sovereignStageIds?.has(String(node.lineageId))
      ) || stagedBranch[0]
      if (!qualifies) continue
      if (role === 'constituent') {
        for (const node of branchNodes.filter(isStaged)) {
          const isConstituent = node.containerKind === 'constituent'
            ? node.containerInside
            : ownMembershipIsActive(node)
          if (isConstituent) tabs.set(String(node.lineageId), role)
        }
      } else if (visibleStages) {
        tabs.set(String(visibleStages.lineageId), role)
        // A sovereign entry can anchor containers on several of its stages
        // (consecutive eras covered by one membership) — every anchored stage
        // in the branch carries the tab, not just the first.
        for (const node of stagedBranch) {
          if (sovereignStageIds?.has(String(node.lineageId))) {
            tabs.set(String(node.lineageId), role)
          }
        }
      }
    }
  }
  return tabs
}

export function hasHistoricalLineagePath(links, fromId, toId) {
  const target = String(toId)
  const visited = new Set()
  const pending = [String(fromId)]
  while (pending.length) {
    const id = pending.pop()
    if (id === target) return true
    if (visited.has(id)) continue
    visited.add(id)
    for (const link of links) {
      if (String(link.from) === id) pending.push(String(link.to))
    }
  }
  return false
}

export const LINEAGE_MINI_STATE_TAB_MIN_WIDTH = 112
export const LINEAGE_MINI_DUAL_TAB_MIN_WIDTH = 150
// A sovereign node that is also a constituent shows both state tabs, but only
// when the card is wide enough to hold them side by side.
export const LINEAGE_DUAL_STATE_TAB_MIN_WIDTH = 300

export function stateTabRoleFor(stateTabById, node) {
  return stateTabById.get(String(node.lineageId)) || ''
}

// A sovereign mini takes its own container color; the constituent parent
// color only styles the constituent tab/strip.
export function miniContainerColorFor(node, {
  role,
  containerColorById,
  containerParentName,
  containerParentColor
}) {
  if (role === 'sovereign') {
    return containerColorById.get(String(node.lineageId)) ||
      containerColorById.get(String(node.containerParent)) || ''
  }
  return containerParentColor(node) ||
    containerColorById.get(String(node.lineageId)) ||
    containerColorById.get(String(node.containerParent)) || ''
}

// Coverage strips are opaque so they fully replace whatever container color
// the card/mini background carries underneath. Full cards are transparent, so
// their strips render below the card; minis have an opaque background, so
// theirs render on top.
export function coverageLayersFor(node, { isMini, coverages }) {
  return {
    under: isMini ? [] : coverages,
    over: isMini ? coverages : []
  }
}

export function miniContainerParentFor(node, {
  role,
  containerParentName,
  containerParentColor,
  miniWidth
}) {
  const name = containerParentName(node)
  if (!name || role !== 'sovereign') return { name: '', color: '' }
  return miniWidth >= LINEAGE_MINI_DUAL_TAB_MIN_WIDTH
    ? { name, color: containerParentColor(node) }
    : { name: '', color: '' }
}

export function showMiniStateTabFor(node, { role, miniWidth }) {
  return Boolean(role && miniWidth >= LINEAGE_MINI_STATE_TAB_MIN_WIDTH)
}

export function cardContainerParentFor(node, {
  role,
  containerParentName,
  containerParentColor,
  cardWidth
}) {
  const name = containerParentName(node)
  if (!name) return { name: '', color: '' }
  if (role === 'sovereign' && cardWidth < LINEAGE_DUAL_STATE_TAB_MIN_WIDTH) {
    return { name: '', color: '' }
  }
  return { name, color: containerParentColor(node) }
}

export function roundedPolygonPath(points, radius, fmt = (value) => value) {
  const count = points.length
  if (count < 3) return ''
  const corners = points.map((point, index) => {
    const prev = points[(index - 1 + count) % count]
    const next = points[(index + 1) % count]
    const inX = point[0] - prev[0]
    const inY = point[1] - prev[1]
    const outX = next[0] - point[0]
    const outY = next[1] - point[1]
    const inLen = Math.hypot(inX, inY) || 1
    const outLen = Math.hypot(outX, outY) || 1
    const r = Math.min(radius, inLen / 2, outLen / 2)
    return {
      point,
      before: [point[0] - (inX / inLen) * r, point[1] - (inY / inLen) * r],
      after: [point[0] + (outX / outLen) * r, point[1] + (outY / outLen) * r]
    }
  })
  const last = corners[count - 1]
  let path = `M ${fmt(last.after[0])} ${fmt(last.after[1])}`
  for (const corner of corners) {
    path += ` L ${fmt(corner.before[0])} ${fmt(corner.before[1])} Q ${fmt(corner.point[0])} ${fmt(corner.point[1])} ${fmt(corner.after[0])} ${fmt(corner.after[1])}`
  }
  return `${path} Z`
}
