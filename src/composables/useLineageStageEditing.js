import { nextTick } from 'vue'
import { translate } from '../i18n.js'
import { createFirestoreStyleId } from '../utils/firestoreStyleId.js'
import {
  hasHistoricalLineagePath,
  layoutStartSeconds
} from '../utils/historicalLineageLayout.js'

function isForeignStageNode(node) {
  return Boolean(node?.containerParent)
}

export function blankStage() {
  return {
    nameMain: 'Nueva etapa',
    nameTitle: '',
    nameAlt: '',
    altNames: [],
    from: null,
    to: null,
    flagMode: 'url',
    flagUrl: '',
    uncertain: [],
    inheritAdditional: false,
    advanced: true,
    motto: '',
    capital: '',
    currency: '',
    location: { latitude: 0, longitude: 0 },
    languages: [],
    memberships: [],
    contactInfo: [],
    websites: [],
    typePhysical: false,
    typeDigital: false,
    typeFictional: false
  }
}

export function branchFileSlug(name) {
  return (
    String(name || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'stage'
  )
}

// Stage editing actions for the lineage canvas: creating stages/occurrences,
// reusable stage imports, link drafting (including split lane picking), node
// selection, removal with link rewiring, and graph validation.
export function useLineageStageEditing({
  graph,
  selectedId,
  pendingLink,
  selectedHistoricalNode,
  props,
  emit,
  reusableStageOptions,
  laneOptions,
  nodeById,
  commit,
  centerView
}) {
  function startStageDraft(draft) {
    const id = draft.lineageId || createFirestoreStyleId()
    graph.value.nodes.push({ ...draft, id, lineageId: id })
    selectedId.value = id
    pendingLink.value = null
    commit()
    if (layoutStartSeconds(draft) != null) nextTick(centerView)
  }

  function addStage() {
    startStageDraft({ ...blankStage(), nameMain: translate('entryForm.periods.newStage') })
  }

  function addOccurrence(node) {
    if (!node || node.contextOnly) return
    const id = createFirestoreStyleId()
    const occurrence = {
      _key: id,
      lineageId: id,
      occurrence: true,
      occurrenceStageId: String(node.occurrence ? node.occurrenceStageId ?? node.lineageId : node.lineageId),
      nameMain: node.nameMain,
      nameTitle: node.nameTitle,
      flagUrl: node.flagUrl,
      from: null,
      to: null,
      memberships: [],
      constituentOf: [],
      uncertain: [],
      current: false
    }
    graph.value.nodes.push(occurrence)
    selectedId.value = id
    commit()
    nextTick(centerView)
  }

  function addReusableStage(id) {
    const option = reusableStageOptions.value.find((item) => item.value === id)
    if (!option) return
    if (option.sourceEntryId && option.period) {
      const period = option.period
      startStageDraft({
        ...blankStage(),
        lineageId: option.value,
        reusableId: option.value,
        nameMain: period.name?.main || option.displayName || option.label,
        nameTitle: period.name?.title || '',
        nameAlt: period.name?.mainAlt || '',
        altNames: Array.isArray(period.name?.alt) ? period.name.alt.map((name) => ({ ...name })) : [],
        from: period.foundationDate?._seconds || period.foundationDate?.seconds
          ? new Date((period.foundationDate._seconds || period.foundationDate.seconds) * 1000)
          : null,
        to: period.dissolutionDate?._seconds || period.dissolutionDate?.seconds
          ? new Date((period.dissolutionDate._seconds || period.dissolutionDate.seconds) * 1000)
          : null,
        flagMode: period.flag || period.logo ? 'url' : 'inherit',
        flagUrl: period.flag || period.logo || '',
        inheritAdditional: false,
        advanced: true,
        motto: period.motto || '',
        capital: period.capital || '',
        currency: period.currency || '',
        location: period.location || { latitude: 0, longitude: 0 },
        languages: [...(period.languages || [])],
        memberships: [...(period.memberships || [])],
        contactInfo: [...(period.contactInfo || [])],
        websites: [...(period.websites || [])],
        uncertain: [...(period.uncertain || [])],
        type: [...(period.type || [])],
        sourceEntryId: option.sourceEntryId
      })
      return
    }
    startStageDraft({
      ...blankStage(),
      ref: option.value,
      nameMain: option.displayName || option.label,
      flagUrl: option.image || '',
      from: option.from != null ? new Date(option.from * 1000) : null,
      to: option.to != null ? new Date(option.to * 1000) : null
    })
  }

  function updateReusableStages(values) {
    const nextIds = new Set(values || [])
    const currentNodes = graph.value.nodes.filter((node) => node.ref || node.reusableId)
    const previousIds = new Set(currentNodes.map((node) => node.reusableId || node.ref))
    for (const node of currentNodes) {
      if (!nextIds.has(node.reusableId || node.ref)) removeSelected(node)
    }
    for (const id of nextIds) {
      if (!previousIds.has(id)) addReusableStage(id)
    }
  }

  function chooseLinkSource(node, relation) {
    pendingLink.value = {
      source: node.lineageId,
      relation,
      sourceOccurrence: Boolean(node.occurrence),
      step: relation === 'split' ? 'lane' : 'next'
    }
    selectedId.value = node.lineageId
  }

  function chooseSplitLane(lane) {
    if (!pendingLink.value || pendingLink.value.relation !== 'split') return
    pendingLink.value = {
      ...pendingLink.value,
      laneAnchor: lane == null ? null : laneOptions.value.find((option) => option.lane === lane)?.anchorId ?? null,
      step: 'next'
    }
  }

  function startSelectedLink(relation) {
    const node = selectedHistoricalNode.value
    if (!node || node.contextOnly || isForeignStageNode(node) || node.system) return
    chooseLinkSource(node, relation || 'continuity')
  }

  function clearOutgoingLinks(node) {
    const before = graph.value.links.length
    graph.value.links = graph.value.links.filter((link) => link.from !== node.lineageId)
    if (graph.value.links.length === before) return
    if (pendingLink.value?.source === node.lineageId) pendingLink.value = null
    commit()
  }

  function selectNode(node) {
    if (props.readOnly) {
      selectedId.value = node.lineageId
      emit('select-stage', node)
      return
    }
    if (isForeignStageNode(node)) {
      emit('select-stage', node)
      return
    }
    if (node.contextOnly && !pendingLink.value) return
    if (pendingLink.value?.step === 'lane' && node.lineageId !== pendingLink.value.source) {
      return
    }
    if (pendingLink.value && node.lineageId !== pendingLink.value.source) {
      const { source, relation, laneAnchor } = pendingLink.value
      if (hasHistoricalLineagePath(graph.value.links, node.lineageId, source)) return
      // Link direction is the historical direction. Entry terminals are derived
      // from the resulting graph instead of promoting a target into root fields.
      const linkFrom = source
      const linkTo = node.lineageId
      const existing = graph.value.links.some(
        (link) => link.from === linkFrom && link.to === linkTo
      )
      if (existing) {
        graph.value.links = graph.value.links.filter(
          (link) => link.from !== linkFrom || link.to !== linkTo
        )
      }
      graph.value.links.push({
        from: linkFrom,
        to: linkTo,
        relation,
        ...(relation === 'split' && laneAnchor ? { laneAnchor } : {})
      })
      const sourceIndex = graph.value.nodes.findIndex((item) => item.lineageId === linkFrom)
      const target = nodeById.value.get(linkTo)
      const targetStart = target?.from ?? target?.foundationDate
      if (relation !== 'split' && sourceIndex >= 0 && targetStart != null && targetStart !== '') {
        const sourceNode = graph.value.nodes[sourceIndex]
        if (sourceNode.to == null && sourceNode.dissolutionDate == null) {
          graph.value.nodes[sourceIndex] = { ...sourceNode, to: targetStart }
        }
      }
      pendingLink.value = null
      if (!node.contextOnly) selectedId.value = node.lineageId
      commit()
      if (node.contextOnly) return
      emit('select-stage', node)
      return
    }
    if (node.contextOnly) return
    selectedId.value = node.lineageId
    emit('select-stage', node)
  }

  function removeSelected(node) {
    const id = String(node.lineageId)
    const removingCurrent = id === String(props.currentStageId)
    const removedIds = new Set([String(node.lineageId)])
    if (!node.occurrence) {
      for (const item of graph.value.nodes) {
        if (item.occurrence && String(item.occurrenceStageId) === String(node.lineageId)) {
          removedIds.add(String(item.lineageId))
        }
      }
    }
    const incoming = graph.value.links.filter((link) => removedIds.has(String(link.to)))
    const outgoing = graph.value.links.filter((link) => removedIds.has(String(link.from)))
    const replacementId = removingCurrent ? String(incoming[0]?.from || '') : ''
    graph.value.links = graph.value.links.filter(
      (link) => !removedIds.has(String(link.from)) && !removedIds.has(String(link.to))
    )
    for (const before of incoming) {
      for (const after of outgoing) {
        if (removedIds.has(String(before.from)) || removedIds.has(String(after.to))) continue
        graph.value.links.push({
          from: before.from,
          to: after.to,
          relation: after.relation || before.relation || 'continuity',
          ...(after.laneAnchor != null && after.laneAnchor !== ''
            ? { laneAnchor: after.laneAnchor }
            : {})
        })
      }
    }
    graph.value.links = graph.value.links.filter(
      (link, index, list) =>
        list.findIndex((item) => item.from === link.from && item.to === link.to) === index
    )
    graph.value.nodes = graph.value.nodes.filter((item) => !removedIds.has(String(item.lineageId)))
    if (removingCurrent) {
      selectedId.value = replacementId
      emit('remove-current-stage', replacementId)
    } else if (removedIds.has(String(selectedId.value))) {
      selectedId.value = outgoing.find((link) => !removedIds.has(String(link.to)))?.to || props.currentStageId
    }
    if (removedIds.has(String(pendingLink.value?.source))) pendingLink.value = null
    commit()
  }

  function validateGraph() {
    const stages = graph.value.nodes.filter((node) => !node.occurrence)
    return stages.every((node) => node.ref || layoutStartSeconds(node) != null)
  }

  return {
    addOccurrence,
    addReusableStage,
    addStage,
    blankStage,
    branchFileSlug,
    chooseLinkSource,
    chooseSplitLane,
    clearOutgoingLinks,
    removeSelected,
    selectNode,
    startSelectedLink,
    startStageDraft,
    updateReusableStages,
    validateGraph
  }
}
