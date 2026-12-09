const CURRENT_STAGE_FIELDS = [
  'name', 'flag', 'logo', 'flagEnhanced', 'logoEnhanced', 'motto', 'type', 'languages',
  'capital', 'currency', 'location', 'memberships', 'constituentOf', 'contactInfo',
  'websites', 'uncertain', 'foundationDate', 'dissolutionDate'
]

export function currentStageRecord(entry, relatedEntries = []) {
  const currentId = entry?.historicalLineage?.currentId
  if (currentId == null || currentId === '') return null
  const stages = entry?.historicalLineage?.stages || []
  const candidates = [
    ...(Array.isArray(relatedEntries) ? relatedEntries : []),
    entry,
    ...(Array.isArray(entry?.historicalProject?.entries) ? entry.historicalProject.entries : [])
  ]
  const resolveOwner = (owner) => {
    if (!owner?.period?.ref) return owner
    const referenceId = String(owner.period.ref)
    for (const candidate of candidates) {
      const match = (candidate?.historicalLineage?.stages || []).find((item) =>
        (String(item?.id || '') === referenceId || String(item?.period?.id || '') === referenceId) && !item?.period?.ref
      )
      if (match) return match
    }
    return owner
  }
  const stage = stages.find(
    (stage) => String(stage?.id || stage?.period?.id || '') === String(currentId)
  )
  if (stage) return resolveOwner(stage)
  for (const owner of stages) {
    const occurrence = (owner?.occurrences || []).find((item) => String(item?.id || '') === String(currentId))
    if (occurrence) {
      const resolvedOwner = resolveOwner(owner)
      return { ...resolvedOwner, stageRecord: resolvedOwner, currentOccurrence: occurrence }
    }
  }
  return null
}

function resolveStagePeriod(entry, record, relatedEntries = []) {
  const period = record?.period
  if (!period?.ref) return period || null
  const referenceId = String(period.ref)
  const candidates = [
    ...(Array.isArray(relatedEntries) ? relatedEntries : []),
    ...(Array.isArray(entry?.historicalProject?.entries) ? entry.historicalProject.entries : [])
  ]
  for (const candidate of candidates) {
    for (const stage of candidate?.historicalLineage?.stages || []) {
      const stageId = String(stage?.id || '')
      if ((stageId === referenceId || String(stage?.period?.id || '') === referenceId) && !stage?.period?.ref) {
        return stage.period
      }
    }
    const candidateCurrentId = String(candidate?.historicalLineage?.currentId || '')
    if (candidateCurrentId === referenceId) {
      const projected = {}
      for (const field of CURRENT_STAGE_FIELDS) {
        if (candidate?.[field] !== undefined) projected[field] = candidate[field]
      }
      if (Object.keys(projected).length) return projected
    }
  }
  return period
}

export function currentStagePeriod(entry, relatedEntries = []) {
  const record = currentStageRecord(entry, relatedEntries)
  const period = resolveStagePeriod(entry, record, relatedEntries)
  if (!period) return null
  if (!record.currentOccurrence) return period
  const occurrence = record.currentOccurrence
  const projected = { ...period }
  const from = occurrence.foundationDate ?? occurrence.from
  const to = occurrence.dissolutionDate ?? occurrence.to
  if (from != null) projected.foundationDate = from
  else delete projected.foundationDate
  if (to != null) projected.dissolutionDate = to
  else delete projected.dissolutionDate
  if (occurrence.uncertain) projected.uncertain = occurrence.uncertain
  if (occurrence.memberships !== undefined) projected.memberships = occurrence.memberships
  if (occurrence.constituentOf !== undefined) projected.constituentOf = occurrence.constituentOf
  return projected
}

/** Runtime view of a normalized directory entry, with its selected stage projected for existing UI consumers. */
export function projectCurrentStage(entry, relatedEntries = []) {
  const period = currentStagePeriod(entry, relatedEntries)
  if (!period || period.ref) return entry
  const projected = { ...entry }
  for (const field of CURRENT_STAGE_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(period, field)) projected[field] = period[field]
    else if (field === 'name') projected.name = { main: '' }
    else if (['type', 'languages', 'memberships', 'contactInfo', 'websites', 'uncertain'].includes(field)) projected[field] = []
    else if (field === 'location') projected.location = { latitude: 0, longitude: 0 }
    else if (['flag', 'logo', 'flagEnhanced', 'logoEnhanced', 'motto', 'capital', 'currency'].includes(field)) projected[field] = ''
    else if (field === 'constituentOf') delete projected[field]
    else if (field === 'foundationDate') projected.foundationDate = { _seconds: 0 }
    else delete projected[field]
  }
  projected.currentStageId = String(entry.historicalLineage.currentId)
  return projected
}

export function stageDataFromEntry(entry) {
  const result = {}
  for (const field of CURRENT_STAGE_FIELDS) {
    if (entry?.[field] !== undefined) result[field] = entry[field]
  }
  return result
}

/**
 * The primary project entry repeats the top-level historicalLineage verbatim.
 * Issue bodies are size-limited, so serialized submissions drop that copy;
 * consumers resolve the primary through `historicalProject.primaryEntryId`.
 */
export function dedupeHistoricalProjectPrimaryLineage(project) {
  if (project?.version !== 1 || !Array.isArray(project.entries)) return project
  const primaryId = String(project.primaryEntryId || '')
  let changed = false
  const entries = project.entries.map((projectEntry) => {
    if (!projectEntry || String(projectEntry.id || '') !== primaryId || !projectEntry.historicalLineage) {
      return projectEntry
    }
    changed = true
    const rest = { ...projectEntry }
    delete rest.historicalLineage
    return rest
  })
  return changed ? { ...project, entries } : project
}

export function removeProjectedStageFields(entry) {
  const result = { ...entry }
  for (const field of CURRENT_STAGE_FIELDS) delete result[field]
  delete result.currentStageId
  return result
}

export function setCurrentStageField(entry, field, value, relatedEntries = []) {
  const currentRecord = currentStageRecord(entry, relatedEntries)
  const stage = currentRecord?.stageRecord || currentRecord
  if (!stage) return false
  stage.period = { ...(stage.period || {}), [field]: value }
  return true
}
