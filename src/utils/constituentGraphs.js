import {
  buildStages,
  hasHistoricalLineage,
  normalizeLineageLinks,
  resolveCurrentStageId,
  timestampSeconds
} from './historicalPeriods.js'
import {
  constituentOfMatchesEntry,
  entriesShareIdentity,
  entryConstituentRelations,
  entryLevelConstituentOf,
  findConstituentEntries,
  findEntryByReference,
  intervalOverlapSeconds,
  normalizeConstituentOfList,
  constituentRelationPhases,
  rangesOverlap
} from './constituentOf.js'

export function graphNodeFromParts(parts, extra = {}) {
  return {
    ...parts,
    id: parts.id,
    lineageId: parts.lineageId,
    ref: parts.ref,
    nameMain: parts.nameMain || '',
    nameTitle: parts.nameTitle || '',
    from: parts.from ?? null,
    to: parts.to ?? null,
    flagMode: parts.flagMode || 'inherit',
    flagUrl: parts.flagUrl || '',
    current: false,
    system: true,
    ...extra
  }
}

export function buildEntryGraph(entry, dirs, currentIdOverride = null) {
  const currentId = currentIdOverride || resolveCurrentStageId(entry)
  if (hasHistoricalLineage(entry)) {
    const lineage = entry.historicalLineage
    const stagesForGraph = buildStages(entry, dirs)
    const cardsById = new Map(stagesForGraph.flatMap((stage) => stage.cards)
      .filter((card) => card.lineageId)
      .map((card) => [String(card.lineageId), card]))
    const rawNodes = (lineage.stages || []).flatMap((stage, index) => {
      const id = String(stage.id || stage.period?.id || `historical-${index}`)
      const period = stage.period || {}
      const card = cardsById.get(id)
      const stageNode = graphNodeFromParts({
        ...period,
        id,
        lineageId: id,
        ref: period.ref,
        nameMain: period.name?.main || card?.resolved?.name?.main || card?.name || '',
        nameTitle: period.name?.title || card?.resolved?.name?.title || '',
        from: period.foundationDate ?? period.from ?? (card?.from == null ? null : { _seconds: card.from }),
        to: period.dissolutionDate ?? period.defunctionDate ?? period.to ?? (card?.to == null ? null : { _seconds: card.to }),
        flagMode: period.flag || period.logo ? 'url' : 'inherit',
        flagUrl: period.flag || period.logo || card?.image || '',
        constituentOf: period.constituentOf,
        entryId: stage.entryId || ''
      }, { current: Boolean(stage.current) })
      const occurrenceNodes = (stage.occurrences || []).map((occurrence, occurrenceIndex) => {
        const occurrenceId = String(occurrence.id || `occurrence-${index}-${occurrenceIndex}`)
        const occurrenceCard = cardsById.get(occurrenceId)
        return graphNodeFromParts({
          id: occurrenceId,
          lineageId: occurrenceId,
          occurrence: true,
          occurrenceStageId: id,
          nameMain: occurrenceCard?.name || stageNode.nameMain,
          nameTitle: stageNode.nameTitle,
          from: occurrence.foundationDate ?? occurrence.from ?? (occurrenceCard?.from == null ? null : { _seconds: occurrenceCard.from }),
          to: occurrence.dissolutionDate ?? occurrence.to ?? (occurrenceCard?.to == null ? null : { _seconds: occurrenceCard.to }),
          flagUrl: occurrenceCard?.image || stageNode.flagUrl,
          memberships: occurrence.memberships ?? stageNode.memberships,
          constituentOf: occurrence.constituentOf ?? stageNode.constituentOf,
          uncertain: occurrence.uncertain ?? []
        })
      })
      return [stageNode, ...occurrenceNodes]
    })
    // Connected entries can promote an occurrence id to a stage (their
    // currentId), leaving the same lineageId as both a stage and an
    // occurrence. Duplicate ids break lane packing — the open-ended copy
    // poisons the lane's lastEnd and pushes the other onto a free lane — so
    // merge them into a single node that keeps the occurrence's lane owner
    // and the stage's current flag.
    const nodes = []
    const nodeIndexById = new Map()
    for (const node of rawNodes) {
      const key = String(node.lineageId)
      const existingIndex = nodeIndexById.get(key)
      if (existingIndex == null) {
        nodeIndexById.set(key, nodes.length)
        nodes.push(node)
        continue
      }
      const existing = nodes[existingIndex]
      const occurrence = node.occurrence ? node : existing.occurrence ? existing : null
      const stage = occurrence === node ? existing : node
      if (!occurrence) continue
      nodes[existingIndex] = {
        ...stage,
        occurrence: true,
        occurrenceStageId: occurrence.occurrenceStageId,
        from: occurrence.from ?? stage.from,
        to: occurrence.to ?? stage.to,
        dissolutionDate: occurrence.dissolutionDate ?? stage.dissolutionDate,
        current: Boolean(stage.current || occurrence.current),
        nameMain: occurrence.nameMain || stage.nameMain,
        nameTitle: occurrence.nameTitle || stage.nameTitle,
        flagUrl: occurrence.flagUrl || stage.flagUrl,
        memberships: occurrence.memberships ?? stage.memberships,
        constituentOf: occurrence.constituentOf ?? stage.constituentOf,
        uncertain: occurrence.uncertain ?? stage.uncertain
      }
    }
    const links = normalizeLineageLinks(
      lineage,
      entry,
      nodes.map((node) => node.lineageId),
      currentId
    )
    return { nodes, links, currentStageId: currentId }
  }

  const historicalGroups = buildStages(entry, dirs).filter((stage) => !stage.isCurrent)
  const nodes = []
  const groups = historicalGroups.map((stage, groupIndex) => stage.cards.map((card, cardIndex) => {
    const id = String(card.lineageId || card.period?.id || card.period?.ref || `legacy-${groupIndex}-${cardIndex}`)
    const period = card.period || {}
    nodes.push(graphNodeFromParts({
      ...period,
      id,
      lineageId: id,
      ref: period.ref,
      nameMain: period.name?.main || card.resolved?.name?.main || card.name || '',
      nameTitle: period.name?.title || card.resolved?.name?.title || '',
      from: period.foundationDate ?? period.from ?? (card.from == null ? null : { _seconds: card.from }),
      to: period.dissolutionDate ?? period.defunctionDate ?? period.to ?? (card.to == null ? null : { _seconds: card.to }),
      flagMode: period.flag || period.logo ? 'url' : 'inherit',
      flagUrl: period.flag || period.logo || card.image || '',
      constituentOf: period.constituentOf
    }))
    return id
  }))
  const currentGroup = [currentId]
  const allGroups = [...groups, currentGroup]
  const links = []
  for (let index = 0; index < allGroups.length - 1; index++) {
    for (const from of allGroups[index]) {
      for (const to of allGroups[index + 1]) links.push({ from, to, relation: 'continuity' })
    }
  }
  return { nodes, links, currentStageId: currentId }
}

export function nodeRangeSeconds(node) {
  return {
    start: timestampSeconds(node.from ?? node.foundationDate),
    end: timestampSeconds(node.to ?? node.dissolutionDate ?? node.defunctionDate)
  }
}

// Shared tail of every external-graph injection: re-point occurrence owners
// through the id map, then append the child's internal links — dropping
// cross-branch edges and duplicates already present in the host graph.
function appendInjectedLinks({ childNodes, childLinks, idMap, prefix, sharedByOriginalId, linkKeys, links }) {
  for (const node of childNodes) {
    if (!node.occurrence || !node.occurrenceStageId) continue
    const mapped = sharedByOriginalId.get(String(node.lineageId))
    const mappedOwnerId = idMap.get(String(node.occurrenceStageId))
    if (mapped && mappedOwnerId) mapped.occurrenceStageId = mappedOwnerId
  }
  for (const link of childLinks) {
    const from = idMap.get(String(link.from))
    const to = idMap.get(String(link.to))
    if (!from || !to) continue
    // Links that touch stages owned by the host graph describe the child's
    // branch, not this entry's — drop them to avoid bogus cross edges.
    if (!from.startsWith(prefix) || !to.startsWith(prefix)) continue
    const key = `${from}\u0000${to}`
    if (linkKeys.has(key)) continue
    linkKeys.add(key)
    links.push({ ...link, from, to })
  }
}

// Marks the edge cards of a truncated slice: ellipsis flags on the earliest
// and latest rendered nodes when the entry's own history continues beyond
// them on either side (stages that belong to other sovereigns' eras stay on
// their own maps).
function markTruncatedEdges(nodes, historyRange) {
  if (!nodes.length) return
  let minStart = Infinity
  let maxEnd = -Infinity
  let hasOpenEnd = false
  for (const node of nodes) {
    const range = nodeRangeSeconds(node)
    if (range.start != null && range.start < minStart) minStart = range.start
    if (range.end == null) hasOpenEnd = true
    else if (range.end > maxEnd) maxEnd = range.end
  }
  const truncatedBefore =
    historyRange.start != null && Number.isFinite(minStart) && historyRange.start < minStart
  const truncatedAfter =
    !hasOpenEnd &&
    (historyRange.end == null ||
      (Number.isFinite(maxEnd) && historyRange.end > maxEnd))
  for (const node of nodes) {
    const range = nodeRangeSeconds(node)
    node.truncatedBefore = truncatedBefore && range.start === minStart
    node.truncatedAfter = truncatedAfter && range.end === maxEnd
  }
}

export function isSameDirectoryEntry(a, b) {
  if (!a || !b) return false
  const aId = a.id ?? a.directoryId
  const bId = b.id ?? b.directoryId
  if (aId != null && bId != null && String(aId) !== '' && String(bId) !== '') {
    return String(aId) === String(bId)
  }
  return Boolean(a.name?.main && a.name?.main === b.name?.main)
}

/**
 * Full historical span of an entry across every stage/occurrence/period —
 * wider than `foundationDate`/`dissolutionDate`, which only describe the
 * current stage. Used to bound constituent membership windows so phases that
 * overlap any era of the sovereign count, not just the current one.
 */
function entryHistoryRangeSeconds(entry) {
  // Each record is one era of the entry; the entity's span runs from the
  // earliest known start to the end of the latest era. An open-ended latest
  // era keeps `end` null; an undated earliest era keeps `start` null.
  const records = []
  const push = (s, e) => records.push({ start: s, end: e })
  const periodStart = (period) =>
    timestampSeconds(period?.foundationDate ?? period?.from)
  const periodEnd = (period) =>
    timestampSeconds(period?.dissolutionDate ?? period?.defunctionDate ?? period?.to)
  const lineage = entry?.historicalLineage
  if (lineage?.currentId) {
    for (const stage of lineage.stages || []) {
      const period = stage?.period || {}
      const stageStart = periodStart(period)
      const stageEnd = periodEnd(period)
      push(stageStart, stageEnd)
      for (const occurrence of stage?.occurrences || []) {
        push(
          timestampSeconds(occurrence?.foundationDate ?? occurrence?.from) ?? stageStart,
          // No stage-end fallback: an occurrence without its own dissolution
          // is open-ended (e.g. the current appearance), not bounded by the
          // owner stage's dates.
          timestampSeconds(occurrence?.dissolutionDate ?? occurrence?.to)
        )
      }
    }
  } else {
    push(timestampSeconds(entry?.foundationDate), timestampSeconds(entry?.dissolutionDate))
    for (const item of entry?.periods || []) {
      for (const period of Array.isArray(item) ? item : [item]) {
        if (period && typeof period === 'object') push(periodStart(period), periodEnd(period))
      }
    }
  }
  const dated = records.filter((record) => record.start != null || record.end != null)
  if (!dated.length) return { start: null, end: null }
  let start = null
  for (const record of dated) {
    if (record.start == null) { start = null; break }
    start = start == null ? record.start : Math.min(start, record.start)
  }
  const last = dated.reduce((latest, record) =>
    (record.start ?? -Infinity) > (latest.start ?? -Infinity) ? record : latest
  )
  return { start, end: last.end }
}

export function withConstituentGraphs(ownGraph, parentEntry, dirs, restrictToEntry = null) {
  let children = findConstituentEntries(parentEntry, dirs?.micronations || [])
  // When the canvas is opened from a constituent's own profile (redirected to
  // the parent's map), only that constituent is injected — siblings stay
  // hidden so the member sees just itself inside the sovereign's container.
  if (restrictToEntry) {
    children = children.filter((child) => isSameDirectoryEntry(child, restrictToEntry))
  }
  // Redirected constituent views (a member's profile borrowing the sovereign's
  // map) still owe the viewer the member's own constituents: inject entries
  // that are constituents of the viewed entry, evaluated against that entry's
  // full history. `strict` limits them to stages that are actual constituents
  // — sibling context stages of the member's other sovereigns stay hidden.
  const specs = children.map((child) => ({ child, sovereign: parentEntry, strict: false }))
  if (restrictToEntry) {
    for (const child of findConstituentEntries(restrictToEntry, dirs?.micronations || [])) {
      if (isSameDirectoryEntry(child, parentEntry) || isSameDirectoryEntry(child, restrictToEntry)) continue
      if (specs.some((spec) => isSameDirectoryEntry(spec.child, child))) continue
      specs.push({ child, sovereign: restrictToEntry, strict: true })
    }
  }
  if (!specs.length) return ownGraph

  const nodes = [...ownGraph.nodes]
  const links = [...ownGraph.links]
  const ownIds = new Set(ownGraph.nodes.map((node) => String(node.lineageId)))
  // Multiple constituent entries in the same historical lineage tree (e.g. split
  // branches) can share ancestor stage/occurrence IDs. Deduplicate by original
  // stage ID so shared stages render once instead of creating duplicate lanes.
  const sharedByOriginalId = new Map()
  const linkKeys = new Set(links.map((link) => `${link.from}\u0000${link.to}`))

  specs.forEach(({ child, sovereign, strict }, childIndex) => {
    const childGraph = buildEntryGraph(child, dirs)
    const prefix = `constituent:${child.id || child.name?.main || childIndex}:`
    const childCurrentId = String(childGraph.currentStageId)
    // Redirected views (a member's profile borrowing the sovereign's map)
    // keep the viewed entry's whole history: it is the subject of the
    // profile, so its stages are not clipped to the membership window the
    // way sibling constituents are.
    const isViewedEntry = Boolean(restrictToEntry) && isSameDirectoryEntry(child, restrictToEntry)
    // Strict specs answer to the viewed entry, which is itself an injected
    // node — their containerParent must point at that entry's node (the
    // sovereign stage card they nest under), not the base graph's current
    // stage. The era-correct stage is resolved per member below.
    const strictSovereignNodes = strict
      ? nodes.filter((node) =>
          node.constituentEntry && isSameDirectoryEntry(node.constituentEntry, sovereign)
        )
      : []
    const strictFallbackParent = strictSovereignNodes.find((node) => node.constituentIsCurrent) ||
      strictSovereignNodes[0]
    const strictParentFor = (node, relation) => {
      if (!strictSovereignNodes.length || !relation) {
        return String((strictFallbackParent || { lineageId: ownGraph.currentStageId }).lineageId)
      }
      const range = nodeRangeSeconds(node)
      let best = null
      let bestOverlap = 0
      for (const candidate of strictSovereignNodes) {
        const candidateRange = nodeRangeSeconds(candidate)
        const overlap = constituentRelationPhases(relation).reduce((total, phase) =>
          total + intervalOverlapSeconds(
            Math.max(phase.from ?? -Infinity, range.start ?? -Infinity),
            Math.min(phase.to ?? Infinity, range.end ?? Infinity),
            candidateRange.start,
            candidateRange.end
          ),
        0)
        if (overlap > bestOverlap) {
          best = candidate
          bestOverlap = overlap
        }
      }
      return String((best || strictFallbackParent)?.lineageId || ownGraph.currentStageId)
    }
    // A constituent stage can answer to several stages of the same sovereign
    // entry across consecutive eras (e.g. a stage-id relation covering an
    // early era and an entry-id relation covering the current one). Resolve
    // each matching relation to the sovereign stage whose era it overlaps so
    // every anchored stage gets its own container band; `containerParent`
    // keeps the highest-overlap stage for lane/tab purposes.
    const resolveContainerMemberships = (node, relations) => {
      if (!relations.length || !ownGraph.nodes.length) return null
      const range = nodeRangeSeconds(node)
      const byParent = new Map()
      for (const relation of relations) {
        let best = null
        let bestOverlap = 0
        for (const candidateNode of ownGraph.nodes) {
          if (String(candidateNode.lineageId) === String(node.lineageId)) continue
          const candidateRange = nodeRangeSeconds(candidateNode)
          const overlap = constituentRelationPhases(relation).reduce((total, phase) =>
            total + intervalOverlapSeconds(
              Math.max(phase.from ?? -Infinity, range.start ?? -Infinity),
              Math.min(phase.to ?? Infinity, range.end ?? Infinity),
              candidateRange.start,
              candidateRange.end
            ),
          0)
          if (overlap > bestOverlap) {
            best = candidateNode
            bestOverlap = overlap
          }
        }
        if (!best) {
          best = ownGraph.nodes.find((item) => String(item.lineageId) === String(ownGraph.currentStageId)) ||
            ownGraph.nodes[0]
        }
        const key = String(best.lineageId)
        const entry = byParent.get(key) || { parentId: key, phases: [], overlap: 0 }
        entry.phases.push(...constituentRelationPhases(relation))
        entry.overlap += bestOverlap
        byParent.set(key, entry)
      }
      return [...byParent.values()]
        .sort((a, b) => b.overlap - a.overlap)
        .map(({ parentId, phases }) => ({
          parentId,
          relation: { phases: phases.map((phase) => ({ ...phase })) }
        }))
    }
    const sovereignRange = entryHistoryRangeSeconds(sovereign)
    const parentStart = sovereignRange.start
    const parentEnd = sovereignRange.end
    // Stages that declare no constituentOf of their own still belong to the
    // entry's membership windows declared on sibling stages (e.g. a pre-federation
    // stage ending as the federated stage begins). They are evaluated against
    // the entry-wide relations so they are not dropped by the window filter.
    const entryParentRelations = entryConstituentRelations(child)
      .filter((relation) => constituentOfMatchesEntry(relation, sovereign))
    const idMap = new Map()

    const childNodes = [...childGraph.nodes]
    const hasCurrentNode = childNodes.some((node) => String(node.lineageId) === childCurrentId)
    if (!hasCurrentNode) {
      childNodes.push(graphNodeFromParts({
        id: childCurrentId,
        lineageId: childCurrentId,
        nameMain: child.name?.main || '',
        nameTitle: child.name?.title || '',
        from: child.foundationDate ?? null,
        to: child.dissolutionDate ?? null,
        flagUrl: child.flag || child.logo || '',
        constituentOf: entryLevelConstituentOf(child)
      }))
    }

    const injectedNodes = []
    for (const node of childNodes) {
      const originalId = String(node.lineageId)
      if (ownIds.has(originalId)) {
        idMap.set(originalId, originalId)
        continue
      }
      const existing = sharedByOriginalId.get(originalId)
      const prefixedId = existing?.lineageId || `${prefix}${originalId}`

      const nodeRelations = normalizeConstituentOfList(
        node.constituentOf !== undefined ? node.constituentOf : entryLevelConstituentOf(child)
      )
      const ownRelation = nodeRelations.find((relation) =>
        constituentOfMatchesEntry(relation, sovereign)
      ) || null
      // Stages that declare no constituentOf of their own still render when
      // they overlap a membership window declared on a sibling stage, but they
      // are not constituents themselves: no container membership, no coverage.
      // Strict (grandchild) injections skip this context entirely.
      const inheritedRelation = !strict && !nodeRelations.length
        ? entryParentRelations.find((relation) =>
            constituentOfMatchesEntry(relation, sovereign)
          ) || null
        : null
      const effectiveRelation = ownRelation || inheritedRelation
      // An inherited window is bounded by the range of the sibling stage that
      // declares it: membership declared on a later stage (e.g. a federation
      // era) must not pull earlier, unrelated stages of the same entry onto
      // this sovereign's map. Mirrors the `relation.range` bound in
      // `withParentGraphs`.
      const declaredStart = inheritedRelation ? inheritedRelation.range?.start ?? -Infinity : -Infinity
      const declaredEnd = inheritedRelation ? inheritedRelation.range?.end ?? Infinity : Infinity
      let overlapsWindow = false
      let windowOverlapSeconds = 0
      if (effectiveRelation) {
        const range = nodeRangeSeconds(node)
        windowOverlapSeconds = constituentRelationPhases(effectiveRelation).reduce(
          (total, phase) =>
            total +
            intervalOverlapSeconds(
              range.start,
              range.end,
              Math.max(parentStart ?? -Infinity, phase.from ?? -Infinity, declaredStart),
              Math.min(parentEnd ?? Infinity, phase.to ?? Infinity, declaredEnd)
            ),
          0
        )
        overlapsWindow =
          windowOverlapSeconds > 0 ||
          constituentRelationPhases(effectiveRelation).some(
            (phase) => range.start == null && parentStart == null && phase.from == null
          )
      }
      // A stage that only inherits a sibling's membership window must sit
      // meaningfully inside it. Consecutive stages of the same entry often
      // overlap by hours from date-precision noise; a sliver that small would
      // pull the successor era onto the sovereign's map as if it still were a
      // constituent.
      if (
        !ownRelation &&
        overlapsWindow &&
        windowOverlapSeconds < 24 * 60 * 60
      ) {
        overlapsWindow = false
      }
      const inside = Boolean(ownRelation) && overlapsWindow
      const membershipRange = !strict && inside ? nodeRangeSeconds(node) : null
      const membershipRelations = membershipRange
        ? nodeRelations.filter((relation) =>
            constituentOfMatchesEntry(relation, sovereign) &&
            constituentRelationPhases(relation).some((phase) =>
              rangesOverlap(membershipRange.start, membershipRange.end, phase.from, phase.to)
            )
          )
        : null
      const containerMemberships = membershipRelations
        ? resolveContainerMemberships(node, membershipRelations)
        : null

      // Only the slice of the constituent's history that overlaps the
      // membership window belongs on the sovereign's map — the rest belongs
      // to other sovereigns' eras and stays visible on the constituent's own
      // map. Shared nodes already rendered by another child are kept. The
      // viewed entry of a redirected profile keeps its full history instead.
      if (!overlapsWindow && !existing && !isViewedEntry) continue
      idMap.set(originalId, prefixedId)

      const candidate = {
        ...node,
        id: prefixedId,
        lineageId: prefixedId,
        current: originalId === childCurrentId,
        containerParent: strict
          ? strictParentFor(node, ownRelation || effectiveRelation)
          : containerMemberships?.[0]?.parentId || ownGraph.currentStageId,
        containerMemberships,
        containerKind: 'constituent',
        containerInside: inside,
        constituentRelation: effectiveRelation,
        constituentEntry: child,
        constituentEntryName: child.name?.main || '',
        constituentStageId: originalId,
        constituentIsCurrent: originalId === childCurrentId
      }
      if (!existing) {
        sharedByOriginalId.set(originalId, candidate)
        nodes.push(candidate)
        injectedNodes.push(candidate)
      } else {
        const preferCandidate =
          (candidate.constituentIsCurrent && !existing.constituentIsCurrent) ||
          (!candidate.ref && Boolean(existing.ref))
        const preferred = preferCandidate ? candidate : existing
        Object.assign(existing, {
          ...preferred,
          id: existing.lineageId,
          lineageId: existing.lineageId,
          current: existing.current || candidate.current,
          containerInside: existing.containerInside || candidate.containerInside,
          containerMemberships: existing.containerMemberships || candidate.containerMemberships,
          constituentIsCurrent: existing.constituentIsCurrent || candidate.constituentIsCurrent,
          constituentRelation:
            preferred.constituentRelation || existing.constituentRelation || candidate.constituentRelation
        })
      }
    }

    // Mark where the injected branch was truncated: the edge cards get an
    // ellipsis when the member entry's own history continues before the
    // earliest injected stage or after the latest one (stages that belong to
    // other sovereigns' eras and stay on their own maps).
    markTruncatedEdges(injectedNodes, entryHistoryRangeSeconds(child))

    appendInjectedLinks({
      childNodes, childLinks: childGraph.links, idMap, prefix,
      sharedByOriginalId, linkKeys, links
    })
  })

  // Redirected constituent views borrow the sovereign's map as a frame, but
  // the sovereign's own stages are context too: keep only the stages that
  // overlap the viewed entry's membership window and mark the truncated
  // edges, mirroring the clipping applied to injected constituents.
  let finalNodes = nodes
  let finalLinks = links
  if (restrictToEntry) {
    const windowPhases = entryConstituentRelations(restrictToEntry)
      .filter((relation) => constituentOfMatchesEntry(relation, parentEntry))
      .flatMap((relation) => constituentRelationPhases(relation))
    if (windowPhases.length) {
      const ownIds = new Set(ownGraph.nodes.map((node) => String(node.lineageId)))
      const dropped = new Set()
      for (const node of nodes) {
        const id = String(node.lineageId)
        if (!ownIds.has(id)) continue
        const range = nodeRangeSeconds(node)
        const overlaps = windowPhases.some((phase) =>
          rangesOverlap(range.start, range.end, phase.from, phase.to)
        )
        if (!overlaps && id !== String(ownGraph.currentStageId)) dropped.add(id)
      }
      if (dropped.size) {
        finalNodes = nodes.filter((node) => !dropped.has(String(node.lineageId)))
        finalLinks = links.filter(
          (link) => !dropped.has(String(link.from)) && !dropped.has(String(link.to))
        )
        const keptOwn = finalNodes.filter((node) => ownIds.has(String(node.lineageId)))
        markTruncatedEdges(keptOwn, entryHistoryRangeSeconds(parentEntry))
      }
    }
  }

  return { ...ownGraph, nodes: finalNodes, links: finalLinks }
}

export function withParentGraphs(ownGraph, entry, dirs) {
  const relations = entryConstituentRelations(entry)
  if (!relations.length) return ownGraph

  const micronations = dirs?.micronations || []
  const byParent = new Map()
  for (const relation of relations) {
    const parent = findEntryByReference(relation, micronations)
    // `entry` can be a synthetic/expanded context object — compare identities,
    // not object references, so an entry never injects its own graph as a
    // parent (e.g. a stage-level relation pointing at one of its own stages).
    if (!parent || entriesShareIdentity(parent, entry)) continue
    if (!byParent.has(parent)) byParent.set(parent, [])
    byParent.get(parent).push(relation)
  }
  if (!byParent.size) return ownGraph

  const nodes = [...ownGraph.nodes]
  const links = [...ownGraph.links]
  const ownIds = new Set(ownGraph.nodes.map((node) => String(node.lineageId)))
  // Parent branches can share stage/occurrence ids with the entry's own graph
  // or with each other (split lineage trees). Render shared stages once,
  // mirroring the dedup in `withConstituentGraphs`.
  const sharedByOriginalId = new Map()
  const linkKeys = new Set(links.map((link) => `${link.from}\u0000${link.to}`))

  for (const [parent, parentRelations] of byParent) {
    const parentGraph = buildEntryGraph(parent, dirs)
    const prefix = `parent:${parent.id || parent.name?.main}:`
    const parentCurrentId = String(parentGraph.currentStageId)
    const idMap = new Map()

    const parentNodes = [...parentGraph.nodes]
    const hasCurrentNode = parentNodes.some((node) => String(node.lineageId) === parentCurrentId)
    if (!hasCurrentNode) {
      parentNodes.push(graphNodeFromParts({
        id: parentCurrentId,
        lineageId: parentCurrentId,
        nameMain: parent.name?.main || '',
        nameTitle: parent.name?.title || '',
        from: parent.foundationDate ?? null,
        to: parent.dissolutionDate ?? null,
        flagUrl: parent.flag || parent.logo || '',
        constituentOf: entryLevelConstituentOf(parent)
      }))
    }

    const injectedNodes = []
    for (const node of parentNodes) {
      const originalId = String(node.lineageId)
      if (ownIds.has(originalId)) {
        idMap.set(originalId, originalId)
        continue
      }
      const existing = sharedByOriginalId.get(originalId)
      const range = nodeRangeSeconds(node)
      const matchingRelations = parentRelations.filter((relation) => {
        const phases = constituentRelationPhases(relation)
        const activePhases = phases.filter((phase) =>
          rangesOverlap(
            relation.range?.start,
            relation.range?.end,
            phase.from,
            phase.to
          )
        )
        return activePhases.some((phase) => rangesOverlap(
          range.start,
          range.end,
          Math.max(phase.from ?? -Infinity, relation.range?.start ?? -Infinity),
          Math.min(phase.to ?? Infinity, relation.range?.end ?? Infinity)
        ))
      })
      // Only stages of the parent that actually overlap a membership phase
      // belong on this map — later stages of the same sovereign (e.g. a
      // federation that postdates the membership) are a different era and
      // stay on the parent's own map.
      if (!matchingRelations.length && !existing) continue
      const prefixedId = existing?.lineageId || `${prefix}${originalId}`
      idMap.set(originalId, prefixedId)
      const constituentRelation = {
        phases: matchingRelations.flatMap((relation) => constituentRelationPhases(relation).map((phase) => {
          // The current sovereign stage anchors historical membership in the
          // editor; the member stage and phase bound the actual coverage.
          if (originalId === parentCurrentId) return phase
          return {
            from: Number.isFinite(Math.max(phase.from ?? -Infinity, relation.range?.start ?? -Infinity))
              ? Math.max(phase.from ?? -Infinity, relation.range?.start ?? -Infinity) : null,
            to: Number.isFinite(Math.min(phase.to ?? Infinity, relation.range?.end ?? Infinity))
              ? Math.min(phase.to ?? Infinity, relation.range?.end ?? Infinity) : null
          }
        }))
      }
      const inside = constituentRelation.phases.some((phase) => rangesOverlap(
        range.start, range.end, phase.from, phase.to
      ))

      const candidate = {
        ...node,
        id: prefixedId,
        lineageId: prefixedId,
        current: originalId === parentCurrentId,
        containerParent: ownGraph.currentStageId,
        containerKind: 'parent',
        containerInside: inside,
        constituentRelation,
        constituentEntry: parent,
        constituentEntryName: parent.name?.main || '',
        constituentStageId: originalId,
        constituentIsCurrent: originalId === parentCurrentId
      }
      if (!existing) {
        sharedByOriginalId.set(originalId, candidate)
        nodes.push(candidate)
        injectedNodes.push(candidate)
      } else {
        Object.assign(existing, {
          ...candidate,
          id: existing.lineageId,
          lineageId: existing.lineageId,
          current: existing.current || candidate.current,
          containerInside: existing.containerInside || candidate.containerInside,
          constituentIsCurrent: existing.constituentIsCurrent || candidate.constituentIsCurrent
        })
      }
    }

    // Same truncation markers as constituents: ellipsis on the edge cards
    // where the parent entry's own history continues beyond the injected
    // (membership-overlapping) slice.
    markTruncatedEdges(injectedNodes, entryHistoryRangeSeconds(parent))

    appendInjectedLinks({
      childNodes: parentNodes, childLinks: parentGraph.links, idMap, prefix,
      sharedByOriginalId, linkKeys, links
    })
  }

  return { ...ownGraph, nodes, links }
}
