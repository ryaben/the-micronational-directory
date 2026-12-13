import { HISTORICAL_LINEAGE_LAYOUT } from '../constants/historicalLineage.js'
import { layoutEndSeconds, layoutStartSeconds } from './historicalLineageLayout.js'

const SECONDS_PER_YEAR = 365.25 * 24 * 60 * 60

// Time axis shared by every lane/card computation: content range derived from
// the on-timeline nodes, padded margins, and the x<->seconds mapping.
export function buildTimeAxis({ nodes, currentStageId, cardWidth, hasContainer }) {
  const now = Math.floor(Date.now() / 1000)
  let min = Infinity
  let max = -Infinity
  let hasOpenEnded = false
  // External sovereign and constituent stages are context for this entry;
  // their lifespans must not expand the entry's timeline.
  for (const node of nodes) {
    const start = layoutStartSeconds(node)
    const end = layoutEndSeconds(node)
    if (start != null) min = Math.min(min, start)
    if (end != null) max = Math.max(max, end)
    else if (start != null || node.current || String(node.lineageId) === String(currentStageId)) {
      hasOpenEnded = true
    }
  }
  if (!Number.isFinite(min)) min = now - 10 * SECONDS_PER_YEAR
  if (hasOpenEnded) max = Math.max(max, now)
  if (!Number.isFinite(max) || max <= min) max = min + 10 * SECONDS_PER_YEAR
  const span = max - min
  const pad = Math.max(span * 0.05, 20 * 24 * 60 * 60)
  const axisMin = min - span * 0.1
  const axisMax = max + pad
  const spanYears = (axisMax - axisMin) / SECONDS_PER_YEAR
  const pxPerYear = Math.max(140, 2400 / Math.max(spanYears, 0.5))
  const timeWidth = spanYears * pxPerYear
  const leftMargin = 60
  const worldWidth =
    leftMargin + timeWidth + cardWidth + (hasContainer ? cardWidth + 140 : 80)
  const xFor = (seconds) =>
    leftMargin + ((seconds - axisMin) / (axisMax - axisMin)) * timeWidth
  const secondsForX = (x) =>
    axisMin + ((x - leftMargin) / timeWidth) * (axisMax - axisMin)
  return {
    axisMin,
    axisMax,
    contentMin: min,
    contentMax: max,
    xFor,
    secondsForX,
    worldWidth,
    timeWidth,
    pxPerSecond: timeWidth / Math.max(axisMax - axisMin, 1),
    now,
    hasOpenEnded
  }
}

// Lane assignment for every node: sovereign lanes are pinned first, then
// regular branches pack by predecessor links, split anchors, and occurrence
// ownership. In-map constituent relations then reorder lanes so sovereigns
// sit above their constituents.
export function buildLaneIndexById({
  timeAxis,
  layoutNodes,
  insideContainerNodes,
  effectiveLinks,
  inMapSovereignTargetsById,
  hasContainer
}) {
  const axis = timeAxis
  // Inside-container members take part in lane packing like any other node:
  // overlapping constituents get their own lane instead of stacking in a
  // single column inside the container box.
  // Constituent stages of different entries are different micronations: they
  // must not share a lane just because their eras happen to be sequential.
  // Stages of the same entry keep packing together as usual.
  const constituentKeyOf = (node) =>
    node?.containerKind === 'constituent'
      ? String(
          node.constituentEntry?.id ||
            node.constituentEntry?.directoryId ||
            node.constituentEntryName ||
            ''
        )
      : ''
  const items = [...layoutNodes, ...insideContainerNodes]
    .map((node) => {
      const id = String(node.lineageId)
      const rawStart = layoutStartSeconds(node)
      const rawEnd = layoutEndSeconds(node)
      const start = rawStart ?? axis.axisMin
      const end = rawEnd == null ? axis.now : Math.max(rawEnd, start)
      return { node, id, start, end, constituentKey: constituentKeyOf(node) }
    })
    .sort((a, b) => a.start - b.start || a.end - b.end || a.id.localeCompare(b.id))
  const infoById = new Map(items.map((item) => [item.id, item]))
  const predecessorsById = new Map()
  const laneAnchorById = new Map()
  for (const link of effectiveLinks) {
    const to = String(link.to)
    if (!predecessorsById.has(to)) predecessorsById.set(to, [])
    predecessorsById.get(to).push({
      id: String(link.from),
      relation: link.relation || 'continuity'
    })
    if ((link.relation || 'continuity') === 'split' && link.laneAnchor != null && link.laneAnchor !== '') {
      laneAnchorById.set(to, String(link.laneAnchor))
    }
  }
  const lanes = []
  const laneOf = new Map()
  const parentSovereignItems = items.filter((item) => item.node.containerKind === 'parent')
  const hasConstituentBranch = hasContainer ||
    items.some((item) => item.node.containerKind === 'constituent')
  const sovereignItems = parentSovereignItems.length
    ? parentSovereignItems
    : hasConstituentBranch
      ? items.filter((item) => !item.node.containerParent && !item.node.containerKind)
      : []
  const sovereignGroups = new Map()
  const sovereignEntryKey = (node) =>
    node.constituentEntry?.id || node.constituentEntry?.directoryId ||
    node.constituentEntryName || 'own-entry'
  for (const item of sovereignItems) {
    const key = item.node.containerKind === 'parent' ? sovereignEntryKey(item.node) : 'own-entry'
    if (!sovereignGroups.has(key)) sovereignGroups.set(key, [])
    sovereignGroups.get(key).push(item)
  }
  for (const group of sovereignGroups.values()) {
    const lane = lanes.length
    lanes.push({ lastEnd: Math.max(...group.map((item) => item.end)) })
    for (const item of group) laneOf.set(item.id, lane)
  }
  const sovereignLaneCount = lanes.length
  const pinnedIds = new Set(sovereignItems.map((item) => item.id))
  for (const item of items) {
    if (pinnedIds.has(item.id)) continue
    const predecessors = predecessorsById.get(item.id) || []
    const splitOnly =
      predecessors.length > 0 && predecessors.every((pred) => pred.relation === 'split')
    const fusionTarget = predecessors.some((pred) => pred.relation === 'fusion')
    const startsSeparateLane = splitOnly || fusionTarget
    // Repeated appearances belong to the same historical branch as the stage
    // they mirror. Their incoming split edge describes the event, not their lane.
    const occurrenceOwner = item.node.occurrence
      ? infoById.get(String(item.node.occurrenceStageId))
      : null
    const occurrenceLane = occurrenceOwner
      ? laneOf.get(occurrenceOwner.id)
      : undefined
    const occurrenceLaneIsSovereign = occurrenceLane != null && occurrenceLane < sovereignLaneCount
    let preferred = -1
    let bestEnd = -Infinity
    if (occurrenceLane == null && !startsSeparateLane) {
      for (const pred of predecessors) {
        if (pred.relation === 'split') continue
        const predecessor = infoById.get(pred.id)
        const predecessorLane = predecessor ? laneOf.get(predecessor.id) : undefined
        if (predecessorLane == null || predecessor.end <= bestEnd) continue
        if (predecessorLane != null && predecessorLane < sovereignLaneCount) continue
        bestEnd = predecessor.end
        preferred = predecessorLane
      }
    }
    const laneFits = (laneIndex) =>
      lanes[laneIndex].lastEnd <= item.start + HISTORICAL_LINEAGE_LAYOUT.laneSuccessionToleranceSeconds &&
      (!item.constituentKey ||
        !lanes[laneIndex].constituentKey ||
        lanes[laneIndex].constituentKey === item.constituentKey)
    let lane =
      occurrenceLane != null && (occurrenceLaneIsSovereign || laneFits(occurrenceLane))
        ? occurrenceLane
        : !startsSeparateLane && preferred >= 0 && laneFits(preferred)
        ? preferred
        : lanes.findIndex(
            (entry, index) => index >= sovereignLaneCount && laneFits(index)
          )
    // A split target pinned to a user-chosen lane joins that lane instead of
    // always starting a new one. Sovereign lanes are never valid anchors.
    const anchorLane = splitOnly && laneAnchorById.has(item.id)
      ? laneOf.get(laneAnchorById.get(item.id))
      : undefined
    if (lane < 0 || (startsSeparateLane && occurrenceLane == null)) {
      if (
        anchorLane != null &&
        anchorLane >= sovereignLaneCount &&
        laneFits(anchorLane)
      ) {
        lane = anchorLane
      } else {
        lane = lanes.length
        lanes.push({ lastEnd: -Infinity })
      }
    }
    lanes[lane].lastEnd = Math.max(lanes[lane].lastEnd, item.end)
    if (item.constituentKey && !lanes[lane].constituentKey) {
      lanes[lane].constituentKey = item.constituentKey
    }
    laneOf.set(item.id, lane)
  }

  // In-map constituent relations order lanes like imported sovereign
  // containers: the sovereign stage sits above its constituents. When the
  // constituent's whole lane sits on or above the sovereign's lane, the
  // entire lane moves below the sovereign lane so the branch (and its links)
  // stays intact. Constituents sharing the sovereign's lane move to a shelf
  // lane right below it.
  const relocateLane = (src, dst) => {
    const [moved] = lanes.splice(src, 1)
    lanes.splice(dst, 0, moved)
    const next = new Map()
    for (const [id, lane] of laneOf) {
      let nextLane = lane === src ? dst : lane > src ? lane - 1 : lane
      if (lane !== src && nextLane >= dst) nextLane += 1
      next.set(id, nextLane)
    }
    laneOf.clear()
    for (const [id, lane] of next) laneOf.set(id, lane)
  }
  const sovereignTargets = new Map()
  for (const [sovereignId, constIds] of inMapSovereignTargetsById) {
    if (![...constIds].some((id) => laneOf.has(id)) || !laneOf.has(sovereignId)) continue
    sovereignTargets.set(sovereignId, constIds)
  }
  let laneRepairGuard = 0
  let laneRepairChanged = true
  while (laneRepairChanged && laneRepairGuard++ < 100) {
    laneRepairChanged = false
    for (const [sovereignId, constIds] of sovereignTargets) {
      const sovereignLane = laneOf.get(sovereignId)
      if (sovereignLane == null) continue
      const above = [...constIds].filter((id) => {
        const lane = laneOf.get(id)
        return lane != null && lane < sovereignLane
      })
      if (above.length) {
        // dst is the post-removal index: the moved lane lands immediately
        // below the sovereign lane (which shifts down by one on removal).
        relocateLane(laneOf.get(above[0]), sovereignLane)
        laneRepairChanged = true
        continue
      }
      const sameLane = [...constIds].filter((id) => laneOf.get(id) === sovereignLane)
      if (!sameLane.length) continue
      const shelfLane = sovereignLane + 1
      lanes.splice(shelfLane, 0, { lastEnd: -Infinity })
      for (const [id, lane] of laneOf) {
        if (lane >= shelfLane) laneOf.set(id, lane + 1)
      }
      for (const id of sameLane) laneOf.set(id, shelfLane)
      lanes[shelfLane].lastEnd = Math.max(
        ...sameLane.map((id) => infoById.get(id)?.end ?? -Infinity)
      )
      laneRepairChanged = true
    }
  }
  return { laneOf, laneCount: lanes.length, sovereignLaneCount }
}

// Lanes the user can pin a split branch to. Sovereign lanes (foreign parent
// stages and the entry's own sovereign branch) are excluded: their first
// `sovereignLaneCount` lanes are pinned before regular branches are assigned.
export function buildLaneOptions({ laneIndexById, layoutNodes, fallbackName }) {
  const { laneOf, sovereignLaneCount } = laneIndexById
  const byLane = new Map()
  for (const node of layoutNodes) {
    if (node.contextOnly || node.system || node.containerParent) continue
    const lane = laneOf.get(String(node.lineageId))
    if (lane == null || lane < sovereignLaneCount) continue
    if (!byLane.has(lane)) byLane.set(lane, [])
    byLane.get(lane).push(node)
  }
  return [...byLane.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([lane, nodes]) => {
      const representative = [...nodes].sort((a, b) => {
        const rank = (node) =>
          (node.occurrence ? 2 : 0) + (node.contextOnly || node.system ? 1 : 0)
        return (
          rank(a) - rank(b) ||
          (layoutStartSeconds(a) ?? Infinity) - (layoutStartSeconds(b) ?? Infinity) ||
          String(a.lineageId).localeCompare(String(b.lineageId))
        )
      })[0]
      return {
        lane,
        anchorId: String(representative.lineageId),
        label: [representative.nameMain || fallbackName, representative.nameTitle]
          .filter(Boolean)
          .join(', ')
      }
    })
}

// Cards are vertically centered inside their lane band: the offset is half
// the leftover space once the tallest measured card is accounted for.
export function laneCardHeight(cardHeights, readOnly) {
  const heights = Object.values(cardHeights)
  return heights.length ? Math.max(...heights) : (readOnly ? 102 : 150)
}

export function laneCardOffset(cardHeight) {
  return Math.max(0, Math.round((HISTORICAL_LINEAGE_LAYOUT.rowGap - cardHeight) / 2))
}

export function containerMetrics(hasContainer, cardOffset) {
  if (!hasContainer) return null
  return { parentTop: 30 + cardOffset, cardOffset }
}

export function worldHeight({ laneIndexById, containerMetrics: metrics, readOnly, nodeCount }) {
  const axisStrip = 46
  const count = laneIndexById.laneCount
  const sovereignCount = laneIndexById.sovereignLaneCount
  let base
  if (readOnly || metrics || sovereignCount) {
    if (metrics || sovereignCount) {
      base = Math.max(
        380,
        (count - 1) * HISTORICAL_LINEAGE_LAYOUT.rowGap + 30 + axisStrip + 200
      )
    } else {
      base = Math.max(380, count * HISTORICAL_LINEAGE_LAYOUT.rowGap + axisStrip + 80)
    }
  } else {
    base = Math.max(1800, nodeCount * HISTORICAL_LINEAGE_LAYOUT.rowGap + 240)
  }
  return base
}

export function buildLaneOrigins({ laneIndexById, metrics, worldHeight: height, cardOffset }) {
  const count = laneIndexById.laneCount
  const sovereignCount = laneIndexById.sovereignLaneCount
  if (metrics || sovereignCount) {
    const parentTop = metrics?.parentTop ?? 30 + cardOffset
    return Array.from({ length: count }, (_, index) =>
      parentTop + index * HISTORICAL_LINEAGE_LAYOUT.rowGap
    )
  }
  const available = Math.max(0, height - 46 - 40)
  const startY = Math.max(30, Math.round((available - count * HISTORICAL_LINEAGE_LAYOUT.rowGap) / 2))
  return Array.from({ length: count }, (_, index) => startY + index * HISTORICAL_LINEAGE_LAYOUT.rowGap + cardOffset)
}

// Subtle alternating background bands, one per lane, so adjacent lanes are
// easier to tell apart. Lane origins sit `cardOffset` below each band top.
export function buildLaneBands({
  laneOrigins,
  timeAxis,
  mapNodes,
  cardPositions,
  cardWidths,
  cardWidth,
  worldWidth,
  cardOffset
}) {
  const origins = laneOrigins
  if (!origins.length) return []
  const axis = timeAxis
  const leftOverhang = Math.max(0, axis.xFor(axis.contentMin))
  let contentRight = axis.xFor(axis.contentMax)
  for (const node of mapNodes) {
    const id = String(node.lineageId)
    const pos = cardPositions[id]
    if (!pos) continue
    const width = cardWidths[id] ?? cardWidth
    contentRight = Math.max(contentRight, pos.x + width)
  }
  const bandWidth = Math.min(worldWidth, Math.round(contentRight + leftOverhang))
  const tops = origins.map((origin) => Math.max(0, origin - cardOffset))
  return tops
    .map((top, index) => ({
      index,
      top,
      height: HISTORICAL_LINEAGE_LAYOUT.rowGap,
      width: bandWidth
    }))
    .filter((band) => band.height > 0)
}
