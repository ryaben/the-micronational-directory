import {
  DEFAULT_HISTORICAL_LINEAGE_RELATION,
  HISTORICAL_LINEAGE_INNER_LINK_RELATIONS,
  HISTORICAL_LINEAGE_LAYOUT,
  HISTORICAL_LINEAGE_RELATIONS_BY_TYPE
} from '../constants/historicalLineage.js'
import { layoutEndSeconds, layoutStartSeconds } from './historicalLineageLayout.js'

// Stages whose visible time span is narrower than a full card collapse into a
// "mini" slab. Candidates are bounded historical stages (never current,
// context, or unbounded); their width is clamped by the next card on the same
// lane so minis never overlap regular cards.
export function buildMiniStageInfo({
  allNodes,
  currentStageId,
  timeAxis,
  laneIndexById,
  cardPositions,
  cardWidth
}) {
  const map = new Map()
  const axis = timeAxis
  const { laneOf } = laneIndexById
  const candidates = []
  for (const node of allNodes) {
    if (node.current || node.contextOnly || String(node.lineageId) === String(currentStageId))
      continue
    const id = String(node.lineageId)
    const start = layoutStartSeconds(node)
    const end = layoutEndSeconds(node)
    if (start == null || end == null || end <= start) continue
    const posX = cardPositions[id]?.x
    // When a foreign stage starts before axisMin, cardPositions clamps its left
    // edge to 40px; evaluate its visible span from that clamped x so it collapses
    // to a minimal card instead of overlapping the next stage.
    const spanPx =
      posX != null ? Math.max(0, axis.xFor(end) - posX) : (end - start) * axis.pxPerSecond
    if (spanPx >= cardWidth) continue
    candidates.push({ id, start, spanPx, lane: laneOf.get(id) })
  }
  const miniIds = new Set(candidates.map((candidate) => candidate.id))
  for (const { id, start, spanPx, lane } of candidates) {
    let width = Math.max(HISTORICAL_LINEAGE_LAYOUT.miniStageMinWidth, spanPx)
    const posX = cardPositions[id]?.x
    if (lane != null && posX != null) {
      let nextX = Infinity
      let nextIsMini = false
      for (const other of allNodes) {
        const otherId = String(other.lineageId)
        if (otherId === id || laneOf.get(otherId) !== lane) continue
        const otherPosX = cardPositions[otherId]?.x
        if (otherPosX != null && otherPosX > posX + 0.5 && otherPosX < nextX) {
          nextX = otherPosX
          nextIsMini = miniIds.has(otherId)
        }
      }
      if (Number.isFinite(nextX) && !nextIsMini) {
        width = Math.min(width, Math.max(spanPx, nextX - posX - 1))
      }
    }
    map.set(id, { width, start })
  }
  return map
}

// Earlier minis paint above later ones so their arrows stay visible.
export function buildMiniZIndexById(miniStageInfo) {
  const ids = [...miniStageInfo.entries()]
    .sort((a, b) => (a[1].start ?? 0) - (b[1].start ?? 0))
    .map(([id]) => id)
  const zIndex = new Map()
  ids.forEach((id, index) => zIndex.set(id, ids.length - index))
  return zIndex
}

// Mini height tracks the average of the regular (non-mini) measured cards.
export function miniStageHeight(cardHeights, miniStageInfo) {
  const miniIds = miniStageInfo
  const cardHeightsOnly = Object.entries(cardHeights)
    .filter(([id]) => !miniIds.has(id))
    .map(([, height]) => height)
  const allHeights = Object.values(cardHeights)
  const source = cardHeightsOnly.length ? cardHeightsOnly : allHeights
  if (!source.length) return 124
  const average = source.reduce((total, height) => total + height, 0) / source.length
  return Math.round(average) + (cardHeightsOnly.length ? 2 : 0)
}

// Foreign stages and read-only maps always use the compact content width;
// editable own-entry cards can stretch to the full card width.
export function cardContentWidth(node, { readOnly, cardWidth }) {
  if (readOnly || node.containerParent) return HISTORICAL_LINEAGE_LAYOUT.stageCardContentWidth
  return cardWidth
}

// Links whose endpoints touch exactly at the card boundary (continuity
// through a split/join) get "joined" styling on both sides.
export function buildJoinedSidesById({
  effectiveLinks,
  laneIndexById,
  cardPositions,
  nodeById,
  timeAxis,
  cardWidths,
  cardWidth
}) {
  const joined = { left: new Set(), right: new Set() }
  const { laneOf } = laneIndexById
  for (const link of effectiveLinks) {
    const relation = link.relation || 'continuity'
    if (!HISTORICAL_LINEAGE_INNER_LINK_RELATIONS.has(relation)) continue
    const fromId = String(link.from)
    const toId = String(link.to)
    if (laneOf.get(fromId) !== laneOf.get(toId)) continue
    const fromPos = cardPositions[fromId]
    const toPos = cardPositions[toId]
    if (!fromPos || !toPos) continue
    const fromNode = nodeById.get(fromId)
    const toNode = nodeById.get(toId)
    const fromEnd = fromNode ? layoutEndSeconds(fromNode) : null
    const toStart = toNode ? layoutStartSeconds(toNode) : null
    if (fromEnd == null || toStart == null) continue
    const axis = timeAxis
    if (Math.abs(axis.xFor(toStart) - axis.xFor(fromEnd)) > 2) continue
    const fromRight = fromPos.x + (cardWidths[fromId] ?? cardWidth)
    if (Math.abs(toPos.x - fromRight) > 3) continue
    joined.right.add(fromId)
    joined.left.add(toId)
  }
  return joined
}

// Inner link rendering for minis and card extension strips: which outgoing
// relation draws inside the card edge, its color/dash, and whether the
// arrowhead belongs to the interior link or the external edge.
export function buildInnerLinkInfoById({
  miniStageInfo,
  miniStageHeight,
  cardWidths,
  cardHeights,
  currentStageId,
  currentCardHeight,
  nodeById,
  effectiveLinks,
  laneIndexById,
  joinedSides,
  readOnly,
  cardWidth
}) {
  const map = new Map()
  const { laneOf } = laneIndexById
  const contentWidthFor = (id) => {
    const node = nodeById.get(id)
    return node
      ? cardContentWidth(node, { readOnly, cardWidth })
      : HISTORICAL_LINEAGE_LAYOUT.stageCardContentWidth
  }
  const styleFor = (id) => {
    const lane = laneOf.get(id)
    const outgoing = effectiveLinks.filter((link) => String(link.from) === id)
    const drawable = outgoing.filter((link) =>
      HISTORICAL_LINEAGE_INNER_LINK_RELATIONS.has(link.relation || 'continuity')
    )
    const sameLane =
      lane != null ? drawable.find((link) => laneOf.get(String(link.to)) === lane) : null
    const chosen = sameLane || drawable[0] || null
    const relation = chosen ? chosen.relation || 'continuity' : 'continuity'
    const config =
      HISTORICAL_LINEAGE_RELATIONS_BY_TYPE[relation] || DEFAULT_HISTORICAL_LINEAGE_RELATION
    // The inner arrow only marks a fully interior link: when the next stage is
    // not immediately sequential the edge leaves the card and gets its own
    // arrowhead, so drawing one inside the strip too is redundant.
    const isJoined = Boolean(
      chosen && joinedSides.right.has(id) && joinedSides.left.has(String(chosen.to))
    )
    return {
      color: config.color,
      dash: config.dashArray || '',
      arrow: chosen && isJoined ? `url(#lineage-arrow-${config.type})` : null
    }
  }
  for (const [id, info] of miniStageInfo) {
    const height = miniStageHeight
    const midY = height / 2
    const wide = info.width >= 20
    const link = info.width >= 11 ? styleFor(id) : null
    map.set(id, {
      kind: 'mini',
      width: info.width,
      height,
      midY,
      showLine: wide,
      lineX1: 6,
      // Without an arrowhead the line must reach the card edge so the external
      // edge continues seamlessly instead of leaving a visible gap.
      lineX2: link?.arrow ? Math.max(6, info.width - 11) : info.width,
      arrowD: `M ${info.width - 11} ${midY - 4.5} L ${info.width - 2} ${midY} L ${info.width - 11} ${midY + 4.5} Z`,
      link
    })
  }
  for (const [id, width] of Object.entries(cardWidths)) {
    const contentWidth = contentWidthFor(id)
    if (width <= contentWidth + 24) continue
    const height =
      cardHeights[id] ||
      (id === String(currentStageId) ? currentCardHeight : 0) ||
      124
    const stripWidth = width - contentWidth
    const link = stripWidth > 36 ? styleFor(id) : null
    map.set(id, {
      kind: 'extension',
      width: stripWidth,
      height,
      midY: height / 2,
      lineX1: 18,
      lineX2: link?.arrow ? stripWidth - 11 : stripWidth,
      arrowD: `M ${stripWidth - 11} ${height / 2 - 4.5} L ${stripWidth - 2} ${height / 2} L ${stripWidth - 11} ${height / 2 + 4.5} Z`,
      link
    })
  }
  return map
}

// Horizontal offset for the continuity "[...]" marks so they sit just outside
// the card's content area (or at the inner-link line ends when present).
export function continuityMarkStyle(node, side, {
  innerLinkInfoById,
  cardWidths,
  cardWidth,
  readOnly
}) {
  const id = String(node.lineageId)
  const link = innerLinkInfoById.get(id)
  const contentWidth = cardContentWidth(node, { readOnly, cardWidth })
  const x = link?.kind === 'mini'
    ? (side === 'before' ? link.lineX1 : link.lineX2)
    : contentWidth + (
        side === 'before'
          ? link?.lineX1 ?? 18
          : link?.lineX2 ?? Math.max(18, (cardWidths[id] || cardWidth) - contentWidth - 11)
      )
  return { left: `${x}px` }
}
