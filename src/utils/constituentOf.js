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
 * `{ id, from, to }` where `from`/`to` are unix seconds (or null).
 */
export function normalizeConstituentOf(value) {
  if (value == null || value === '') return null
  if (typeof value === 'string' || typeof value === 'number') {
    const id = String(value).trim()
    return id ? { id, from: null, to: null } : null
  }
  if (typeof value !== 'object' || Array.isArray(value)) return null
  const id = refString(value)
  if (!id) return null
  return {
    id,
    from: timestampSeconds(value.from ?? value.joinedDate ?? value.foundationDate),
    to: timestampSeconds(value.to ?? value.leftDate ?? value.dissolutionDate)
  }
}

/**
 * Normalizes any stored `constituentOf` value into a list of
 * `{ id, from, to }` relations where `from`/`to` are unix seconds (or null).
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
    to: normalized.to == null ? null : new Date(normalized.to * 1000)
  }
}

/** Draft list shape: one `{ id, from, to }` entry per selected state. */
export function constituentOfDraftList(value) {
  return normalizeConstituentOfList(value).map((relation) => ({
    id: relation.id,
    from: relation.from == null ? null : new Date(relation.from * 1000),
    to: relation.to == null ? null : new Date(relation.to * 1000)
  }))
}

/** Serializes a draft or stored value back to the persisted JSON shape. */
export function serializeConstituentOf(value) {
  const draft = value && typeof value === 'object' && !(value instanceof Date)
    ? value
    : constituentOfDraft(value)
  if (!draft?.id) return null
  const from = timestampSeconds(draft.from)
  const to = timestampSeconds(draft.to)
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
  push(entry?.historicalLineage?.currentStageId)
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
  push(entry?.constituentOf, {
    start: timestampSeconds(entry?.foundationDate),
    end: timestampSeconds(entry?.dissolutionDate)
  })
  for (const stage of entry?.historicalLineage?.stages || []) {
    push(stage?.period?.constituentOf, periodRangeSeconds(stage?.period))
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
