import {
  constituentOfMatchesEntry,
  constituentRelationPhases,
  entryIdentityKeys,
  intervalOverlapSeconds,
  normalizeConstituentOfList,
  rangesOverlap
} from './constituentOf.js'
import {
  layoutEndSeconds,
  layoutStartSeconds,
  roundedPolygonPath
} from './historicalLineageLayout.js'
import { HISTORICAL_PARENT_CONTAINER_COLORS } from '../constants/historicalLineage.js'

// Stage-level `constituentOf` can reference another branch of the merged
// project graph — an entryId (like the primary entry's) or a stage id — rather
// than a directory entry. Resolve each relation to the overlapping node so the
// map can order the sovereign's lane above its constituents, mirroring the
// imported-sovereign container layout.
// Entity-level aliases for in-map sovereign matching: a stage's `entryId` is
// a source-document id that can change when the entry is re-approved, while
// `constituentOf` relations keep pointing at the old id. Aliases group every
// id an entry answers to (entry ids + the entryId of each of its stages) so a
// relation written against any historical id still reaches the entry's nodes.
function entryAliasKeys(entry) {
  const keys = new Set()
  const push = (value) => {
    if (value == null || value === '') return
    const text = String(value).trim()
    if (text) keys.add(text)
  }
  push(entry?.id)
  push(entry?.directoryId)
  push(entry?.directoryEntryId)
  push(entry?.editTargetId)
  for (const stage of entry?.historicalLineage?.stages || []) {
    push(stage?.entryId)
    push(stage?.period?.entryId)
    for (const occurrence of stage?.occurrences || []) push(occurrence?.entryId)
  }
  return keys
}

export function buildInMapConstituentSovereignById({ allNodes, entries = [] }) {
  // Injected constituent nodes can themselves be sovereigns of other injected
  // nodes (e.g. a redirected view where the viewed entry's own constituent
  // reports to it), so they stay eligible; imported sovereigns ('parent') and
  // context-only nodes never are.
  const candidates = allNodes.filter(
    (node) =>
      node.containerKind === 'constituent' ||
      (!node.containerParent && !node.containerKind && !node.contextOnly)
  )
  const byId = new Map(candidates.map((node) => [String(node.lineageId), node]))
  const ownerEntryId = (node) => {
    if (node.entryId) return String(node.entryId)
    if (node.occurrence) {
      return String(byId.get(String(node.occurrenceStageId))?.entryId || '')
    }
    return ''
  }
  const identityKeysOf = (node) => {
    const keys = new Set([String(node.lineageId || ''), ownerEntryId(node)])
    const ownerId = ownerEntryId(node)
    const aliases = ownerId ? aliasesByOwnerId.get(ownerId) : null
    if (aliases) for (const alias of aliases) keys.add(alias)
    // Injected nodes belong to another entry: a relation pointing at that
    // entry (or any of its stages) must reach every injected stage of it —
    // phase overlap then picks the era-correct one.
    if (node.constituentEntry) {
      for (const key of entryIdentityKeys(node.constituentEntry)) keys.add(key)
    }
    keys.delete('')
    return keys
  }
  const overlapSeconds = intervalOverlapSeconds
  // ownerEntryId -> every alias the owning entry answers to. Entries that
  // share an alias id (e.g. a stage copied into two lineages) merge their
  // alias sets — matching then falls back to era overlap.
  const aliasesByOwnerId = new Map()
  for (const entry of entries) {
    const aliases = entryAliasKeys(entry)
    if (!aliases.size) continue
    for (const key of aliases) {
      if (!aliasesByOwnerId.has(key)) aliasesByOwnerId.set(key, new Set())
      const target = aliasesByOwnerId.get(key)
      for (const alias of aliases) target.add(alias)
    }
  }
  const resolved = new Map()
  for (const node of candidates) {
    const relations = normalizeConstituentOfList(node.constituentOf)
    if (!relations.length) continue
    const nodeEntryId = ownerEntryId(node)
    const nodeStart = layoutStartSeconds(node)
    const nodeEnd = layoutEndSeconds(node)
    for (const relation of relations) {
      let best = null
      let bestOverlap = 0
      for (const candidate of candidates) {
        if (candidate === node || String(candidate.lineageId) === String(node.lineageId)) continue
        if (nodeEntryId && ownerEntryId(candidate) === nodeEntryId) continue
        if (![...identityKeysOf(candidate)].some((key) => key === relation.id)) continue
        const candidateStart = layoutStartSeconds(candidate)
        const candidateEnd = layoutEndSeconds(candidate)
        // Only phases that overlap both the constituent stage and the
        // candidate sovereign stage count toward the match.
        const overlap = constituentRelationPhases(relation).reduce((total, phase) => {
          const memberFrom = Math.max(phase.from ?? -Infinity, nodeStart ?? -Infinity)
          const memberTo = Math.min(phase.to ?? Infinity, nodeEnd ?? Infinity)
          return total + overlapSeconds(memberFrom, memberTo, candidateStart, candidateEnd)
        }, 0)
        if (overlap <= bestOverlap) continue
        best = candidate
        bestOverlap = overlap
      }
      if (best) {
        const id = String(node.lineageId)
        const previous = resolved.get(id)
        if (!previous || bestOverlap > previous.overlap) {
          resolved.set(id, { sovereignId: String(best.lineageId), overlap: bestOverlap })
        }
      }
    }
  }
  return new Map([...resolved.entries()].map(([id, value]) => [id, value.sovereignId]))
}

// In-map sovereign -> constituent stage ids, for container rendering and
// lane ordering. The sovereign node is whichever overlapping node the
// relation resolved to (an occurrence when phases line up with it).
export function buildInMapSovereignTargetsById({ inMapConstituentSovereignById, nodeById }) {
  const map = new Map()
  for (const [constId, sovereignId] of inMapConstituentSovereignById) {
    if (!nodeById.has(constId) || !nodeById.has(sovereignId)) continue
    if (!map.has(sovereignId)) map.set(sovereignId, new Set())
    map.get(sovereignId).add(constId)
  }
  return map
}

// Groups of nodes that share a sovereign container: embedded groups for
// injected constituents of the map's own sovereign, plus one group per
// imported or in-map sovereign with its matching members.
export function buildContainerGroups({
  displayNodes,
  allNodes,
  inMapSovereignTargetsById,
  nodeById,
  currentStageId
}) {
  const groups = new Map()
  for (const node of displayNodes.filter((item) =>
    item.containerParent && item.containerInside && item.containerKind === 'constituent'
  )) {
    // A constituent can answer to several stages of the same sovereign entry
    // across consecutive eras; `containerMemberships` carries one entry per
    // anchored stage so each gets its own band.
    const memberships = Array.isArray(node.containerMemberships) && node.containerMemberships.length
      ? node.containerMemberships
      : [{ parentId: node.containerParent, relation: node.constituentRelation }]
    for (const membership of memberships) {
      const key = String(membership.parentId)
      if (!groups.has(key)) groups.set(key, { members: [], embedded: true })
      const group = groups.get(key)
      if (group.members.some((item) => String(item.lineageId) === String(node.lineageId))) continue
      group.members.push(membership.relation
        ? { ...node, constituentRelation: membership.relation }
        : node)
    }
  }
  const sovereignNodes = displayNodes.filter((node) =>
    node.containerKind === 'parent' && node.containerInside && node.constituentEntry
  )
  const sovereignEntries = new Map()
  for (const node of sovereignNodes) {
    const key = String(node.constituentEntry.id || node.constituentEntry.directoryId || node.constituentEntryName)
    if (!sovereignEntries.has(key)) sovereignEntries.set(key, [])
    sovereignEntries.get(key).push(node)
  }
  for (const parentStages of sovereignEntries.values()) {
    const parentStage = parentStages.find((node) => node.current || node.constituentIsCurrent) || parentStages[0]
    // The current stage is synthesized into `allNodes`; it is not part of the
    // persisted historical graph nodes. Include it so live edits can contribute
    // membership phases before the entry is saved.
    const members = allNodes.flatMap((node) => {
      if (node.containerParent || node.containerKind || !node.constituentOf) return []
      const relation = normalizeConstituentOfList(node.constituentOf).find((item) =>
        constituentOfMatchesEntry(item, parentStage.constituentEntry)
      )
      if (!relation) return []
      const range = { start: layoutStartSeconds(node), end: layoutEndSeconds(node) }
      const phases = constituentRelationPhases(relation).filter((phase) =>
        rangesOverlap(range.start, range.end, phase.from, phase.to)
      )
      return phases.length ? [{ ...node, constituentRelation: { ...relation, phases } }] : []
    })
    if (members.length) groups.set(String(parentStage.lineageId), { members, embedded: false })
  }
  // In-map sovereigns (a stage/occurrence of this project that is sovereign
  // over a stage of another branch) get the same container treatment as
  // imported sovereigns: a band around sovereign and members plus phased
  // coverage painted on each constituent card.
  for (const [sovereignId, constIds] of inMapSovereignTargetsById) {
    const sovereignNode = nodeById.get(sovereignId)
    if (!sovereignNode) continue
    const existing = groups.get(sovereignId)
    const sovereignStart = layoutStartSeconds(sovereignNode)
    const sovereignEnd = layoutEndSeconds(sovereignNode)
    const members = []
    for (const constId of constIds) {
      const member = allNodes.find((node) => String(node.lineageId) === constId)
      if (!member || (existing && existing.members.some((item) => String(item.lineageId) === constId))) continue
      const memberStart = layoutStartSeconds(member)
      const memberEnd = layoutEndSeconds(member)
      const phases = normalizeConstituentOfList(member.constituentOf)
        .flatMap((relation) => constituentRelationPhases(relation))
        .map((phase) => ({
          from: phase.from == null ? null : Math.max(phase.from, memberStart ?? -Infinity, sovereignStart ?? -Infinity),
          to: phase.to == null ? null : Math.min(phase.to, memberEnd ?? Infinity, sovereignEnd ?? Infinity)
        }))
        .filter((phase) =>
          (phase.from ?? -Infinity) < (phase.to ?? Infinity)
        )
      if (!phases.length) continue
      members.push({ ...member, constituentRelation: { phases } })
    }
    if (!members.length) continue
    if (existing) existing.members.push(...members)
    else groups.set(sovereignId, { members, embedded: false })
  }
  // Groups anchored to stages of the same sovereign entry share one color —
  // e.g. a constituent answering to two consecutive stages of one micronation
  // reads as a single sovereign, not two. In-map sovereigns (stages of this
  // project sovereign over another branch) stay distinct per stage.
  const sovereignColorKey = (parentId, group) => {
    const parentNode = nodeById.get(parentId)
    const entry = parentNode?.constituentEntry
    if (entry) return `entry:${entry.id || entry.directoryId || parentNode?.constituentEntryName || parentId}`
    // Embedded groups anchored to own-map stages all belong to the viewed
    // entry's sovereign; strict (grandchild) groups anchored to injected
    // nodes resolve through constituentEntry above, and in-map sovereigns
    // stay distinct per stage.
    if (group.embedded && parentNode && !parentNode.containerKind && !parentNode.containerParent) {
      return 'own'
    }
    return `node:${parentId}`
  }
  const colorByKey = new Map()
  return [...groups.entries()]
    .sort(([a], [b]) =>
      a === String(currentStageId)
        ? -1
        : b === String(currentStageId)
          ? 1
          : a.localeCompare(b)
    )
    .map(([parentId, group]) => {
      const colorKey = sovereignColorKey(parentId, group)
      if (!colorByKey.has(colorKey)) {
        colorByKey.set(colorKey, HISTORICAL_PARENT_CONTAINER_COLORS[colorByKey.size % HISTORICAL_PARENT_CONTAINER_COLORS.length])
      }
      return {
        parentId,
        ...group,
        color: colorByKey.get(colorKey)
      }
    })
}

export function buildContainerColorById({ containerGroups, displayNodes, currentStageId }) {
  const map = new Map()
  for (const group of containerGroups) {
    map.set(group.parentId, group.color)
    if (group.parentId === String(currentStageId)) {
      for (const node of displayNodes) {
        if (!node.containerParent && !node.containerKind) {
          map.set(String(node.lineageId), group.color)
        }
      }
    }
  }
  for (const node of displayNodes) {
    if (node.containerKind === 'parent' && node.constituentEntry) {
      // Match the group by its anchor's sovereign entry, not by scanning the
      // members' raw `constituentOf`: a member answering to several sovereigns
      // declares every relation on each group, so the first group would steal
      // the color of all the others.
      const nodeKeys = entryIdentityKeys(node.constituentEntry)
      const relationGroup = containerGroups.find((group) => {
        const anchor = displayNodes.find((item) => String(item.lineageId) === String(group.parentId))
        const anchorKeys = entryIdentityKeys(anchor?.constituentEntry)
        if (!anchorKeys.size) return false
        for (const key of nodeKeys) {
          if (anchorKeys.has(key)) return true
        }
        return false
      })
      if (relationGroup) map.set(String(node.lineageId), relationGroup.color)
    }
  }
  return map
}

// Per-group band geometry: for each container group, the member rows with
// their coverage intervals (the time windows each member spends inside the
// sovereign's container). Members answering to a different nested sovereign
// stay in the band but get no coverage strip of this sovereign's color.
export function buildContainerBands({
  containerGroups,
  nodeById,
  cardPositions,
  cardHeights,
  cardWidths,
  cardWidth,
  timeAxis,
  entryContext
}) {
  const axis = timeAxis
  const timelineRight = axis.xFor(axis.axisMax)
  const bands = []
  for (const group of containerGroups) {
    const parentNode = nodeById.get(group.parentId)
    const parentStart = parentNode ? layoutStartSeconds(parentNode) : null
    const parentEnd = parentNode ? layoutEndSeconds(parentNode) : null
    const parentRight = Math.min(
      parentEnd != null ? axis.xFor(parentEnd) : axis.xFor(axis.now),
      timelineRight
    )
    const parentPosition = cardPositions[group.parentId]
    if (!parentPosition) continue
    // Identity keys of this group's sovereign: injected sovereigns answer to
    // their constituentEntry, own-map sovereigns to the entry context. A
    // member's coverage strip only paints when its relation actually targets
    // this sovereign — a node can sit inside the container geometrically while
    // answering to a different (nested) sovereign.
    const sovereignKeys = new Set()
    if (parentNode) {
      if (parentNode.lineageId) sovereignKeys.add(String(parentNode.lineageId))
      if (parentNode.entryId) sovereignKeys.add(String(parentNode.entryId))
      const sovereignEntry = parentNode.constituentEntry || entryContext
      if (sovereignEntry) {
        for (const key of entryIdentityKeys(sovereignEntry)) sovereignKeys.add(key)
      }
    }
    const memberRows = group.members
      .map((node) => ({ node, position: cardPositions[String(node.lineageId)] }))
      .filter((row) => row.position)
      .sort(
        (a, b) =>
          a.position.y - b.position.y ||
          String(a.node.lineageId).localeCompare(String(b.node.lineageId))
      )
      .map((row, index, rows) => {
        const { node, position } = row
        const relation = node.constituentRelation || (
          node.containerKind === 'constituent'
            ? normalizeConstituentOfList(node.constituentOf ?? node.constituentEntry?.constituentOf)[0] || null
            : null
        )
        const memberStart = layoutStartSeconds(node)
        const memberEnd = layoutEndSeconds(node)
        const next = rows[index + 1]
        const height = cardHeights[node.lineageId] || 124
        const yTop = position.y - 8
        const yBot = next
          ? next.position.y - 8
          : position.y + height + 24
        const memberRelations = normalizeConstituentOfList(node.constituentOf)
        const relationTargetsSovereign = !sovereignKeys.size || !memberRelations.length ||
          memberRelations.some((item) => sovereignKeys.has(item.id))
        const intervals = relationTargetsSovereign
          ? (relation ? constituentRelationPhases(relation) : [{ from: null, to: null }])
            .flatMap((phase) => {
            const insideStart = Math.max(
              memberStart ?? -Infinity,
              group.embedded ? parentStart ?? -Infinity : -Infinity,
              phase.from ?? -Infinity
            )
            const insideEnd = Math.min(
              memberEnd ?? Infinity,
              group.embedded ? parentEnd ?? axis.now : axis.now,
              phase.to ?? Infinity
            )
            if (insideStart >= insideEnd) return []
            let x1 = Number.isFinite(insideStart) ? axis.xFor(insideStart) : position.x
            let x2 = Number.isFinite(insideEnd) ? axis.xFor(insideEnd) : (group.embedded ? parentRight : timelineRight)
            const rightLimit = group.embedded ? parentRight : timelineRight
            x1 = Math.min(Math.max(x1, 0), rightLimit - 10)
            x2 = Math.min(rightLimit, Math.max(x2, x1 + 10))
            return [{ x1, x2 }]
          })
          : []
        if (!intervals.length) {
          // Members answering to a different sovereign stay inside this
          // container's band but get no coverage strip of this sovereign's
          // color — their own sovereign's group paints theirs.
          if (relationTargetsSovereign) return null
          return {
            node,
            position,
            intervals,
            x1: position.x,
            x2: position.x + (cardWidths[String(node.lineageId)] ?? cardWidth),
            yTop,
            yBot
          }
        }
        return {
          node,
          position,
          intervals,
          x1: Math.min(...intervals.map((interval) => interval.x1)),
          x2: Math.max(...intervals.map((interval) => interval.x2)),
          yTop,
          yBot
        }
      })
      .filter(Boolean)

    if (!memberRows.length) continue

    bands.push({
      key: group.parentId,
      color: group.color,
      parentPosition,
      memberRows
    })
  }
  return bands
}

export function buildContainerShapes({ containerBands, cardWidths, cardWidth }) {
  const num = (value) => Math.round(value * 10) / 10
  return containerBands.flatMap((band) => {
    const parentCardRight = band.parentPosition.x + (cardWidths[band.key] ?? cardWidth)
    const rows = [
      {
        x1: Math.min(band.parentPosition.x, ...band.memberRows.map((row) => row.x1)),
        x2: Math.max(parentCardRight, ...band.memberRows.map((row) => row.x2)),
        yTop: band.parentPosition.y - 8,
        yBot: band.memberRows[0].yTop
      },
      ...band.memberRows
    ]
    const vertices = []
    for (const row of rows) vertices.push([row.x2, row.yTop], [row.x2, row.yBot])
    const last = rows[rows.length - 1]
    vertices.push([last.x1, last.yBot])
    for (let index = rows.length - 1; index >= 0; index--) {
      vertices.push([rows[index].x1, rows[index].yBot], [rows[index].x1, rows[index].yTop])
    }
    const points = vertices.filter((point, index) =>
      index === 0 || point[0] !== vertices[index - 1][0] || point[1] !== vertices[index - 1][1]
    )
    if (points.length > 1 && points[0][0] === points.at(-1)[0] && points[0][1] === points.at(-1)[1]) points.pop()
    const d = roundedPolygonPath(points, 12, num)
    return d ? [{ key: band.key, color: band.color, d }] : []
  })
}

export function buildContainerCoverageById(containerBands) {
  const map = new Map()
  for (const band of containerBands) {
    for (const row of band.memberRows) {
      const id = String(row.node.lineageId)
      const coverage = map.get(id) || []
      coverage.push(...row.intervals.map((interval) => ({
        color: band.color,
        left: interval.x1 - row.position.x,
        width: Math.max(0, interval.x2 - interval.x1)
      })))
      map.set(id, coverage)
    }
  }
  return map
}

// Continuity marks for imported sovereign stages whose lifespan extends
// beyond either edge of the time axis.
export function buildClippedSovereignContinuityById({ allNodes, timeAxis }) {
  const axis = timeAxis
  const marks = new Map()
  for (const node of allNodes) {
    if (!node.containerParent || node.containerKind !== 'parent') continue
    const start = layoutStartSeconds(node)
    const end = layoutEndSeconds(node)
    // An open-ended sovereign ends at "present"; the mark only applies when
    // that effective end (or an absolute one) falls beyond the right edge.
    const before = start != null && start < axis.axisMin && (end == null || end > axis.axisMin)
    const effectiveEnd = end ?? axis.now
    const after = effectiveEnd > axis.axisMax && (start == null || start < axis.axisMax)
    if (before || after) marks.set(String(node.lineageId), { before, after })
  }
  return marks
}

export function constituentMembershipActive(node) {
  const start = layoutStartSeconds(node)
  const end = layoutEndSeconds(node)
  return normalizeConstituentOfList(node.constituentOf).some((relation) =>
    constituentRelationPhases(relation).some((phase) =>
      rangesOverlap(start, end, phase.from, phase.to)
    )
  )
}

// Resolves the sovereign a node is constituent of, regardless of which state
// tab role it currently holds: a node can be sovereign over one branch while
// being a constituent of an imported or in-map sovereign during other phases.
export function resolveConstituentParent(node, {
  nodeById,
  allNodes,
  inMapConstituentSovereignById,
  containerColorById
}) {
  if (node.containerKind === 'constituent') {
    // containerInside=false means the node renders inside the container only
    // as context — it declares no overlapping membership, so it is not a
    // constituent of that sovereign and gets no constituent tab.
    if (!node.containerInside) return null
    const parent = nodeById.get(String(node.containerParent))
    return {
      name: parent
        ? [parent.nameMain, parent.nameTitle].filter(Boolean).join(', ')
        : node.constituentEntryName || '',
      color: containerColorById.get(String(node.containerParent)) || ''
    }
  }
  // Foreign container nodes (imported sovereigns/constituents) don't get a
  // constituent tab: their own constituent relations are not rendered as
  // containers on this map.
  if (node.containerKind || node.containerParent) return null
  if (!constituentMembershipActive(node)) return null
  const relationIds = new Set(normalizeConstituentOfList(node.constituentOf).map((relation) => relation.id))
  if (!relationIds.size) return null
  const parent = allNodes.find((candidate) =>
    candidate.containerKind === 'parent' &&
    [...entryIdentityKeys(candidate.constituentEntry)].some((key) => relationIds.has(key))
  )
  if (parent) {
    return {
      name: [parent.nameMain, parent.nameTitle].filter(Boolean).join(', '),
      color: containerColorById.get(String(parent.lineageId)) || ''
    }
  }
  const sovereignId = inMapConstituentSovereignById.get(String(node.lineageId))
  const sovereign = sovereignId ? nodeById.get(sovereignId) : null
  return sovereign
    ? {
        name: [sovereign.nameMain, sovereign.nameTitle].filter(Boolean).join(', '),
        color: containerColorById.get(sovereignId) || ''
      }
    : null
}

// Every sovereign a node is constituent of, one entry per sovereign entry —
// a member can answer to several across its history (e.g. an early-era
// sovereign later replaced by a federation) and each gets its own tab.
export function resolveConstituentParents(node, context) {
  const { nodeById, allNodes, inMapConstituentSovereignById, containerColorById } = context
  if (node.containerKind || node.containerParent) {
    const single = resolveConstituentParent(node, context)
    return single ? [single] : []
  }
  if (!constituentMembershipActive(node)) return []
  const relationIds = new Set(normalizeConstituentOfList(node.constituentOf).map((relation) => relation.id))
  if (!relationIds.size) return []
  const parents = []
  const seen = new Set()
  for (const candidate of allNodes) {
    if (candidate.containerKind !== 'parent' || !candidate.constituentEntry) continue
    const candidateKeys = entryIdentityKeys(candidate.constituentEntry)
    let matched = false
    for (const key of relationIds) {
      if (candidateKeys.has(key)) { matched = true; break }
    }
    if (!matched) continue
    const entryKey = String(candidate.constituentEntry.id || candidate.constituentEntryName || candidate.lineageId)
    if (seen.has(entryKey)) continue
    seen.add(entryKey)
    parents.push({
      name: [candidate.nameMain, candidate.nameTitle].filter(Boolean).join(', '),
      color: containerColorById.get(String(candidate.lineageId)) || ''
    })
  }
  if (parents.length) return parents
  const sovereignId = inMapConstituentSovereignById.get(String(node.lineageId))
  const sovereign = sovereignId ? nodeById.get(sovereignId) : null
  return sovereign
    ? [{
        name: [sovereign.nameMain, sovereign.nameTitle].filter(Boolean).join(', '),
        color: containerColorById.get(sovereignId) || ''
      }]
    : []
}
