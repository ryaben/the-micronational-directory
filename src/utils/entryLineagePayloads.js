import {
  csvToArray,
  PERIOD_ADDITIONAL_FIELDS
} from './historicalPeriodDrafts.js'
import { dateToTimestamp, preferExplicitLineageLink, timestampSeconds } from './historicalPeriods.js'
import { serializeConstituentOfList } from './constituentOf.js'
import { ENTRY_TYPES, ENTRY_TYPE_CONFIG } from '../constants/entries.js'
import { createFirestoreStyleId } from './firestoreStyleId.js'
import { MICRONATION_ENTRY_TYPES } from '../constants/entryForm.js'
import { removeProjectedStageFields } from './entryCurrentStage.js'
import {
  historicalLineageTerminalIds,
  reachableMainPathTerminalIds
} from './historicalLineageGraph.js'

export function draftToPeriodPayload(draft, context, currentImagePath = null) {
  if (!draft) return null
  const { entryType, inheritedPeriodValues } = context
  if (draft.ref) {
    const reference = { ref: draft.ref }
    const foundationSeconds = timestampSeconds(draft.from)
    if (foundationSeconds != null) reference.foundationDate = { _seconds: foundationSeconds }
    const dissolutionSeconds = timestampSeconds(draft.to)
    if (dissolutionSeconds != null) reference.dissolutionDate = { _seconds: dissolutionSeconds }
    if (draft.uncertain?.includes('dissolutionDate')) reference.uncertain = ['dissolutionDate']
    return reference
  }
  const period = { id: draft.id || createFirestoreStyleId() }
  const inheritedAdditional = draft.inheritAdditional ? inheritedPeriodValues : null
  const uncertain = (Array.isArray(draft.uncertain) ? draft.uncertain : []).filter(
    (field) => !PERIOD_ADDITIONAL_FIELDS.includes(field)
  )
  uncertain.push(
    ...(inheritedAdditional
      ? inheritedAdditional.uncertain
      : (draft.uncertain || []).filter((field) => PERIOD_ADDITIONAL_FIELDS.includes(field)))
  )
  period.uncertain = [...new Set(uncertain)]
  const name = {}
  if (draft.nameMain?.trim()) name.main = draft.nameMain.trim()
  if (entryType === ENTRY_TYPES.MICRONATION) {
    if (draft.nameTitle?.trim()) name.title = draft.nameTitle.trim()
  } else if (draft.nameAlt?.trim()) {
    name.mainAlt = draft.nameAlt.trim()
  }
  if (Object.keys(name).length) period.name = name
  if (entryType === ENTRY_TYPES.MICRONATION) {
    const altNames = (Array.isArray(draft.altNames) ? draft.altNames : [])
      .map((item) => ({ main: String(item?.main || '').trim(), title: String(item?.title || '').trim() }))
      .filter((item) => item.main)
    if (altNames.length) {
      period.name = { ...(period.name || {}), alt: altNames }
    }
  }
  const fromSeconds = timestampSeconds(draft.from)
  const toSeconds = timestampSeconds(draft.to)
  if (fromSeconds != null) period.foundationDate = { _seconds: fromSeconds }
  if (toSeconds != null) period.dissolutionDate = { _seconds: toSeconds }
  const imageField = ENTRY_TYPE_CONFIG[entryType].imageField
  if (draft.flagMode === 'url' && draft.flagUrl?.trim()) {
    period[imageField] = draft.flagUrl.trim()
  } else if (draft.flagMode === 'inherit' && currentImagePath) {
    // Snapshot the current image path: flag uploads always create a new
    // timestamped file, so the period keeps pointing at its own copy.
    period[imageField] = currentImagePath
  }
  // The enhanced image is a current-stage-only field persisted inside the
  // period snapshot (entry-level copies are stripped as projected stage
  // fields). `enhancedImage` carries the freshest form value; drafts built
  // from stored nodes may also carry `flagEnhanced`/`logoEnhanced` directly.
  const isCurrentStageDraft = String(draft.lineageId) === String(context.currentStageId)
  if (isCurrentStageDraft) {
    const enhancedField = imageField === 'flag' ? 'flagEnhanced' : 'logoEnhanced'
    const enhanced = String(draft.enhancedImage ?? draft[enhancedField] ?? '').trim()
    if (enhanced) period[enhancedField] = enhanced
  }
  if (draft.advanced || draft.inheritAdditional) {
    const additional = inheritedAdditional || draft
    period.motto = String(additional.motto || '').trim()
    if (entryType === ENTRY_TYPES.MICRONATION) {
      period.capital = String(additional.capital || '').trim()
      period.currency = String(additional.currency || '').trim()
      period.location = {
        latitude: Number(additional.location?.latitude ?? 0),
        longitude: Number(additional.location?.longitude ?? 0)
      }
      period.type = Array.isArray(additional.type)
        ? [...additional.type]
        : [
            ...(additional.typePhysical ? [MICRONATION_ENTRY_TYPES.PHYSICAL] : []),
            ...(additional.typeDigital ? [MICRONATION_ENTRY_TYPES.DIGITAL] : []),
            ...(additional.typeFictional ? [MICRONATION_ENTRY_TYPES.FICTIONAL] : [])
          ]
    }
    period.languages = csvToArray(additional.languages)
    if (entryType === ENTRY_TYPES.MICRONATION) {
      period.memberships = csvToArray(additional.memberships)
      const constituentOf = serializeConstituentOfList(additional.constituentOf)
      if (constituentOf) period.constituentOf = constituentOf
    }
    period.contactInfo = csvToArray(additional.contactInfo)
    period.websites = csvToArray(additional.websites)

  }
  return period
}

export function historicalAncestors(links, terminalId, currentId = terminalId) {
  const normalizeId = (value) => String(value ?? '') === '$current' ? String(currentId) : String(value ?? '')
  const ancestors = new Set()
  let frontier = new Set([String(terminalId)])
  while (frontier.size) {
    const previous = links
      .filter((link) => frontier.has(normalizeId(link.to)))
      .map((link) => normalizeId(link.from))
      .filter((id) => id && !ancestors.has(id))
    if (!previous.length) break
    previous.forEach((id) => ancestors.add(id))
    frontier = new Set(previous)
  }
  return ancestors
}

export function buildHistoricalLineagePayload(context, currentImagePath = null, terminalId = context.currentStageId, sharedStageIds = new Set()) {
  const { historyLineage, isProjectEntryMode, currentStageId, entryType, inheritedPeriodValues } = context
  const ancestorIds = isProjectEntryMode
    ? historicalAncestors(historyLineage?.links || [], terminalId, currentStageId)
    : null
  const terminalOccurrence = (historyLineage?.nodes || []).find((draft) =>
    draft.occurrence && String(draft.lineageId) === String(terminalId)
  )
  const terminalOwnerId = terminalOccurrence ? String(terminalOccurrence.occurrenceStageId) : ''
  let stageDrafts = (historyLineage?.nodes || []).filter((draft) =>
    !draft.occurrence && (String(draft.lineageId) === String(terminalId) ||
      String(draft.lineageId) === terminalOwnerId ||
      (!ancestorIds || ancestorIds.has(String(draft.lineageId)) || draft.contextOnly))
  )
  // The root's editable values live in the form draft, even if an older copy
  // of that stage is already present in the graph. Always serialize the latest
  // snapshot when it is shared as an ancestor by a secondary entry.
  const currentOccurrenceOwner = terminalOccurrence && String(terminalId) === String(currentStageId)
    ? terminalOwnerId
    : ''
  const rootStageId = currentOccurrenceOwner || String(currentStageId)
  const rootIsIncluded = ancestorIds?.has(rootStageId) || terminalOwnerId === rootStageId
  if (rootIsIncluded && context.currentStageDraft) {
    const rootIndex = stageDrafts.findIndex((draft) => String(draft.lineageId) === rootStageId)
    const existingRoot = rootIndex >= 0 ? stageDrafts[rootIndex] : {}
    const rootDraft = {
      ...existingRoot,
      ...context.currentStageDraft,
      lineageId: rootStageId,
      id: rootStageId,
      ...(currentOccurrenceOwner ? {
        from: existingRoot.from ?? existingRoot.foundationDate ?? null,
        to: existingRoot.to ?? existingRoot.dissolutionDate ?? null
      } : {}),
      current: false
    }
    if (rootIndex >= 0) stageDrafts.splice(rootIndex, 1, rootDraft)
    else stageDrafts = [...stageDrafts, rootDraft]
  }
  const includedStageIds = new Set([
    ...(ancestorIds || []), String(currentStageId), String(terminalId), terminalOwnerId
  ])
  const occurrenceDrafts = (historyLineage?.nodes || []).filter((draft) =>
    draft.occurrence && (String(draft.lineageId) === String(terminalId) || !ancestorIds || ancestorIds.has(String(draft.lineageId)) ||
      includedStageIds.has(String(draft.occurrenceStageId)) || draft.contextOnly)
  )
  const payloadContext = { entryType, inheritedPeriodValues, currentStageId }
  const serializeOccurrences = (draft) => occurrenceDrafts
    .filter((occurrence) => String(occurrence.occurrenceStageId) === String(draft.lineageId))
    .map((occurrence) => {
      const item = { id: occurrence.lineageId }
      const from = dateToTimestamp(occurrence.from)
      const to = dateToTimestamp(occurrence.to)
      if (from != null) item.foundationDate = from
      if (to != null) item.dissolutionDate = to
      if (Object.prototype.hasOwnProperty.call(occurrence, 'memberships')) {
        item.memberships = [...(occurrence.memberships || [])]
      }
      if (Object.prototype.hasOwnProperty.call(occurrence, 'constituentOf')) {
        item.constituentOf = serializeConstituentOfList(occurrence.constituentOf) || []
      }
      if (occurrence.uncertain?.length) item.uncertain = [...occurrence.uncertain]
      return item
    })
  const serializeStage = (draft) => {
    if (draft.contextOnly || sharedStageIds.has(draft.lineageId)) {
      const period = { ref: draft.ref || draft.lineageId }
      const from = draft.from ?? draft.foundationDate
      if (from != null) period.foundationDate = dateToTimestamp(from)
      const to = draft.to ?? draft.dissolutionDate
      if (to != null) period.dissolutionDate = dateToTimestamp(to)
      const occurrences = serializeOccurrences(draft)
      return {
        id: draft.lineageId,
        period,
        ...(occurrences.length ? { occurrences } : {})
      }
    }
    const period = draftToPeriodPayload(
      { ...draft, id: draft.id || draft.lineageId },
      payloadContext,
      currentImagePath
    )
    if (draft.sourceEntryId) period.sourceEntryId = String(draft.sourceEntryId)
    const occurrences = serializeOccurrences(draft)
    return {
      id: draft.lineageId,
      ...(draft.entryId ? { entryId: String(draft.entryId) } : {}),
      period,
      ...(occurrences.length ? { occurrences } : {})
    }
  }
  const stages = stageDrafts
    .filter((draft) => String(draft.lineageId) !== String(terminalId))
    .map(serializeStage)
  const terminalDraft = stageDrafts.find((draft) => String(draft.lineageId) === String(terminalId))
  const currentDraft = terminalOccurrence
    ? null
    : String(terminalId) === String(currentStageId)
      ? context.currentStageDraft
      : terminalDraft
  if (currentDraft) {
    stages.push(serializeStage({ ...currentDraft, lineageId: String(terminalId), current: true }))
  }
  const stageIds = new Set([
    ...stages.map((stage) => String(stage.id)),
    ...occurrenceDrafts.map((occurrence) => String(occurrence.lineageId))
  ])
  const normalizeLinkId = (value) => String(value ?? '') === '$current'
    ? String(currentStageId)
    : String(value ?? '')
  const serializedLinks = (historyLineage?.links || []).map((link) => ({
    ...link,
    from: normalizeLinkId(link.from),
    to: normalizeLinkId(link.to)
  }))
    .filter((link) => {
      const from = String(link.from ?? '')
      const to = String(link.to ?? '')
      const targetIsInSubgraph = ancestorIds
        ? (ancestorIds.has(to) || stageIds.has(to) || to === terminalId)
        : stageIds.has(to) || to === currentStageId || to === '$current'
      const sourceIsInSubgraph = !ancestorIds || ancestorIds.has(from) || from === String(currentStageId) ||
        (historyLineage?.nodes || []).some((node) => node.lineageId === from && node.contextOnly)
      return stageIds.has(from) && targetIsInSubgraph && from !== to && sourceIsInSubgraph
    })
    .map((link) => {
      const from = String(link.from)
      const to = String(link.to)
      return {
        from,
        to: to === terminalId || (!ancestorIds && to === currentStageId)
          ? String(terminalId)
          : to,
        linkType: link.relation || 'continuity',
        ...(link.laneAnchor != null && link.laneAnchor !== ''
          ? { laneAnchor: String(link.laneAnchor) }
          : {})
      }
    })
  const uniqueLinks = new Map()
  for (const link of serializedLinks) {
    const key = `${link.from}\u0000${link.to}`
    uniqueLinks.set(key, preferExplicitLineageLink(uniqueLinks.get(key), link))
  }
  const links = [...uniqueLinks.values()]

  return { version: 2, currentId: String(terminalId), stages, links }
}

export function buildHistoricalProjectPayload(context, primaryEntry, currentImagePath) {
  const { historyLineage, currentStageId } = context
  const graphNodes = [...(historyLineage?.nodes || [])]
  if (!graphNodes.some((node) => String(node.lineageId) === String(currentStageId))) {
    graphNodes.push({ ...context.currentStageDraft, lineageId: String(currentStageId) })
  }
  const terminalIds = historicalLineageTerminalIds(graphNodes, historyLineage?.links || [], currentStageId)
  if (!terminalIds.size) terminalIds.add(String(currentStageId))
  const terminalNodes = [...terminalIds].map((id) =>
    graphNodes.find((node) => String(node.lineageId) === String(id)) ||
    (String(id) === String(currentStageId) ? context.currentStageDraft : null)
  ).filter(Boolean)
  const primaryEntryId = primaryEntry.id || currentStageId
  const mainPathTerminals = [...reachableMainPathTerminalIds(
    currentStageId,
    terminalIds,
    graphNodes,
    historyLineage?.links || [],
    currentStageId
  )]
  const mainPathCandidates = terminalNodes.filter((node) => mainPathTerminals.includes(String(node.lineageId)))
  const primaryTerminal = terminalNodes.find((node) => String(node.lineageId) === String(currentStageId)) ||
    (mainPathCandidates.length === 1 ? mainPathCandidates[0] : null) ||
    terminalNodes.find((node) => String(node.entryId || '') === String(primaryEntryId)) ||
    terminalNodes[0]
  const primaryTerminalId = String(primaryTerminal?.lineageId || currentStageId)
  const secondaryTerminals = terminalNodes.filter((node) => {
    if (String(node.lineageId) === primaryTerminalId) return false
    // Occurrences mirror their owning stage's identity — a dead-end
    // appearance is not a separate micronational branch.
    if (node.occurrence) return false
    // Reused, referenced, or foreign-context stages belong to other entries
    // or shared period definitions: they can appear as ancestors inside a
    // serialized lineage, but they can never root a new directory entry.
    if (
      node.contextOnly ||
      node.containerParent ||
      node.sourceEntryId ||
      node.reusableId ||
      node.ref
    ) return false
    return true
  })
  const primaryAncestors = historicalAncestors(historyLineage?.links || [], primaryTerminalId, currentStageId)
  const entries = [{
    ...removeProjectedStageFields(primaryEntry),
    id: primaryEntryId,
    historicalLineage: buildHistoricalLineagePayload(context, currentImagePath, primaryTerminalId)
  }]
  const ownedStageIds = new Set([...primaryAncestors, String(currentStageId), primaryTerminalId])
  const usedEntryIds = new Set([String(primaryEntryId)])
  for (const currentNode of secondaryTerminals) {
    if (!currentNode.entryId || usedEntryIds.has(String(currentNode.entryId))) {
      currentNode.entryId = createFirestoreStyleId()
    }
    usedEntryIds.add(String(currentNode.entryId))
    const entry = {
      id: currentNode.entryId,
      author: primaryEntry.author,
      creationDate: primaryEntry.creationDate,
      historicalLineage: buildHistoricalLineagePayload(context, currentImagePath, currentNode.lineageId)
    }
    const ancestors = historicalAncestors(historyLineage?.links || [], currentNode.lineageId, currentStageId)
    const shared = new Set([...ancestors].filter((id) => ownedStageIds.has(id)))
    entry.historicalLineage = buildHistoricalLineagePayload(context, currentImagePath, currentNode.lineageId, shared)
    entries.push(entry)
    ancestors.forEach((id) => ownedStageIds.add(id))
  }
  return { version: 1, primaryEntryId, entries }
}

/**
 * Drops phantom secondary entries from a parsed `historicalProject`. Older
 * submissions could serialize dead-end occurrences, unlinked reused stages,
 * or duplicated subtrees as separate publishable entries; they must not
 * surface during moderation or approval. Returns null when nothing valid
 * remains beyond the primary entry.
 */
export function sanitizeHistoricalProjectEntries(project, directories = {}, primaryLineage = null) {
  const entries = project?.entries
  if (!Array.isArray(entries) || entries.length <= 1) return project || null
  const primaryId = String(project.primaryEntryId || entries[0]?.id || '')
  const published = [
    ...(directories.micronations || []),
    ...(directories.organizations || [])
  ]
  const publishedStageOwner = new Map()
  for (const entry of published) {
    const ownerId = String(entry?.id || entry?.directoryId || '')
    for (const stage of entry?.historicalLineage?.stages || []) {
      if (stage?.id) publishedStageOwner.set(String(stage.id), ownerId)
      for (const occurrence of stage?.occurrences || []) {
        if (occurrence?.id) publishedStageOwner.set(String(occurrence.id), ownerId)
      }
    }
  }
  const stageIdsOf = (entry) => {
    const ids = []
    for (const stage of entry?.historicalLineage?.stages || []) {
      if (stage?.id) ids.push(String(stage.id))
      for (const occurrence of stage?.occurrences || []) {
        if (occurrence?.id) ids.push(String(occurrence.id))
      }
    }
    return ids
  }
  const isPhantomEntry = (entry, claimedStageIds) => {
    const lineage = entry?.historicalLineage
    const stages = Array.isArray(lineage?.stages) ? lineage.stages : []
    const currentId = String(lineage?.currentId || '')
    const occurrenceIds = new Set(
      stages.flatMap((stage) =>
        (stage?.occurrences || []).map((occurrence) => String(occurrence?.id || ''))
      )
    )
    // An occurrence can terminate a path but can never root an entry.
    if (currentId && occurrenceIds.has(currentId)) return true
    const stageIds = stageIdsOf(entry)
    // A subtree already serialized under another project entry is a duplicate.
    if (stageIds.length && stageIds.every((id) => claimedStageIds.has(id))) return true
    const currentStage =
      stages.find((stage) => String(stage?.id) === currentId) ||
      stages.find((stage) => stage?.current)
    const sourceEntryId = String(currentStage?.period?.sourceEntryId || '')
    if (sourceEntryId) {
      const stageOwner = publishedStageOwner.get(String(currentStage?.id || ''))
      // The current stage is a verbatim copy of a published entry's stage.
      if (stageOwner === sourceEntryId) return true
      // Current-stage ids follow `current-<entryId>`; a match means the stage
      // belongs to the source entry even without directory data.
      if (!stageOwner && String(currentStage?.id || '') === `current-${sourceEntryId}`) {
        return true
      }
    }
    return false
  }
  const claimedStageIds = new Set(stageIdsOf({ historicalLineage: primaryLineage }))
  const kept = []
  entries.forEach((entry, index) => {
    const isPrimary = index === 0 || String(entry?.id || '') === primaryId
    if (isPrimary || !isPhantomEntry(entry, claimedStageIds)) {
      kept.push(entry)
      for (const id of stageIdsOf(entry)) claimedStageIds.add(id)
    }
  })
  if (kept.length === entries.length) return project
  if (kept.length <= 1) return null
  return { ...project, entries: kept }
}
