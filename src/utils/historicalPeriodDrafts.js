import { createFirestoreStyleId } from './firestoreStyleId.js'
import { normalizeLineageLinks, preferExplicitLineageLink, resolveCurrentStageId, timestampSeconds } from './historicalPeriods.js'
import { constituentOfDraftList, constituentOfScopedToRange, hasConstituentOfValue } from './constituentOf.js'

let periodDraftKey = 0

function nextPeriodDraftKey() {
  return ++periodDraftKey
}

export function secondsToDate(seconds) {
  return seconds == null ? null : new Date(seconds * 1000)
}

export function csvToArray(value) {
  const items = Array.isArray(value) ? value : String(value || '').split(',')
  return items.map((item) => String(item).trim()).filter(Boolean)
}

function periodHasAdvancedData(period) {
  return Boolean(
    period?.motto ||
      period?.capital ||
      period?.currency ||
      period?.type?.length ||
      period?.languages?.length ||
      period?.memberships?.length ||
      hasConstituentOfValue(period?.constituentOf) ||
      period?.contactInfo?.length ||
      period?.websites?.length
  )
}

export const PERIOD_ADDITIONAL_FIELDS = [
  'motto',
  'capital',
  'currency',
  'type',
  'location',
  'languages',
  'memberships',
  'constituentOf',
  'contactInfo',
  'websites'
]

export function inheritedPeriodFields(entry) {
  return {
    motto: entry?.motto || '',
    capital: entry?.capital || '',
    currency: entry?.currency || '',
    location: {
      latitude: Number(entry?.location?.latitude ?? 0),
      longitude: Number(entry?.location?.longitude ?? 0)
    },
    type: Array.isArray(entry?.type) ? [...entry.type] : [],
    languages: Array.isArray(entry?.languages) ? [...entry.languages] : [],
    memberships: Array.isArray(entry?.memberships) ? [...entry.memberships] : [],
    contactInfo: Array.isArray(entry?.contactInfo) ? [...entry.contactInfo] : [],
    websites: Array.isArray(entry?.websites) ? [...entry.websites] : [],
    uncertain: Array.isArray(entry?.uncertain) ? [...entry.uncertain] : []
  }
}

function samePeriodValue(first, second) {
  return JSON.stringify(first) === JSON.stringify(second)
}

export function periodToDraft(period, inherited = {}) {
  if (!period || typeof period !== 'object' || Array.isArray(period)) return null
  const base = {
    _key: nextPeriodDraftKey(),
    id: '',
    ref: '',
    sourceEntryId: period.sourceEntryId ? String(period.sourceEntryId) : '',
    uncertain: [],
    inheritAdditional: true,
    nameMain: '',
    nameTitle: '',
    nameAlt: '',
    from: null,
    to: null,
    flagMode: 'inherit',
    flagUrl: '',
    advanced: false,
    motto: '',
    capital: '',
    currency: '',
    location: { ...(inherited.location || { latitude: 0, longitude: 0 }) },
    languages: [],
    memberships: [],
    members: [],
    constituentOf: [],
    contactInfo: [],
    websites: [],
    typePhysical: false,
    typeDigital: false,
    typeFictional: false
  }
  if (period.ref) {
    return {
      ...base,
      ref: period.ref,
      to: secondsToDate(timestampSeconds(period.dissolutionDate ?? period.defunctionDate ?? period.to)),
      uncertain: Array.isArray(period.uncertain) ? [...period.uncertain] : []
    }
  }
  const name =
    period.name && typeof period.name === 'object'
      ? period.name
      : typeof period.name === 'string'
      ? { main: period.name }
      : {}
  const image = period.flag || period.logo || ''
  // Constituent relations are stage-scoped: phases that never overlap the
  // stage's own lifetime are dead data (usually stamped by inheritance) and
  // are dropped so they cannot be re-serialized or painted.
  const stageRange = {
    start: timestampSeconds(period.foundationDate ?? period.from),
    end: timestampSeconds(period.dissolutionDate ?? period.defunctionDate ?? period.to)
  }
  const scopedConstituentOf = constituentOfScopedToRange(period.constituentOf, stageRange)
  const periodFieldValue = (field) =>
    field === 'constituentOf' ? scopedConstituentOf : period[field]
  const advancedValues = Object.fromEntries(
    PERIOD_ADDITIONAL_FIELDS.map((field) => [field, periodFieldValue(field) ?? inherited[field] ?? (field === 'location' ? { latitude: 0, longitude: 0 } : ['type', 'languages', 'memberships', 'contactInfo', 'websites'].includes(field) ? [] : '')])
  )
  const hasDifferentAdditionalValues = PERIOD_ADDITIONAL_FIELDS.some((field) => {
    if (field === 'constituentOf') {
      return scopedConstituentOf.length > 0 &&
        !samePeriodValue(
          constituentOfDraftList(scopedConstituentOf),
          constituentOfDraftList(inherited[field])
        )
    }
    return period[field] !== undefined &&
      !samePeriodValue(period[field], inherited[field])
  })
  const inheritedAdvancedUncertainty = (inherited.uncertain || []).filter((field) =>
    PERIOD_ADDITIONAL_FIELDS.includes(field)
  )
  const periodUncertainty = Array.isArray(period.uncertain) ? period.uncertain : []
  const hasDifferentAdvancedUncertainty =
    period.uncertain !== undefined &&
    !samePeriodValue(
      periodUncertainty.filter((field) => PERIOD_ADDITIONAL_FIELDS.includes(field)).sort(),
      [...inheritedAdvancedUncertainty].sort()
    )
  const uncertain =
    period.uncertain === undefined ? [...(inherited.uncertain || [])] : [...periodUncertainty]
  return {
    ...base,
    id: period.id || '',
    uncertain,
    inheritAdditional: !hasDifferentAdditionalValues && !hasDifferentAdvancedUncertainty,
    nameMain: name.main || '',
    nameTitle: name.title || '',
    nameAlt: name.mainAlt || '',
    altNames: Array.isArray(name.alt)
      ? name.alt.map((item) => ({ main: item?.main || '', title: item?.title || '' }))
      : [],
    from: secondsToDate(timestampSeconds(period.foundationDate ?? period.from)),
    to: secondsToDate(timestampSeconds(period.dissolutionDate ?? period.defunctionDate ?? period.to)),
    flagMode: image ? 'url' : 'inherit',
    flagUrl: image,
    advanced:
      periodHasAdvancedData(period) ||
      hasDifferentAdditionalValues ||
      hasDifferentAdvancedUncertainty,
    motto: advancedValues.motto,
    capital: advancedValues.capital,
    currency: advancedValues.currency,
    location: {
      latitude: Number(advancedValues.location?.latitude ?? 0),
      longitude: Number(advancedValues.location?.longitude ?? 0)
    },
    languages: [...advancedValues.languages],
    memberships: [...advancedValues.memberships],
    constituentOf: constituentOfDraftList(advancedValues.constituentOf),
    contactInfo: [...advancedValues.contactInfo],
    websites: [...advancedValues.websites],
    typePhysical: advancedValues.type.includes('Physical'),
    typeDigital: advancedValues.type.includes('Digital'),
    typeFictional: advancedValues.type.includes('Fictional')
  }
}

export function blankPeriodDraft(inherited = {}) {
  return {
    _key: nextPeriodDraftKey(),
    id: '',
    ref: '',
    uncertain: [...(inherited.uncertain || [])],
    inheritAdditional: true,
    nameMain: '',
    nameTitle: '',
    nameAlt: '',
    from: null,
    to: null,
    flagMode: 'inherit',
    flagUrl: '',
    advanced: false,
    motto: inherited.motto || '',
    capital: inherited.capital || '',
    currency: inherited.currency || '',
    location: { ...(inherited.location || { latitude: 0, longitude: 0 }) },
    languages: [...(inherited.languages || [])],
    memberships: [...(inherited.memberships || [])],
    members: [],
    constituentOf: constituentOfDraftList(inherited.constituentOf),
    contactInfo: [...(inherited.contactInfo || [])],
    websites: [...(inherited.websites || [])],
    typePhysical: (inherited.type || []).includes('Physical'),
    typeDigital: (inherited.type || []).includes('Digital'),
    typeFictional: (inherited.type || []).includes('Fictional')
  }
}

export function historicalLineageDraftFromEntry(entry, inherited = {}, currentStageId = resolveCurrentStageId(entry, '', createFirestoreStyleId())) {
  const lineage = entry?.historicalLineage
  if (lineage?.version === 2 && Array.isArray(lineage.stages)) {
    const primaryIds = new Set([
      entry?.id,
      entry?.directoryEntryId,
      entry?.directoryId,
      entry?.editTargetId,
      entry?.historicalProject?.primaryEntryId
    ].filter((id) => id != null && id !== '').map(String))
    const projectEntries = Array.isArray(entry?.historicalProject?.entries)
      ? entry.historicalProject.entries.filter((projectEntry) => !primaryIds.has(String(projectEntry?.id || '')))
      : []
    if (projectEntries.length) {
      const nodesById = new Map()
      const linksByKey = new Map()
      const sources = [
        { value: entry, currentId: String(currentStageId), isPrimary: true },
        ...projectEntries.map((projectEntry) => ({
          value: projectEntry,
          currentId: String(resolveCurrentStageId(projectEntry, '', createFirestoreStyleId())),
          isPrimary: false
        }))
      ]

      for (const source of sources) {
        const sourceLineage = source.value?.historicalLineage
        if (sourceLineage?.version !== 2 || !Array.isArray(sourceLineage.stages)) continue
        const sourceNodes = sourceLineage.stages.map((stage) => {
          const lineageId = String(stage.id || stage.period?.id || createFirestoreStyleId())
          const draft = {
            ...periodToDraft(stage.period || {}, inherited),
            lineageId,
            entryId: stage.entryId || (String(source.currentId) === lineageId ? source.value.id : ''),
            reusableId: stage.period?.sourceEntryId ? lineageId : '',
            current: Boolean(stage.current)
          }
          const previous = nodesById.get(lineageId)
          // Shared stages may be stored as refs in secondary entry histories.
          // Keep the full stage definition when another lineage provides it.
          if (!previous || (previous.ref && !draft.ref)) nodesById.set(lineageId, draft)
          for (const occurrence of stage.occurrences || []) {
            const occurrenceId = String(occurrence.id || createFirestoreStyleId())
            const occurrenceDraft = {
              _key: nextPeriodDraftKey(),
              lineageId: occurrenceId,
              occurrence: true,
              occurrenceStageId: lineageId,
              entryId: String(source.currentId) === occurrenceId ? source.value.id : '',
              nameMain: draft.nameMain,
              nameTitle: draft.nameTitle,
              flagUrl: draft.flagUrl,
              from: secondsToDate(timestampSeconds(occurrence.foundationDate ?? occurrence.from)),
              to: secondsToDate(timestampSeconds(occurrence.dissolutionDate ?? occurrence.to)),
              memberships: Array.isArray(occurrence.memberships) ? [...occurrence.memberships] : [],
              constituentOf: constituentOfDraftList(constituentOfScopedToRange(occurrence.constituentOf, {
                start: timestampSeconds(occurrence.foundationDate ?? occurrence.from),
                end: timestampSeconds(occurrence.dissolutionDate ?? occurrence.to)
              })),
              uncertain: Array.isArray(occurrence.uncertain) ? [...occurrence.uncertain] : [],
              current: String(source.currentId) === occurrenceId
            }
            const previousOccurrence = nodesById.get(occurrenceId)
            if (!previousOccurrence || occurrenceDraft.current) {
              nodesById.set(occurrenceId, {
                ...previousOccurrence,
                ...occurrenceDraft,
                entryId: occurrenceDraft.entryId || previousOccurrence?.entryId || '',
                nameMain: occurrenceDraft.nameMain || previousOccurrence?.nameMain || '',
                nameTitle: occurrenceDraft.nameTitle || previousOccurrence?.nameTitle || '',
                flagUrl: occurrenceDraft.flagUrl || previousOccurrence?.flagUrl || '',
                current: occurrenceDraft.current || previousOccurrence?.current || false
              })
            }
          }
          return lineageId
        })
        const normalizedLinks = normalizeLineageLinks(
          sourceLineage,
          source.value,
          sourceNodes,
          source.currentId
        )
        for (const link of normalizedLinks) {
          const key = `${link.from}\u0000${link.to}`
          // The primary entry is first, so keep its relation when project
          // entries contain a conflicting copy of the same edge.
          linksByKey.set(key, preferExplicitLineageLink(linksByKey.get(key), link))
        }

        if (!source.isPrimary && !nodesById.has(source.currentId)) {
          const imageField = source.value.flag !== undefined ? 'flag' : 'logo'
          const currentDraft = periodToDraft({
            ...source.value,
            id: source.currentId,
            foundationDate: source.value.foundationDate,
            dissolutionDate: source.value.dissolutionDate
          })
          if (currentDraft) {
            currentDraft.id = source.currentId
            currentDraft.lineageId = source.currentId
            currentDraft.current = true
            currentDraft.flagMode = source.value[imageField] ? 'url' : 'inherit'
            currentDraft.flagUrl = source.value[imageField] || ''
            currentDraft.inheritAdditional = false
            currentDraft.advanced = true
            nodesById.set(source.currentId, currentDraft)
          }
        }
      }

      return { nodes: [...nodesById.values()], links: [...linksByKey.values()] }
    }

    const nodes = lineage.stages.flatMap((stage) => {
      const lineageId = String(stage.id || stage.period?.id || createFirestoreStyleId())
      const draft = {
        ...periodToDraft(stage.period || {}, inherited),
        lineageId,
        entryId: stage.entryId || (String(lineage.currentId) === lineageId ? entry?.id : ''),
        reusableId: stage.period?.sourceEntryId
          ? String(stage.id || stage.period?.id || '')
          : '',
        current: Boolean(stage.current),
        contextOnly: Boolean(stage.contextOnly)
      }
      const occurrences = (stage.occurrences || []).map((occurrence) => {
        const occurrenceId = String(occurrence.id || createFirestoreStyleId())
        return {
          _key: nextPeriodDraftKey(),
          lineageId: occurrenceId,
          occurrence: true,
          occurrenceStageId: lineageId,
          entryId: String(lineage.currentId) === occurrenceId ? entry?.id : '',
          nameMain: draft.nameMain,
          nameTitle: draft.nameTitle,
          flagUrl: draft.flagUrl,
          from: secondsToDate(timestampSeconds(occurrence.foundationDate ?? occurrence.from)),
          to: secondsToDate(timestampSeconds(occurrence.dissolutionDate ?? occurrence.to)),
          memberships: Array.isArray(occurrence.memberships) ? [...occurrence.memberships] : [],
          constituentOf: constituentOfDraftList(constituentOfScopedToRange(occurrence.constituentOf, {
            start: timestampSeconds(occurrence.foundationDate ?? occurrence.from),
            end: timestampSeconds(occurrence.dissolutionDate ?? occurrence.to)
          })),
          uncertain: Array.isArray(occurrence.uncertain) ? [...occurrence.uncertain] : [],
          current: String(lineage.currentId) === occurrenceId
        }
      })
      return [draft, ...occurrences]
    })
    return {
      nodes,
      links: normalizeLineageLinks(
        lineage,
        entry,
        nodes.map((node) => node.lineageId),
        currentStageId
      )
    }
  }

  const stageGroups = (Array.isArray(entry?.periods) ? entry.periods : [])
    .map((item) => (Array.isArray(item) ? item : [item]))
    .map((group) => group.map((period) => {
      const draft = periodToDraft(period, inherited)
      if (draft) draft.lineageId = String(period.id || createFirestoreStyleId())
      return draft
    }).filter(Boolean))
    .filter((group) => group.length)
  const links = []
  for (let index = 0; index < stageGroups.length; index++) {
    const next = stageGroups[index + 1]
    const targetIds = next ? next.map((draft) => draft.lineageId) : [currentStageId]
    for (const draft of stageGroups[index]) {
      for (const to of targetIds) links.push({ from: draft.lineageId, to })
    }
  }
  return { nodes: stageGroups.flat(), links }
}
