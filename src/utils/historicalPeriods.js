/**
 * Historical stages and lineage helpers.
 *
 * New entries keep their current state at the root and store previous stages
 * in `historicalLineage`, a directed graph:
 *
 *   historicalLineage: {
 *     version: 2,
 *     currentId: '<stage-id-or-occurrence-id>',
 *     stages: [ { id, period: { ...stage snapshot }, occurrences: [{ id, foundationDate, dissolutionDate }] } ],
 *     links: [ { from: '<stage-or-occurrence-id>', to: '<stage-or-occurrence-id>', linkType: 'continuity|fusion|split|annexation|independence|refoundation' } ]
 *   }
 *
 * Legacy entries may still use the ordered `periods` array. The reader keeps
 * supporting it while edits migrate it into independent graph links. Stage
 * snapshots may omit values to inherit them from the current root entry.
 * `currentId` may point to an occurrence: its data mirrors the owner stage,
 * while its dates come from that individual appearance.
 *
 * Conventions:
 * - `foundationDate` at the root is the start date of the CURRENT stage, not
 *   the entity's origin. The origin is the `foundationDate` of the earliest
 *   period. A period's `foundationDate` is its own stage start, so previewing
 *   a past stage shows that stage's foundation natively.
 * - A period's `dissolutionDate` is the start date of the following stage; the
 *   current stage is ongoing unless the ROOT entry defines `dissolutionDate`
 *   (the entity ceased to exist in its current stage).
 */
import store from '../store'
import { createFirestoreStyleId } from './firestoreStyleId.js'
import {
  DEFAULT_HISTORICAL_LINEAGE_RELATION,
  HISTORICAL_LINEAGE_RELATIONS_BY_TYPE
} from '../constants/historicalLineage.js'

export const PERIOD_MUTABLE_FIELDS = [
  'name',
  'flag',
  'logo',
  'motto',
  'type',
  'languages',
  'capital',
  'currency',
  'location',
  'memberships',
  'constituentOf',
  'contactInfo',
  'websites',
  'uncertain',
  'foundationDate'
]

export function periodsOf(entry) {
  return Array.isArray(entry?.periods) ? entry.periods : []
}

export function hasHistoricalLineage(entry) {
  return entry?.historicalLineage?.version === 2 && Array.isArray(entry.historicalLineage.stages) && entry.historicalLineage.stages.length > 0
}

export function isParallelGroup(item) {
  return Array.isArray(item)
}

export function isPeriodRef(period) {
  return (
    period &&
    typeof period === 'object' &&
    !Array.isArray(period) &&
    typeof period.ref === 'string' &&
    period.ref.trim() !== '' &&
    period.name === undefined
  )
}

export function periodItems(periods) {
  const items = []
  for (const item of periods || []) {
    if (isParallelGroup(item)) {
      item.forEach((period, indexInGroup) => items.push({ period, group: item, indexInGroup }))
    } else {
      items.push({ period: item, group: null, indexInGroup: 0 })
    }
  }
  return items.filter(({ period }) => period && typeof period === 'object')
}

export function timestampSeconds(value) {
  if (value == null || value === '') return null
  if (value instanceof Date) {
    const time = value.getTime()
    return Number.isNaN(time) ? null : Math.floor(time / 1000)
  }
  const seconds = value?._seconds ?? value?.seconds
  if (seconds != null) {
    const numeric = Number(seconds)
    return Number.isFinite(numeric) ? numeric : null
  }
  const parsed = new Date(value)
  return Number.isNaN(parsed.getTime()) ? null : Math.floor(parsed.getTime() / 1000)
}

export function secondsToTimestamp(seconds) {
  return seconds == null ? null : { _seconds: Math.floor(Number(seconds)) }
}

export function dateToTimestamp(date) {
  if (!date) return null
  const seconds = timestampSeconds(date)
  return secondsToTimestamp(seconds)
}

export function periodStart(period) {
  return period?.foundationDate ?? period?.from
}

export function periodEnd(period) {
  return period?.dissolutionDate ?? period?.defunctionDate ?? period?.to
}

export function sortPeriods(periods) {
  return [...(periods || [])]
}

function normalizePeriodName(name) {
  if (name == null) return undefined
  if (typeof name === 'string') return name.trim() ? { main: name.trim() } : undefined
  if (typeof name === 'object') {
    const normalized = {}
    for (const key of ['main', 'mainAlt', 'title', 'titleAlt']) {
      if (typeof name[key] === 'string' && name[key].trim()) normalized[key] = name[key].trim()
    }
    if (Array.isArray(name.alt)) {
      normalized.alt = name.alt
        .map((item) =>
          typeof item === 'string' ? { main: item, title: '' } : { main: item?.main || '', title: item?.title || '' }
        )
        .filter((item) => item.main.trim())
    }
    return Object.keys(normalized).length ? normalized : undefined
  }
  return undefined
}

export function periodDisplayName(period) {
  const name = normalizePeriodName(period?.name)
  if (name?.main) return name.title ? `${name.main}, ${name.title}` : name.main
  // if (typeof period?.name === 'string' && period.name.trim()) return period.name.trim()
  return period?.ref || '—'
}

export function periodImage(period) {
  return period?.flag || period?.logo || ''
}

export function defaultDirectories() {
  return {
    micronations: store.getters.micronations || [],
    organizations: store.getters.organizations || []
  }
}

function allDirectoryEntries(directories) {
  const dirs = directories || defaultDirectories()
  return [...(dirs.micronations || []), ...(dirs.organizations || [])]
}

const EMPTY_DIRECTORY = Object.freeze([])
const historicalStageIndexCache = new WeakMap()

function lineageStageKeys(lineage) {
  const keys = new Set()
  for (const stage of lineage?.stages || []) {
    for (const value of [stage?.id, stage?.period?.id, stage?.period?.ref]) {
      if (value != null && String(value).trim()) keys.add(String(value))
    }
    for (const occurrence of stage?.occurrences || []) {
      if (occurrence?.id != null && String(occurrence.id).trim()) keys.add(String(occurrence.id))
    }
  }
  for (const link of lineage?.links || []) {
    for (const value of [link?.from, link?.to]) {
      if (value != null && String(value).trim() && String(value) !== '$current') keys.add(String(value))
    }
  }
  return [...keys]
}

function getHistoricalStageIndex(directories) {
  const micronations = Array.isArray(directories?.micronations) ? directories.micronations : EMPTY_DIRECTORY
  const organizations = Array.isArray(directories?.organizations) ? directories.organizations : EMPTY_DIRECTORY
  let organizationsCache = historicalStageIndexCache.get(micronations)
  if (!organizationsCache) {
    organizationsCache = new WeakMap()
    historicalStageIndexCache.set(micronations, organizationsCache)
  }
  const cached = organizationsCache.get(organizations)
  if (cached) return cached

  const entriesByStageId = new Map()
  const periodsById = new Map()
  const stageKeysByEntry = new WeakMap()
  for (const entry of allDirectoryEntries({ micronations, organizations })) {
    const currentStageId = resolveCurrentStageId(entry)
    if (currentStageId && !periodsById.has(String(currentStageId))) {
      periodsById.set(String(currentStageId), { period: entry, owner: entry })
    }
    for (const { period } of periodItems(periodsOf(entry))) {
      if (!isPeriodRef(period) && period.id != null && !periodsById.has(String(period.id))) {
        periodsById.set(String(period.id), { period, owner: entry })
      }
    }
    for (const stage of entry.historicalLineage?.stages || []) {
      const period = stage?.period
      if (!period || isPeriodRef(period)) continue
      for (const id of [stage?.id, period?.id]) {
        if (id != null && !periodsById.has(String(id))) periodsById.set(String(id), { period, owner: entry })
      }
    }
    if (hasHistoricalLineage(entry)) {
      const keys = lineageStageKeys(entry.historicalLineage)
      stageKeysByEntry.set(entry, keys)
      for (const key of keys) {
        if (!entriesByStageId.has(key)) entriesByStageId.set(key, [])
        entriesByStageId.get(key).push(entry)
      }
    }
  }
  const index = { entriesByStageId, periodsById, stageKeysByEntry }
  organizationsCache.set(organizations, index)
  return index
}

export function findPeriodById(id, selfEntry, directories) {
  if (!id) return null
  const dirs = directories || defaultDirectories()
  if (selfEntry) {
    const entry = selfEntry
    for (const { period } of periodItems(periodsOf(entry))) {
      if (!isPeriodRef(period) && period.id === id) return { period, owner: entry }
    }
    for (const stage of entry.historicalLineage?.stages || []) {
      const period = stage?.period
      if (!isPeriodRef(period) && (stage.id === id || period?.id === id)) return { period, owner: entry }
    }
  }
  return getHistoricalStageIndex(dirs).periodsById.get(String(id)) || null
}

function resolvePeriodObject(entry, period, directories, depth = 0) {
  if (depth > 4 || !period || typeof period !== 'object') return null
  if (isPeriodRef(period)) {
    const found = findPeriodById(period.ref, entry, directories)
    if (!found) return null
    const resolved = resolvePeriodObject(found.owner || entry, found.period, directories, depth + 1)
    if (!resolved) return null
    const foundationDate = period.foundationDate ?? period.from
    if (foundationDate !== undefined) resolved.foundationDate = foundationDate
    const dissolutionDate = period.dissolutionDate ?? period.defunctionDate ?? period.to
    if (dissolutionDate !== undefined) resolved.dissolutionDate = dissolutionDate
    return resolved
  }
  const resolved = { ...entry }
  for (const field of PERIOD_MUTABLE_FIELDS) {
    if (period[field] === undefined) continue
    if (field === 'name') {
      const periodName = normalizePeriodName(period.name)
      if (periodName) {
        resolved.name = { ...(entry.name || {}), ...periodName }
        for (const key of ['title', 'titleAlt']) {
          if (!Object.prototype.hasOwnProperty.call(periodName, key)) delete resolved.name[key]
        }
      }
    } else {
      resolved[field] = period[field]
    }
  }
  // Alternative names can change independently between stages. Older period
  // records without `name.alt` must not inherit the current stage's aliases.
  if (!Array.isArray(period.name?.alt)) delete resolved.name.alt
  // A past stage ends at its own dissolutionDate (or legacy `to`); it must not
  // inherit the root dissolutionDate, which belongs to the current stage only.
  const periodEndValue = period.dissolutionDate ?? period.defunctionDate ?? period.to
  if (periodEndValue !== undefined) resolved.dissolutionDate = periodEndValue
  else delete resolved.dissolutionDate
  return resolved
}

export function resolvePeriod(entry, period, directories) {
  return resolvePeriodObject(entry, period, directories)
}

export function resolveCurrentStageId(entry, explicitTargetId = '', fallbackId = '$current') {
  const candidate =
    entry?.historicalLineage?.currentId ||
    explicitTargetId ||
    entry?.editTargetId ||
    entry?.directoryEntryId ||
    entry?.directoryId ||
    entry?.id
  return String(candidate || fallbackId)
}

/**
 * Expands a published entry's lineage with other directory entries that share
 * one of its stages (usually through a period ref). This lets an article show
 * every connected branch even though each current entry stores its own slice.
 */
export function expandConnectedHistoricalLineage(entry, directories) {
  if (!hasHistoricalLineage(entry)) return entry
  const dirs = directories || defaultDirectories()
  const index = getHistoricalStageIndex(dirs)
  const identityIds = new Set([
    entry.id,
    entry.directoryId,
    entry.directoryEntryId,
    entry.editTargetId
  ].filter((value) => value != null && value !== '').map(String))
  const stagesById = new Map()
  const linksByKey = new Map()
  const includedEntries = new WeakSet([entry])
  const includedIdentityIds = new Set(identityIds)
  // Maps each included entry's identity ids (entry.id, directoryId, ...) to its
  // current stage id, so stages that are period refs to an included entry can
  // fold into that entry's current node instead of rendering a duplicate card.
  const currentStageIdByEntryId = new Map()
  // Maps a folded stage id to the current stage id its links should target.
  const foldedStageIds = new Map()
  const rootCurrentId = resolveCurrentStageId(entry)
  for (const id of identityIds) currentStageIdByEntryId.set(id, rootCurrentId)

  const stageId = (stage, index) => String(stage?.id || stage?.period?.id || stage?.period?.ref || `historical-${index}`)
  const addStages = (source) => {
    const lineage = source?.historicalLineage
    if (!hasHistoricalLineage(source)) return []
    const ids = []
    for (const [index, stage] of lineage.stages.entries()) {
      const id = stageId(stage, index)
      ids.push(id)
      const ref = isPeriodRef(stage?.period) ? String(stage.period.ref) : ''
      const refCurrentId = ref ? currentStageIdByEntryId.get(ref) : undefined
      if (refCurrentId) {
        // This stage is just a reference to an entry already present in the
        // graph (usually the viewed entry itself). Rendering it would
        // duplicate that entry's current node, so fold its links into the
        // referenced entry's current stage instead.
        foldedStageIds.set(id, refCurrentId)
        continue
      }
      const previous = stagesById.get(id)
      const previousIsRef = isPeriodRef(previous?.period)
      const nextIsRef = isPeriodRef(stage?.period)
      if (!previous || (previousIsRef && !nextIsRef)) stagesById.set(id, { ...stage, id })
    }
    const sourceCurrentId = resolveCurrentStageId(source)
    const normalizedLinks = normalizeLineageLinks(lineage, source, ids, sourceCurrentId)
    for (const link of normalizedLinks) {
      const from = foldedStageIds.get(link.from) ?? link.from
      const to = foldedStageIds.get(link.to) ?? link.to
      const key = `${from}\u0000${to}`
      // The entry being edited is processed first and is authoritative for
      // existing edges. Connected entries may supply missing edges, but must
      // not override that edge with a conflicting relation type.
      linksByKey.set(key, preferExplicitLineageLink(linksByKey.get(key), { ...link, from, to }))
    }
    return ids
  }

  const rootIds = addStages(entry)
  const pendingStageIds = [...new Set([
    ...rootIds,
    ...lineageStageKeys(entry.historicalLineage),
    resolveCurrentStageId(entry)
  ])]
  const queuedStageIds = new Set(pendingStageIds)
  let expanded = false
  while (pendingStageIds.length) {
    const sharedStageId = pendingStageIds.pop()
    for (const candidate of index.entriesByStageId.get(sharedStageId) || []) {
      if (includedEntries.has(candidate)) continue
      const candidateIds = [candidate.id, candidate.directoryId, candidate.directoryEntryId, candidate.editTargetId]
        .filter((value) => value != null && value !== '').map(String)
      if (candidateIds.some((id) => includedIdentityIds.has(id))) continue

      includedEntries.add(candidate)
      candidateIds.forEach((id) => includedIdentityIds.add(id))
      expanded = true
      const candidateCurrentId = resolveCurrentStageId(candidate)
      candidateIds.forEach((id) => currentStageIdByEntryId.set(id, candidateCurrentId))
      addStages(candidate)
      for (const key of index.stageKeysByEntry.get(candidate) || []) {
        if (!queuedStageIds.has(key)) {
          queuedStageIds.add(key)
          pendingStageIds.push(key)
        }
      }

      if (!stagesById.has(candidateCurrentId)) {
        const period = { id: candidateCurrentId }
        for (const field of [...PERIOD_MUTABLE_FIELDS, 'dissolutionDate']) {
          if (candidate[field] !== undefined && candidate[field] !== null) period[field] = candidate[field]
        }
        stagesById.set(candidateCurrentId, { id: candidateCurrentId, period, current: true })
      } else {
        stagesById.set(candidateCurrentId, { ...stagesById.get(candidateCurrentId), current: true })
      }
      if (!queuedStageIds.has(candidateCurrentId)) {
        queuedStageIds.add(candidateCurrentId)
        pendingStageIds.push(candidateCurrentId)
      }
    }
  }

  // Entries included later can retroactively turn earlier stages into plain
  // references to that entry's current stage: the root entry is processed
  // before connected entries are discovered, so a stage whose period.ref is
  // another entry's id only becomes foldable once that entry joins the graph.
  // Fold those stages now and retarget their links the same way addStages
  // does, otherwise they render as duplicate cards with dangling edges.
  let foldedAny = false
  for (const [id, stage] of [...stagesById.entries()]) {
    const ref = isPeriodRef(stage?.period) ? String(stage.period.ref) : ''
    const refCurrentId = ref ? currentStageIdByEntryId.get(ref) : undefined
    if (!refCurrentId || refCurrentId === id) continue
    stagesById.delete(id)
    foldedStageIds.set(id, refCurrentId)
    foldedAny = true
  }
  if (foldedAny) {
    for (const [key, link] of [...linksByKey.entries()]) {
      const from = foldedStageIds.get(link.from) ?? link.from
      const to = foldedStageIds.get(link.to) ?? link.to
      if (from === link.from && to === link.to) continue
      linksByKey.delete(key)
      const nextKey = `${from} ${to}`
      linksByKey.set(nextKey, preferExplicitLineageLink(linksByKey.get(nextKey), { ...link, from, to }))
    }
  }

  if (!expanded) return entry
  return {
    ...entry,
    historicalLineage: {
      ...entry.historicalLineage,
      stages: [...stagesById.values()],
      links: [...linksByKey.values()]
    }
  }
}

export function normalizeLineageLinks(lineage, entry, stageIds, currentId) {
  const knownStageIds =
    stageIds instanceof Set
      ? new Set([...stageIds].map(String))
      : new Set(Array.from(stageIds || [], String))
  for (const stage of lineage?.stages || []) {
    for (const occurrence of stage?.occurrences || []) {
      if (occurrence?.id != null && String(occurrence.id).trim()) knownStageIds.add(String(occurrence.id))
    }
  }
  const knownCurrentIds = new Set(
    [
      '$current',
      lineage?.currentStageId,
      entry?.id,
      entry?.directoryEntryId,
      entry?.directoryId,
      entry?.editTargetId,
      currentId
    ]
      .filter((value) => value != null && value !== '')
      .map(String)
  )
  const resolvedCurrentId = String(currentId)
  const linksByKey = new Map()
  for (const link of Array.isArray(lineage?.links) ? lineage.links : []) {
    const rawFrom = link?.from == null ? '' : String(link.from)
    const rawTo = link?.to == null ? '' : String(link.to)
    const from = !knownStageIds.has(rawFrom) && knownCurrentIds.has(rawFrom) ? resolvedCurrentId : rawFrom
    // Any target that is not one of the historical stages (e.g. '$current' or
    // an entry ID that changed between submission, moderation, and approval)
    // points to the current stage.
    const to =
      rawTo !== '' && !knownStageIds.has(rawTo)
        ? resolvedCurrentId
        : rawTo
    const declaredTypes = [link?.relation, link?.linkType, link?.type]
      .map((type) => HISTORICAL_LINEAGE_RELATIONS_BY_TYPE[type]?.type)
      .filter(Boolean)
    const relation = declaredTypes.find((type) => type !== DEFAULT_HISTORICAL_LINEAGE_RELATION.type) ||
      declaredTypes[0] || DEFAULT_HISTORICAL_LINEAGE_RELATION.type
    const normalized = {
      ...link,
      from,
      to,
      relation
    }
    const key = `${from}\u0000${to}`
    linksByKey.set(key, preferExplicitLineageLink(linksByKey.get(key), normalized))
  }
  return [...linksByKey.values()]
}

export function preferExplicitLineageLink(existing, candidate) {
  if (!existing) return candidate
  const effectiveType = (link) => {
    const types = [link?.relation, link?.linkType, link?.type].filter(Boolean)
    return types.find((type) => type !== 'continuity') || types[0] || 'continuity'
  }
  const existingType = effectiveType(existing)
  const candidateType = effectiveType(candidate)
  if (existingType === 'continuity' && candidateType !== 'continuity') return candidate
  return existing
}

export function buildStages(entry, directories) {
  const dirs = directories || defaultDirectories()
  if (hasHistoricalLineage(entry)) {
    const lineage = entry.historicalLineage
    const currentId = resolveCurrentStageId(entry)
    const stageIdOf = (stage, index) => String(stage?.id || stage?.period?.id || `historical-${index}`)
    const periods = new Map(lineage.stages.map((stage, index) => [stageIdOf(stage, index), stage.period || {}]))
    const occurrenceCards = lineage.stages.flatMap((stage, index) =>
      (stage.occurrences || []).map((occurrence, occurrenceIndex) => ({
        stage,
        occurrence,
        ownerId: stageIdOf(stage, index),
        id: String(occurrence.id || `occurrence-${index}-${occurrenceIndex}`)
      }))
    )
    const allIds = [...periods.keys(), ...occurrenceCards.map((item) => item.id), currentId]
    const links = normalizeLineageLinks(lineage, entry, new Set(allIds), currentId)
    const currentOccurrence = occurrenceCards.find((item) => item.id === currentId)
    let ids = allIds
    if (currentOccurrence) {
      // An occurrence belongs to one historical identity. Its preview should
      // follow that identity into the current instance, without pulling in
      // other branches that merely merge into an intermediate stage.
      const queue = [{ id: currentOccurrence.ownerId, path: [currentOccurrence.ownerId] }]
      const visited = new Set()
      while (queue.length) {
        const current = queue.shift()
        if (visited.has(current.id)) continue
        visited.add(current.id)
        if (current.id === currentId) {
          ids = current.path
          break
        }
        for (const link of links) {
          if (link.from === current.id && allIds.includes(link.to) && !visited.has(link.to)) {
            queue.push({ id: link.to, path: [...current.path, link.to] })
          }
        }
      }
    }
    const rankCache = new Map([[currentId, 0]])
    const rank = (id, path = new Set()) => {
      if (rankCache.has(id)) return rankCache.get(id)
      if (path.has(id)) return 1
      const nextPath = new Set(path).add(id)
      const successors = links.filter((link) => link.from === id && ids.includes(link.to))
      const value = successors.length
        ? Math.max(...successors.map((link) => 1 + rank(link.to, nextPath)))
        : 1
      rankCache.set(id, value)
      return value
    }
    ids.forEach((id) => rank(id))
    const maxRank = Math.max(0, ...rankCache.values())
    const stages = []
    for (let level = maxRank; level > 0; level--) {
      const cards = lineage.stages
        .map((stage, index) => ({ stage, id: stageIdOf(stage, index) }))
        .filter(({ id }) => rankCache.get(id) === level)
        .map(({ stage, id }) => {
          const period = { ...(stage.period || {}), id: stage.period?.id || id }
          const resolved = resolvePeriod(entry, period, dirs) || { ...entry, name: period.name || entry.name }
          const owner = isPeriodRef(period) ? findPeriodById(period.ref, entry, dirs)?.owner : null
          return {
            key: `lineage-${id}`,
            lineageId: id,
            period,
            resolved,
            name: isPeriodRef(period) ? periodDisplayName({ name: resolved.name }) : periodDisplayName(period),
            image: periodImage(period) || resolved.flag || resolved.logo || entry.flag || entry.logo || '',
            from: timestampSeconds(periodStart(period) ?? periodStart(resolved)),
            to: timestampSeconds(periodEnd(period) ?? periodEnd(resolved)),
            isRef: isPeriodRef(period),
            ownerName: owner?.name?.main || ''
          }
        })
      const repeatedCards = occurrenceCards
        .filter(({ id }) => rankCache.get(id) === level)
        .map(({ stage, occurrence, ownerId, id }) => {
          const period = { ...(stage.period || {}), id: ownerId }
          const resolved = resolvePeriod(entry, period, dirs) || { ...entry, name: period.name || entry.name }
          return {
            key: `occurrence-${id}`,
            lineageId: id,
            occurrence: true,
            occurrenceStageId: ownerId,
            period: { ...period, id },
            resolved,
            name: periodDisplayName(period),
            image: periodImage(period) || resolved.flag || resolved.logo || entry.flag || entry.logo || '',
            from: timestampSeconds(occurrence.foundationDate ?? occurrence.from),
            to: timestampSeconds(occurrence.dissolutionDate ?? occurrence.to),
            isRef: false,
            ownerName: ''
          }
        })
      cards.push(...repeatedCards)
      if (cards.length) stages.push({ key: `lineage-level-${level}`, stageIndex: level, parallel: false, isCurrent: false, cards })
    }
    stages.push({
      key: 'current', stageIndex: null, parallel: false, isCurrent: true,
      cards: [{
        key: 'current', lineageId: currentId, period: null, resolved: entry,
        name: periodDisplayName({ name: entry.name }), image: entry.flag || entry.logo || '',
        from: timestampSeconds(entry.foundationDate), to: timestampSeconds(entry.dissolutionDate),
        isRef: false, ownerName: ''
      }]
    })
    return stages
  }
  const stages = periodsOf(entry).map((item, stageIndex) => {
    const group = isParallelGroup(item) ? item : [item]
    return {
      key: `stage-${stageIndex}`,
      stageIndex,
      parallel: group.length > 1,
      isCurrent: false,
      cards: group.map((period, cardIndex) => {
        const resolved = resolvePeriod(entry, period, dirs)
        const owner = isPeriodRef(period) ? findPeriodById(period.ref, entry, dirs)?.owner : null
        const resolvedName = resolved?.name?.main
        return {
          key: `${stageIndex}-${period.id || period.ref || 'period'}-${cardIndex}`,
          period,
          resolved: resolved || { ...entry, name: { ...(entry.name || {}), main: periodDisplayName(period) } },
          name:
            isPeriodRef(period) && resolvedName
              ? resolvedName
              : periodDisplayName(period),
          image: periodImage(period) || entry.flag || entry.logo || '',
          from: timestampSeconds(periodStart(period)),
          to: timestampSeconds(periodEnd(period)),
          isRef: isPeriodRef(period),
          ownerName: owner?.name?.main || ''
        }
      })
    }
  })
  stages.push({
    parallel: false,
    stageIndex: null,
    isCurrent: true,
    cards: [
      {
        key: 'current',
        period: null,
        resolved: entry,
        name: periodDisplayName({ name: entry.name }),
        image: entry.flag || entry.logo || '',
        from: timestampSeconds(entry.foundationDate),
        to: timestampSeconds(entry.dissolutionDate),
        isRef: false,
        ownerName: ''
      }
    ]
  })
  return stages
}

const SNAPSHOT_FIELDS = [
  'name',
  'flag',
  'logo',
  'motto',
  'type',
  'languages',
  'capital',
  'currency',
  'location',
  'memberships',
  'constituentOf',
  'contactInfo',
  'websites',
  'uncertain',
  'foundationDate'
]

export function snapshotHistoricalStage(entry, closingSeconds) {
  if (!entry) return null
  const snapshot = { id: createFirestoreStyleId() }
  for (const field of SNAPSHOT_FIELDS) {
    const value = entry[field]
    if (value === undefined || value === null) continue
    snapshot[field] = typeof value === 'object' ? JSON.parse(JSON.stringify(value)) : value
  }
  if (closingSeconds != null) snapshot.dissolutionDate = secondsToTimestamp(closingSeconds)
  return snapshot
}

export function collectReusablePeriods(directories) {
  const dirs = directories || defaultDirectories()
  const seen = new Set()
  const options = []
  for (const entry of allDirectoryEntries(dirs)) {
    const currentId = resolveCurrentStageId(entry)
    const currentIsOccurrence = (entry?.historicalLineage?.stages || []).some((stage) =>
      (stage?.occurrences || []).some((occurrence) => String(occurrence?.id || '') === String(currentId))
    )
    if (currentId && entry.id && !currentIsOccurrence && !seen.has(currentId)) {
      seen.add(currentId)
      const currentPeriod = { ...entry, id: currentId }
      options.push({
        id: currentId,
        ownerId: entry.id || '',
        ownerName: entry.name?.main || '',
        stageName: normalizePeriodName(entry.name)?.main || '',
        displayName: periodDisplayName(currentPeriod),
        image: periodImage(currentPeriod) || entry.flag || entry.logo || '',
        label: periodDisplayName(currentPeriod),
        from: timestampSeconds(periodStart(currentPeriod)),
        to: timestampSeconds(periodEnd(currentPeriod)),
        sourceEntryId: entry.id,
        period: currentPeriod
      })
    }
    for (const { period } of periodItems(periodsOf(entry))) {
      if (isPeriodRef(period) || !period.id || seen.has(period.id)) continue
      seen.add(period.id)
      options.push({
        id: period.id,
        ownerId: entry.id || '',
        ownerName: entry.name?.main || '',
        stageName: normalizePeriodName(period?.name)?.main || (typeof period?.name === 'string' ? period.name.trim() : ''),
        displayName: periodDisplayName(period),
        image: periodImage(period),
        label: periodDisplayName(period),
        from: timestampSeconds(periodStart(period)),
        to: timestampSeconds(periodEnd(period)),
        period
      })
    }
    for (const stage of entry.historicalLineage?.stages || []) {
      const period = stage?.period
      const id = stage?.id || period?.id
      if (!period || isPeriodRef(period) || !id || seen.has(id)) continue
      seen.add(id)
      options.push({
        id,
        ownerId: entry.id || '',
        ownerName: entry.name?.main || '',
        stageName: normalizePeriodName(period?.name)?.main || (typeof period?.name === 'string' ? period.name.trim() : ''),
        displayName: periodDisplayName(period),
        image: periodImage(period),
        label: periodDisplayName(period),
        from: timestampSeconds(periodStart(period)),
        to: timestampSeconds(periodEnd(period)),
        period
      })
    }
  }
  return options.sort((a, b) => a.label.localeCompare(b.label))
}

