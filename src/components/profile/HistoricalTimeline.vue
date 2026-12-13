<script setup>
import { computed } from 'vue'
import HistoricalLineageCanvas from '../forms/HistoricalLineageCanvas.vue'
import {
  buildStages,
  expandConnectedHistoricalLineage,
  resolveCurrentStageId,
  timestampSeconds
} from '../../utils/historicalPeriods.js'
import {
  buildEntryGraph,
  isSameDirectoryEntry,
  withConstituentGraphs,
  withParentGraphs
} from '../../utils/constituentGraphs.js'
import {
  constituentRelationPhases,
  entryConstituentRelations,
  findEntryByReference
} from '../../utils/constituentOf.js'
import store from '../../store'

const props = defineProps({
  entry: { type: Object, required: true },
  entryType: { type: String, default: 'micronation' },
  expanded: { type: Boolean, default: false },
  selectedKey: { type: String, default: '' },
  micronationsDirectory: { type: Array, default: () => store.getters.micronations },
  organizationsDirectory: { type: Array, default: () => store.getters.organizations }
})
const emit = defineEmits(['select'])

const ownCurrentStageId = computed(() => resolveCurrentStageId(props.entry))
const directories = computed(() => ({
  micronations: props.micronationsDirectory,
  organizations: props.organizationsDirectory
}))
const stages = computed(() => buildStages(props.entry, directories.value))

/**
 * When the viewed entry is a constituent state of another entry, the lineage
 * canvas shows the parent's lineage instead: the constituent's stages already
 * appear inside the parent's container exactly as they do on the parent's own
 * profile, so the map looks identical from both sides.
 */
const parentEntry = computed(() => {
  const relations = entryConstituentRelations(props.entry)
  if (!relations.length) return null
  const candidates = []
  for (const relation of relations) {
    const parent = findEntryByReference(relation, directories.value.micronations || [])
    if (!parent || isSameDirectoryEntry(parent, props.entry)) continue
    candidates.push({ parent, relation })
  }
  if (!candidates.length) return null
  // Entries that answered to several distinct sovereigns across their history
  // (e.g. an early-era constituent later absorbed by a federation) keep their
  // own map: borrowing one parent's lineage would hide the other sovereign
  // eras. `withParentGraphs` already injects every parent clipped to its
  // membership phases.
  const distinctParents = []
  for (const { parent } of candidates) {
    if (!distinctParents.some((item) => isSameDirectoryEntry(item, parent))) {
      distinctParents.push(parent)
    }
  }
  if (distinctParents.length > 1) return null
  // Only follow the parent when the membership still covers the entry's
  // present (or its dissolution, for defunct entries). A relation that ended
  // in the past belongs to the entry's own history — the profile should show
  // its own lineage with the parent injected as context instead of borrowing
  // the parent's whole map.
  const referenceSeconds =
    timestampSeconds(props.entry.dissolutionDate) ?? Math.floor(Date.now() / 1000)
  const coversReference = (relation) =>
    constituentRelationPhases(relation).some(
      (phase) =>
        (phase.from == null || phase.from <= referenceSeconds) &&
        (phase.to == null || phase.to >= referenceSeconds)
    )
  const covering = candidates.find(({ relation }) => coversReference(relation))
  return covering ? covering.parent : null
})

const displayEntry = computed(() =>
  parentEntry.value
    ? expandConnectedHistoricalLineage(parentEntry.value, directories.value)
    : props.entry
)
const currentStageId = computed(() => resolveCurrentStageId(displayEntry.value))

function cardNodeId(card, stage, cardIndex) {
  if (stage.isCurrent) return ownCurrentStageId.value
  return String(card.lineageId || card.period?.id || card.period?.ref || `legacy-${stage.stageIndex}-${cardIndex}`)
}

const graph = computed(() => {
  const base = displayEntry.value
  const dirs = directories.value
  const result = withParentGraphs(
    withConstituentGraphs(
      buildEntryGraph(base, dirs),
      base,
      dirs,
      // Redirected constituent views show only themselves inside the parent's
      // container — sibling constituents belong to the parent's own map.
      parentEntry.value ? props.entry : null
    ),
    base,
    dirs
  )
  if (base !== props.entry) {
    for (const node of result.nodes) {
      if (node.constituentEntry && isSameDirectoryEntry(node.constituentEntry, props.entry)) {
        node.isViewedEntry = true
      }
    }
  }
  return result
})

const selectedStageId = computed(() => {
  if (!props.selectedKey || props.selectedKey === 'current') {
    const selfCurrent = graph.value.nodes.find(
      (node) => node.isViewedEntry && node.constituentIsCurrent
    )
    return selfCurrent?.lineageId || currentStageId.value
  }
  if (props.selectedKey.startsWith('constituent-')) {
    const stageId = props.selectedKey.slice('constituent-'.length)
    const match = graph.value.nodes.find(
      (node) => node.isViewedEntry && String(node.constituentStageId) === stageId
    )
    if (match) return match.lineageId
  }
  for (const stage of stages.value) {
    const cardIndex = stage.cards.findIndex((item) => item.key === props.selectedKey)
    if (cardIndex < 0) continue
    const originalId = cardNodeId(stage.cards[cardIndex], stage, cardIndex)
    const match = graph.value.nodes.find(
      (node) =>
        String(node.lineageId) === String(originalId) ||
        (node.isViewedEntry && String(node.constituentStageId) === String(originalId))
    )
    if (match) return match.lineageId
  }
  return currentStageId.value
})

function selectStage(node) {
  if (node?.constituentEntry) {
    emit('select', {
      resolved: node.constituentEntry,
      name: node.constituentEntryName || node.constituentEntry?.name?.main || '',
      key: `constituent-${node.constituentStageId || node.lineageId}`,
      stageIndex: null,
      stageId: node.constituentIsCurrent ? null : node.constituentStageId || null,
      isCurrent: Boolean(node.constituentIsCurrent)
    })
    return
  }
  const stage = stages.value.find((item) => item.cards.some((card, index) => cardNodeId(card, item, index) === String(node.lineageId)))
  const card = stage?.cards.find((item, index) => cardNodeId(item, stage, index) === String(node.lineageId))
  if (!card || !stage) {
    // When this entry is a constituent, the canvas shows the parent entry's
    // lineage: its stage cards carry no `constituentEntry` and belong to the
    // parent profile, so route there with the stage id instead of giving up.
    if (parentEntry.value && !node.constituentEntry) {
      const isCurrent = String(node.lineageId) === String(currentStageId.value)
      emit('select', {
        resolved: parentEntry.value,
        name: parentEntry.value.name?.main || '',
        key: isCurrent ? 'current' : `lineage-${node.lineageId}`,
        stageIndex: null,
        stageId: isCurrent ? null : node.lineageId,
        isCurrent
      })
    }
    return
  }
  emit('select', {
    resolved: card.resolved,
    name: card.name,
    key: card.key,
    stageIndex: stage.stageIndex,
    stageId: card.lineageId || card.period?.id || card.period?.ref || null,
    isCurrent: stage.isCurrent
  })
}
</script>

<template>
  <HistoricalLineageCanvas
    :model-value="graph"
    :current-stage-id="currentStageId"
    :selected-stage-id="selectedStageId"
    :current-name="displayEntry.name?.main || ''"
    :current-title="displayEntry.name?.title || ''"
    :current-date="displayEntry.foundationDate || null"
    :current-stage="{ dissolutionDate: displayEntry.dissolutionDate ?? null }"
    :current-image="displayEntry.flag || displayEntry.logo || ''"
    :entry-context="displayEntry"
    :entry-type="entryType"
    :read-only="true"
    :expanded-read-only="expanded"
    :micronations-directory="micronationsDirectory"
    :organizations-directory="organizationsDirectory"
    @select-stage="selectStage"
  />
</template>
