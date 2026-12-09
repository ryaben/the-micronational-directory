import {
  buildStages,
  hasHistoricalLineage,
  normalizeLineageLinks,
  resolveCurrentStageId,
  timestampSeconds
} from './historicalPeriods.js'
import {
  constituentOfMatchesEntry,
  entryConstituentRelations,
  entryLevelConstituentOf,
  findConstituentEntries,
  findEntryByReference,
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
    const nodes = (lineage.stages || []).flatMap((stage, index) => {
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

export function isSameDirectoryEntry(a, b) {
  if (!a || !b) return false
  const aId = a.id ?? a.directoryId
  const bId = b.id ?? b.directoryId
  if (aId != null && bId != null && String(aId) !== '' && String(bId) !== '') {
    return String(aId) === String(bId)
  }
  return Boolean(a.name?.main && a.name?.main === b.name?.main)
}

export function withConstituentGraphs(ownGraph, parentEntry, dirs) {
  const children = findConstituentEntries(parentEntry, dirs?.micronations || [])
  if (!children.length) return ownGraph

  const parentStart = timestampSeconds(parentEntry.foundationDate)
  const parentEnd = timestampSeconds(parentEntry.dissolutionDate)
  const nodes = [...ownGraph.nodes]
  const links = [...ownGraph.links]

  children.forEach((child, childIndex) => {
    const childGraph = buildEntryGraph(child, dirs)
    const prefix = `constituent:${child.id || child.name?.main || childIndex}:`
    const childCurrentId = String(childGraph.currentStageId)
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

    for (const node of childNodes) {
      const originalId = String(node.lineageId)
      const prefixedId = `${prefix}${originalId}`
      idMap.set(originalId, prefixedId)

      const relationCandidates = normalizeConstituentOfList(
        node.constituentOf !== undefined ? node.constituentOf : entryLevelConstituentOf(child)
      )
      const effectiveRelation = relationCandidates.find((relation) =>
        constituentOfMatchesEntry(relation, parentEntry)
      ) || null
      let inside = false
      if (effectiveRelation) {
        const range = nodeRangeSeconds(node)
        inside = constituentRelationPhases(effectiveRelation).some((phase) =>
          rangesOverlap(
            range.start,
            range.end,
            Math.max(parentStart ?? -Infinity, phase.from ?? -Infinity),
            Math.min(parentEnd ?? Infinity, phase.to ?? Infinity)
          ) || (range.start == null && parentStart == null && phase.from == null)
        )
      }

      nodes.push({
        ...node,
        id: prefixedId,
        lineageId: prefixedId,
        current: originalId === childCurrentId,
        containerParent: ownGraph.currentStageId,
        containerKind: 'constituent',
        containerInside: inside,
        constituentRelation: effectiveRelation,
        constituentEntry: child,
        constituentEntryName: child.name?.main || '',
        constituentStageId: originalId,
        constituentIsCurrent: originalId === childCurrentId
      })
    }

    for (const link of childGraph.links) {
      const from = idMap.get(String(link.from))
      const to = idMap.get(String(link.to))
      if (from && to) links.push({ ...link, from, to })
    }
  })

  return { ...ownGraph, nodes, links }
}

export function withParentGraphs(ownGraph, entry, dirs) {
  const relations = entryConstituentRelations(entry)
  if (!relations.length) return ownGraph

  const micronations = dirs?.micronations || []
  const byParent = new Map()
  for (const relation of relations) {
    const parent = findEntryByReference(relation, micronations)
    if (!parent || parent === entry) continue
    if (!byParent.has(parent)) byParent.set(parent, [])
    byParent.get(parent).push(relation)
  }
  if (!byParent.size) return ownGraph

  const nodes = [...ownGraph.nodes]
  const links = [...ownGraph.links]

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

    for (const node of parentNodes) {
      const originalId = String(node.lineageId)
      const prefixedId = `${prefix}${originalId}`
      idMap.set(originalId, prefixedId)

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
        )) || (originalId === parentCurrentId && phases.length > 0)
      })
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
      )) || (originalId === parentCurrentId && constituentRelation.phases.length > 0)

      nodes.push({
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
      })
    }

    for (const link of parentGraph.links) {
      const from = idMap.get(String(link.from))
      const to = idMap.get(String(link.to))
      if (from && to) links.push({ ...link, from, to })
    }
  }

  return { ...ownGraph, nodes, links }
}
