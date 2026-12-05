import {
  csvToArray,
  PERIOD_ADDITIONAL_FIELDS
} from './historicalPeriodDrafts.js'
import { dateToTimestamp, timestampSeconds } from './historicalPeriods.js'
import { serializeConstituentOfList } from './constituentOf.js'
import { ENTRY_TYPES, ENTRY_TYPE_CONFIG } from '../constants/entries.js'
import { createFirestoreStyleId } from './firestoreStyleId.js'
import { MICRONATION_ENTRY_TYPES } from '../constants/entryForm.js'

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

export function historicalAncestors(links, terminalId) {
  const ancestors = new Set()
  let frontier = new Set([terminalId])
  while (frontier.size) {
    const previous = links.filter((link) => frontier.has(link.to)).map((link) => link.from).filter((id) => !ancestors.has(id))
    if (!previous.length) break
    previous.forEach((id) => ancestors.add(id))
    frontier = new Set(previous)
  }
  return ancestors
}

export function buildHistoricalLineagePayload(context, currentImagePath = null, terminalId = context.currentStageId, sharedStageIds = new Set()) {
  const { historyLineage, isProjectEntryMode, currentStageId, entryType, inheritedPeriodValues } = context
  const ancestorIds = isProjectEntryMode ? historicalAncestors(historyLineage?.links || [], terminalId) : null
  const stageDrafts = (historyLineage?.nodes || []).filter((draft) =>
    draft.lineageId !== terminalId &&
    (!ancestorIds || ancestorIds.has(draft.lineageId) || draft.contextOnly)
  )
  const payloadContext = { entryType, inheritedPeriodValues }
  const stages = stageDrafts.map((draft) => {
    if (draft.contextOnly || sharedStageIds.has(draft.lineageId)) {
      const period = { ref: draft.ref || draft.lineageId }
      const from = draft.from ?? draft.foundationDate
      if (from != null) period.foundationDate = dateToTimestamp(from)
      const to = draft.to ?? draft.dissolutionDate
      if (to != null) period.dissolutionDate = dateToTimestamp(to)
      return { id: draft.lineageId, period }
    }
    const period = draftToPeriodPayload(
      { ...draft, id: draft.id || draft.lineageId },
      payloadContext,
      currentImagePath
    )
    if (draft.sourceEntryId) period.sourceEntryId = String(draft.sourceEntryId)
    return { id: draft.lineageId, period }
  })
  const stageIds = new Set(stages.map((stage) => String(stage.id)))
  let links = (historyLineage?.links || [])
    .filter((link) => {
      const from = String(link.from ?? '')
      const to = String(link.to ?? '')
      const targetIsInSubgraph = ancestorIds
        ? (ancestorIds.has(to) || stageIds.has(to) || to === terminalId)
        : stageIds.has(to) || to === currentStageId || to === '$current'
      const sourceIsInSubgraph = !ancestorIds || ancestorIds.has(from) ||
        (historyLineage?.nodes || []).some((node) => node.lineageId === from && node.contextOnly)
      return stageIds.has(from) && targetIsInSubgraph && from !== to && sourceIsInSubgraph
    })
    .map((link) => {
      const from = String(link.from)
      const to = String(link.to)
      return {
        from,
        // Persist links to the root entry with '$current' so ID changes across
        // submission, moderation, and approval never orphan the current stage.
        to: to === terminalId || (!ancestorIds && (to === currentStageId || to === '$current')) ? '$current' : to,
        linkType: link.relation || 'continuity'
      }
    })
    .filter((link, index, list) => list.findIndex((item) => item.from === link.from && item.to === link.to) === index)

  return { version: 2, stages, links }
}

export function buildHistoricalProjectPayload(context, primaryEntry, currentImagePath) {
  const { historyLineage, currentStageId, entryType, inheritedPeriodValues } = context
  const payloadContext = { entryType, inheritedPeriodValues }
  const currentNodes = (historyLineage?.nodes || []).filter((node) => node.current && !node.contextOnly)
  const primaryAncestors = historicalAncestors(historyLineage?.links || [], currentStageId)
  const primaryEntryId = primaryEntry.id || currentStageId
  const entries = [{
    ...primaryEntry,
    id: primaryEntryId,
    historicalLineage: buildHistoricalLineagePayload(context, currentImagePath, currentStageId)
  }]
  const ownedStageIds = new Set(primaryAncestors)
  for (const currentNode of currentNodes) {
    const period = draftToPeriodPayload({ ...currentNode, id: currentNode.lineageId }, payloadContext, currentImagePath)
    const name = period?.name || { main: currentNode.nameMain || '' }
    const imageField = ENTRY_TYPE_CONFIG[entryType].imageField
    const entry = {
      id: currentNode.lineageId,
      name,
      author: primaryEntry.author,
      motto: period?.motto || '',
      languages: period?.languages || currentNode.languages || [],
      contactInfo: period?.contactInfo || currentNode.contactInfo || [],
      websites: period?.websites || currentNode.websites || [],
      uncertain: period?.uncertain || [],
      foundationDate: period?.foundationDate || currentNode.from,
      // A current node's explicit image is its own entry image. Keep it
      // ahead of the serialized period fallback so previews and generated
      // entries do not inherit the primary entry's flag accidentally.
      [imageField]: currentNode.flagUrl || period?.[imageField] || primaryEntry[imageField] || ''
    }
    if (entryType === ENTRY_TYPES.MICRONATION) {
      entry.type = period?.type || []
      entry.capital = period?.capital || ''
      entry.currency = period?.currency || ''
      entry.memberships = period?.memberships || []
      const constituentOf = serializeConstituentOfList(period?.constituentOf || currentNode.constituentOf)
      if (constituentOf) entry.constituentOf = constituentOf
      entry.location = period?.location || { latitude: 0, longitude: 0 }
    }
    const ancestors = historicalAncestors(historyLineage?.links || [], currentNode.lineageId)
    const shared = new Set([...ancestors].filter((id) => ownedStageIds.has(id)))
    entry.historicalLineage = buildHistoricalLineagePayload(context, currentImagePath, currentNode.lineageId, shared)
    entries.push(entry)
    ancestors.forEach((id) => ownedStageIds.add(id))
  }
  return { version: 1, primaryEntryId, entries }
}
