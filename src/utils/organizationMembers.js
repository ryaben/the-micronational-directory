import { periodDisplayName, periodEnd, periodStart, timestampSeconds } from './historicalPeriods.js'

const MEMBER_SEPARATOR = '::'

function membershipList(value) {
  return Array.isArray(value) ? value.map((item) => String(item)) : []
}

function membershipKeys(organizationId, aliases = []) {
  const keys = [String(organizationId || '')]
  for (const alias of aliases || []) {
    const value = String(alias || '').trim()
    if (value && !keys.includes(value)) keys.push(value)
  }
  return keys.filter(Boolean)
}

function applyMembership(list, keys, isMember) {
  const items = membershipList(list)
  const has = items.some((item) => keys.includes(item))
  if (isMember === has) return items
  if (!isMember) return items.filter((item) => !keys.includes(item))
  // Membership is stored canonically as the organization id; legacy
  // name-based references are folded into it.
  return [...items.filter((item) => !keys.includes(item)), keys[0]]
}

function hasMembership(list, keys) {
  return Array.isArray(list) && list.some((item) => keys.includes(String(item)))
}

function entryKey(entry) {
  const id = entry?.id ?? entry?.directoryId
  return id == null || id === '' ? '' : String(id)
}

function cloneEntry(entry) {
  return JSON.parse(JSON.stringify(entry))
}

export function memberRef(micronationId, stageId) {
  const id = String(micronationId || '')
  const stage = String(stageId || '')
  return stage ? `${id}${MEMBER_SEPARATOR}${stage}` : id
}

export function parseMemberRef(ref) {
  const value = String(ref || '')
  const index = value.indexOf(MEMBER_SEPARATOR)
  if (index < 0) return { micronationId: value, stageId: '' }
  return {
    micronationId: value.slice(0, index),
    stageId: value.slice(index + MEMBER_SEPARATOR.length)
  }
}

function stageContainerId(stage) {
  return String(stage?.id || stage?.period?.id || '')
}

function occurrenceContainerId(occurrence) {
  return String(occurrence?.id || '')
}

/**
 * Every writable memberships container of a micronation entry: each
 * historical stage period, each occurrence (which may override its owner
 * stage's list), or the top-level field for entries without a lineage.
 * `target` is the object holding the `memberships` array; `ownerPeriod` is
 * the stage period an occurrence inherits from when it has no own list.
 */
export function membershipContainers(entry) {
  const containers = []
  const lineage = entry?.historicalLineage
  const currentId = String(lineage?.currentId || '')
  if (lineage?.version === 2 && Array.isArray(lineage.stages)) {
    for (const stage of lineage.stages) {
      if (!stage) continue
      const stageId = stageContainerId(stage)
      if (stageId && !stage.period?.ref) {
        containers.push({
          stageId,
          kind: 'stage',
          target: stage.period,
          isCurrent: stageId === currentId
        })
      }
      for (const occurrence of stage?.occurrences || []) {
        const occurrenceId = occurrenceContainerId(occurrence)
        if (occurrenceId) {
          containers.push({
            stageId: occurrenceId,
            kind: 'occurrence',
            target: occurrence,
            ownerPeriod: stage.period,
            ownerStageId: stageId,
            isCurrent: occurrenceId === currentId
          })
        }
      }
    }
    if (containers.length) return containers
  }
  containers.push({ stageId: '', kind: 'top', target: entry, isCurrent: true })
  return containers
}

/** The memberships list a container effectively contributes. Occurrences
 * without their own list inherit the owner stage's, so they are covered by
 * the stage container and skipped here. */
function containerMemberships(container) {
  if (container.kind === 'occurrence' && !Array.isArray(container.target?.memberships)) {
    return null
  }
  return container.target?.memberships
}

function collectNameAliases(name, aliases) {
  if (!name || typeof name !== 'object') return
  for (const value of [name.main, name.mainAlt, name.title]) {
    const text = String(value || '').trim()
    if (text) aliases.add(text)
  }
  for (const alt of Array.isArray(name.alt) ? name.alt : []) {
    const text = String(alt?.main || alt || '').trim()
    if (text) aliases.add(text)
  }
}

/**
 * Every name an organization has answered to across its lineage. Micronation
 * memberships may reference any of them, including names from past stages.
 */
export function organizationMembershipAliases(entry) {
  const aliases = new Set()
  collectNameAliases(entry?.name, aliases)
  for (const stage of entry?.historicalLineage?.stages || []) {
    collectNameAliases(stage?.period?.name, aliases)
    for (const occurrence of stage?.occurrences || []) {
      collectNameAliases(occurrence?.name, aliases)
    }
  }
  for (const period of entry?.periods || []) {
    collectNameAliases(period?.name, aliases)
  }
  return [...aliases]
}

function micronationDisplayName(entry) {
  const name = entry?.name
  if (!name) return ''
  return [name.main, name.title].filter(Boolean).join(', ')
}

/**
 * Member refs (`micronationId::stageId`) for every micronation stage that
 * lists the organization in its memberships — current or historical.
 */
export function getOrganizationMembers(organizationId, micronations = [], aliases = []) {
  const keys = membershipKeys(organizationId, aliases)
  if (!keys.length) return []
  const refs = new Set()
  for (const entry of micronations || []) {
    const id = entryKey(entry)
    if (!id || entry?.limited === true) continue
    for (const container of membershipContainers(entry)) {
      if (!hasMembership(containerMemberships(container), keys)) continue
      refs.add(memberRef(id, container.stageId))
    }
  }
  return [...refs]
}

/** Options for the members select: one per micronation memberships
 * container (stage, occurrence, or top-level), labelled with the stage name
 * and date range for display. */
export function micronationMemberOptions(micronations = []) {
  const options = []
  for (const entry of micronations || []) {
    const id = entryKey(entry)
    if (!id || entry?.limited === true) continue
    const micronationName = micronationDisplayName(entry)
    if (!micronationName) continue
    for (const container of membershipContainers(entry)) {
      const period = container.kind === 'occurrence' ? container.ownerPeriod : container.target
      const stageName = container.kind === 'top' ? '' : periodDisplayName(period || {})
      const dates = container.kind === 'occurrence' ? container.target : period
      options.push({
        value: memberRef(id, container.stageId),
        micronationId: id,
        stageId: container.stageId,
        micronationName,
        stageName,
        from: timestampSeconds(periodStart(dates)),
        to: timestampSeconds(periodEnd(dates)),
        isCurrent: container.isCurrent,
        image: entry.flag || ''
      })
    }
  }
  return options.sort((a, b) =>
    a.micronationName.localeCompare(b.micronationName, undefined, { sensitivity: 'base' }) ||
    (a.from ?? Number.MAX_SAFE_INTEGER) - (b.from ?? Number.MAX_SAFE_INTEGER) ||
    String(a.stageName || '').localeCompare(String(b.stageName || ''), undefined, { sensitivity: 'base' })
  )
}

function findContainer(entry, stageId) {
  return membershipContainers(entry).find((container) => container.stageId === String(stageId || '')) || null
}

function applyMembershipToContainer(entry, relatedEntries, stageId, keys, isMember) {
  const container = findContainer(entry, stageId)
  if (!container) return false
  if (container.kind === 'occurrence') {
    // Occurrences without their own memberships inherit the owner stage's
    // list, so the effective list must be used as the base.
    const base = container.target.memberships !== undefined
      ? container.target.memberships
      : container.ownerPeriod?.memberships
    container.target.memberships = applyMembership(base, keys, isMember)
    return true
  }
  container.target.memberships = applyMembership(container.target.memberships, keys, isMember)
  return true
}

/** Stage id of the micronation's current memberships container ('' for
 * top-level), used to normalize legacy plain-id member refs. */
function currentContainerStageId(entry) {
  const current = membershipContainers(entry).find((container) => container.isCurrent)
  return current ? current.stageId : ''
}

/**
 * Returns a copy of the raw micronations array with the organization
 * membership diff applied per micronation stage container:
 * - added refs get the organization id in that stage's memberships;
 * - removed refs have the organization (id and legacy name aliases) stripped
 *   from that stage's memberships only.
 * Plain micronation ids (legacy submissions) target the current stage.
 */
export function syncOrganizationMemberships(micronations, organizationId, memberRefs, aliases = []) {
  const keys = membershipKeys(organizationId, aliases)
  const entries = (micronations || []).map(cloneEntry)
  if (!keys.length) return entries
  const byId = new Map(entries.map((entry) => [entryKey(entry), entry]).filter(([id]) => id))

  const proposedByEntry = new Map()
  for (const ref of Array.isArray(memberRefs) ? memberRefs : []) {
    const { micronationId, stageId } = parseMemberRef(ref)
    const entry = byId.get(micronationId)
    if (!entry || entry?.limited === true) continue
    const resolvedStageId = stageId || currentContainerStageId(entry)
    if (!proposedByEntry.has(micronationId)) proposedByEntry.set(micronationId, new Set())
    proposedByEntry.get(micronationId).add(resolvedStageId)
  }

  for (const entry of entries) {
    const id = entryKey(entry)
    if (!id || entry?.limited === true) continue
    const previous = new Set()
    for (const container of membershipContainers(entry)) {
      if (!hasMembership(containerMemberships(container), keys)) continue
      previous.add(container.stageId)
    }
    const proposed = proposedByEntry.get(id) || new Set()
    for (const stageId of proposed) {
      if (previous.has(stageId)) continue
      applyMembershipToContainer(entry, entries, stageId, keys, true)
    }
    for (const stageId of previous) {
      if (proposed.has(stageId)) continue
      applyMembershipToContainer(entry, entries, stageId, keys, false)
    }
  }
  return entries
}
