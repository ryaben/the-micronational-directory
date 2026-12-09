/**
 * Constituent-state ("part of") relations.
 *
 * `memberships` stays reserved for simultaneous belonging to organizations
 * and supranational micronations. A sovereign micronation that is a
 * constituent state of another micronation (federations, empires, unions)
 * declares it on the CHILD entry through `constituentOf`:
 *
 *   constituentOf: "<parent-entry-id>"
 *   // or, when the relation covers only part of the stage's lifetime:
 *   constituentOf: { "id": "<parent-entry-id>", "from": {"_seconds": ...}, "to": {"_seconds": ...} }
 *
 * The field is stage-aware: it can live at the entry root (current stage) or
 * inside a `historicalLineage` stage snapshot / legacy `periods` entry, so a
 * state can be independent in one stage and constituent in another.
 */
import { timestampSeconds } from './historicalPeriods.js'

function refString(value) {
  if (value == null) return ''
  if (typeof value === 'string') return value.trim()
  if (typeof value === 'object') {
    return String(value.id ?? value.ref ?? value.entryId ?? '').trim()
  }
  return ''
}

/**
 * Normalizes any stored `constituentOf` value into
 * `{ id, from, to, phases }` where dates are unix seconds (or null).
 */
export function normalizeConstituentOf(value) {
  if (value == null || value === '') return null
  if (typeof value === 'string' || typeof value === 'number') {
    const id = String(value).trim()
    return id ? { id, from: null, to: null, phases: [{ from: null, to: null }] } : null
  }
  if (typeof value !== 'object' || Array.isArray(value)) return null
  const id = refString(value)
  if (!id) return null
  const from = timestampSeconds(value.from ?? value.joinedDate ?? value.foundationDate)
  const to = timestampSeconds(value.to ?? value.leftDate ?? value.dissolutionDate)
  const phases = Array.isArray(value.phases) && value.phases.length
    ? value.phases.map((phase) => ({ from: timestampSeconds(phase?.from), to: timestampSeconds(phase?.to) }))
    : [{ from, to }]
  return { id, from, to, phases }
}

/**
 * Normalizes any stored `constituentOf` value into a list of
 * `{ id, from, to, phases }` relations where dates are unix seconds (or null).
 * Accepts the legacy single relation (string or object) and arrays of them.
 */
export function normalizeConstituentOfList(value) {
  const items = Array.isArray(value) ? value : [value]
  return items.map(normalizeConstituentOf).filter(Boolean)
}

/** True when the value carries at least one usable relation. */
export function hasConstituentOfValue(value) {
  return normalizeConstituentOfList(value).length > 0
}

/** Draft shape used by the entry form: Dates instead of timestamps. */
export function constituentOfDraft(value) {
  const normalized = normalizeConstituentOf(value)
  if (!normalized) return null
  return {
    id: normalized.id,
    from: normalized.from == null ? null : new Date(normalized.from * 1000),
    to: normalized.to == null ? null : new Date(normalized.to * 1000),
    phases: normalized.phases.map((phase) => ({
      from: phase.from == null ? null : new Date(phase.from * 1000),
      to: phase.to == null ? null : new Date(phase.to * 1000)
    }))
  }
}

/** Draft list shape: one `{ id, phases }` entry per selected state. */
export function constituentOfDraftList(value) {
  return normalizeConstituentOfList(value).map((relation) => ({
    id: relation.id,
    from: relation.from == null ? null : new Date(relation.from * 1000),
    to: relation.to == null ? null : new Date(relation.to * 1000),
    phases: relation.phases.map((phase) => ({
      from: phase.from == null ? null : new Date(phase.from * 1000),
      to: phase.to == null ? null : new Date(phase.to * 1000)
    }))
  }))
}

/** Serializes a draft or stored value back to the persisted JSON shape. */
export function serializeConstituentOf(value) {
  const draft = value && typeof value === 'object' && !(value instanceof Date)
    ? value
    : constituentOfDraft(value)
  if (!draft?.id) return null
  const phases = (Array.isArray(draft.phases) && draft.phases.length
    ? draft.phases
    : [{ from: draft.from, to: draft.to }])
    .map((phase) => ({ from: timestampSeconds(phase.from), to: timestampSeconds(phase.to) }))
  if (phases.length > 1) return {
    id: draft.id,
    phases: phases.map((phase) => ({
      ...(phase.from != null ? { from: { _seconds: phase.from } } : {}),
      ...(phase.to != null ? { to: { _seconds: phase.to } } : {})
    }))
  }
  const [{ from, to }] = phases
  if (from == null && to == null) return draft.id
  const relation = { id: draft.id }
  if (from != null) relation.from = { _seconds: from }
  if (to != null) relation.to = { _seconds: to }
  return relation
}

/**
 * Serializes a draft list (or any stored value) into the persisted JSON
 * shape: an array of relations, or null when empty.
 */
export function serializeConstituentOfList(value) {
  const items = (Array.isArray(value) ? value : [value])
    .map((item) => serializeConstituentOf(item))
    .filter(Boolean)
  return items.length ? items : null
}

/** Every identifier a directory entry answers to (ids and display names). */
export function entryIdentityKeys(entry) {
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
  push(entry?.historicalLineage?.currentId)
  push(entry?.name?.main)
  push(entry?.name?.mainAlt)
  push(entry?.name?.title)
  for (const alt of entry?.name?.alt || []) {
    push(alt?.main)
    push(alt?.title)
  }
  return keys
}

/** Whether a `constituentOf` reference points at the given entry. */
export function constituentOfMatchesEntry(value, entry) {
  const relation = normalizeConstituentOf(value)
  if (!relation || !entry) return false
  return entryIdentityKeys(entry).has(relation.id)
}

export function findEntryByReference(reference, entries) {
  const relation = normalizeConstituentOf(reference)
  if (!relation || !Array.isArray(entries)) return null
  return entries.find((entry) => entryIdentityKeys(entry).has(relation.id)) || null
}

/**
 * The entry-level `constituentOf` only describes the current stage of legacy
 * (non-lineage) entries. Entries with `historicalLineage.currentId` keep the
 * relation on their stage/occurrence snapshots instead — mirroring the rule
 * in `entryConstituentRelations`.
 */
export function entryLevelConstituentOf(entry) {
  return entry?.historicalLineage?.currentId ? undefined : entry?.constituentOf
}

/** Entries that declare `parentEntry` as their constituent state. */
export function findConstituentEntries(parentEntry, micronations) {
  if (!parentEntry || !Array.isArray(micronations)) return []
  const parentKeys = entryIdentityKeys(parentEntry)
  const isSelf = (entry) => {
    for (const key of entryIdentityKeys(entry)) {
      if (parentKeys.has(key)) return true
    }
    return false
  }
  return micronations.filter((entry) => {
    if (!entry || isSelf(entry)) return false
    return entryDeclaresConstituentOf(entry, parentKeys)
  })
}

function periodRangeSeconds(period) {
  return {
    start: timestampSeconds(period?.foundationDate ?? period?.from),
    end: timestampSeconds(period?.dissolutionDate ?? period?.defunctionDate ?? period?.to)
  }
}

/**
 * Every `constituentOf` declaration on an entry, with the time range of the
 * stage/period that declares it. `range` bounds when the declaration itself
 * was active; `from`/`to` bound when the membership applied.
 */
export function entryConstituentRelations(entry) {
  const relations = []
  const push = (value, range) => {
    for (const relation of normalizeConstituentOfList(value)) {
      relations.push({ ...relation, range })
    }
  }
  if (!entry?.historicalLineage?.currentId) {
    push(entry?.constituentOf, {
      start: timestampSeconds(entry?.foundationDate),
      end: timestampSeconds(entry?.dissolutionDate)
    })
  }
  for (const stage of entry?.historicalLineage?.stages || []) {
    push(stage?.period?.constituentOf, periodRangeSeconds(stage?.period))
    for (const occurrence of stage?.occurrences || []) {
      const range = periodRangeSeconds({
        foundationDate: occurrence?.foundationDate ?? occurrence?.from ?? stage?.period?.foundationDate,
        dissolutionDate: occurrence?.dissolutionDate ?? occurrence?.to ?? stage?.period?.dissolutionDate
      })
      push(occurrence?.constituentOf, range)
    }
  }
  for (const item of entry?.periods || []) {
    const periods = Array.isArray(item) ? item : [item]
    for (const period of periods) {
      if (period && typeof period === 'object') {
        push(period.constituentOf, periodRangeSeconds(period))
      }
    }
  }
  return relations
}

/** True when the entry declares a constituent-state relation anywhere. */
export function hasConstituentRelation(entry) {
  return entryConstituentRelations(entry).length > 0
}

function entryDeclaresConstituentOf(entry, parentKeys) {
  return entryConstituentRelations(entry).some((relation) => parentKeys.has(relation.id))
}

/** True when [startA,endA) intersects [startB,endB); null bounds are open. */
export function rangesOverlap(startA, endA, startB, endB) {
  const start = Math.max(startA ?? -Infinity, startB ?? -Infinity)
  const end = Math.min(endA ?? Infinity, endB ?? Infinity)
  return start < end
}

/**
 * Drops constituent relations (or phases) that fall entirely outside the
 * stage's own lifetime. A relation window that never overlaps the stage that
 * declares it is dead data — usually stamped by inheritance bugs — and can
 * never apply. Returns a normalized `{ id, phases }` list.
 */
export function constituentOfScopedToRange(value, range) {
  const relations = normalizeConstituentOfList(value)
  if (!relations.length) return []
  return relations
    .map((relation) => ({
      id: relation.id,
      phases: relation.phases
        .filter((phase) => rangesOverlap(range?.start, range?.end, phase.from, phase.to))
        .map((phase) => ({
          from: phase.from == null ? null : { _seconds: phase.from },
          to: phase.to == null ? null : { _seconds: phase.to }
        }))
    }))
    .filter((relation) => relation.phases.length)
}

export function constituentRelationPhases(relation) {
  return relation?.phases?.length
    ? relation.phases
    : [{ from: relation?.from ?? null, to: relation?.to ?? null }]
}
