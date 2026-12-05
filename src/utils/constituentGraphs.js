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
  findConstituentEntries,
  findEntryByReference,
  normalizeConstituentOfList,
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
    const nodes = (lineage.stages || []).map((stage, index) => {
      const id = String(stage.id || stage.period?.id || `historical-${index}`)
      const period = stage.period || {}
      const card = cardsById.get(id)
      return graphNodeFromParts({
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
        constituentOf: period.constituentOf
      }, { current: Boolean(stage.current) })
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
        constituentOf: child.constituentOf
      }))
    }

    for (const node of childNodes) {
      const originalId = String(node.lineageId)
      const prefixedId = `${prefix}${originalId}`
      idMap.set(originalId, prefixedId)

      const relationCandidates = normalizeConstituentOfList(
        node.constituentOf !== undefined ? node.constituentOf : child.constituentOf
      )
      const effectiveRelation = relationCandidates.find((relation) =>
        constituentOfMatchesEntry(relation, parentEntry)
      ) || null
      let inside = false
      if (effectiveRelation) {
        const range = nodeRangeSeconds(node)
        inside = rangesOverlap(
          range.start,
          range.end,
          Math.max(parentStart ?? -Infinity, effectiveRelation.from ?? -Infinity),
          Math.min(parentEnd ?? Infinity, effectiveRelation.to ?? Infinity)
        ) || (range.start == null && parentStart == null && effectiveRelation.from == null)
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
        constituentOf: parent.constituentOf
      }))
    }

    for (const node of parentNodes) {
      const originalId = String(node.lineageId)
      const prefixedId = `${prefix}${originalId}`
      idMap.set(originalId, prefixedId)

      const range = nodeRangeSeconds(node)
      const inside = parentRelations.some((relation) => {
        const windowStart = Math.max(
          relation.from ?? -Infinity,
          relation.range?.start ?? -Infinity
        )
        const windowEnd = Math.min(
          relation.to ?? Infinity,
          relation.range?.end ?? Infinity
        )
        return rangesOverlap(range.start, range.end, windowStart, windowEnd)
      })

      nodes.push({
        ...node,
        id: prefixedId,
        lineageId: prefixedId,
        current: originalId === parentCurrentId,
        containerParent: ownGraph.currentStageId,
        containerKind: 'parent',
        containerInside: inside,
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
