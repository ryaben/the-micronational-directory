<script setup>
import { computed } from 'vue'
import HistoricalLineageCanvas from '../forms/HistoricalLineageCanvas.vue'
import {
  buildStages,
  hasHistoricalLineage,
  normalizeLineageLinks,
  resolveCurrentStageId
} from '../../utils/historicalPeriods.js'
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

const currentStageId = computed(() => resolveCurrentStageId(props.entry))
const directories = computed(() => ({
  micronations: props.micronationsDirectory,
  organizations: props.organizationsDirectory
}))
const stages = computed(() => buildStages(props.entry, directories.value))

function cardNodeId(card, stage, cardIndex) {
  if (stage.isCurrent) return currentStageId.value
  return String(card.lineageId || card.period?.id || card.period?.ref || `legacy-${stage.stageIndex}-${cardIndex}`)
}

const graph = computed(() => {
  if (hasHistoricalLineage(props.entry)) {
    const lineage = props.entry.historicalLineage
    const cardsById = new Map(stages.value.flatMap((stage) => stage.cards)
      .filter((card) => card.lineageId)
      .map((card) => [String(card.lineageId), card]))
    const nodes = (lineage.stages || []).map((stage, index) => {
      const id = String(stage.id || stage.period?.id || `historical-${index}`)
      const period = stage.period || {}
      const card = cardsById.get(id)
      return {
        ...period,
        id,
        lineageId: id,
        ref: period.ref,
        nameMain: period.name?.main || card?.resolved?.name?.main || card?.name || '',
        nameTitle: period.name?.title || card?.resolved?.name?.title || '',
        from: period.foundationDate ?? period.from ?? (card?.from == null ? null : { _seconds: card.from }),
        to: period.dissolutionDate ?? period.defunctionDate ?? period.to ?? (card?.to == null ? null : { _seconds: card.to }),
        flagMode: period.flag || period.logo ? 'url' : 'inherit',
        flagUrl: period.flag || period.logo || card?.image || '',
        current: Boolean(stage.current),
        system: true
      }
    })
    const links = normalizeLineageLinks(
      lineage,
      props.entry,
      nodes.map((node) => node.lineageId),
      currentStageId.value
    )
    return { nodes, links, currentStageId: currentStageId.value }
  }

  // Legacy periods are ordered from oldest to newest. Convert adjacent groups
  // into links so the same canvas layout can render both stored formats.
  const historicalGroups = stages.value.filter((stage) => !stage.isCurrent)
  const nodes = []
  const groups = historicalGroups.map((stage, groupIndex) => stage.cards.map((card, cardIndex) => {
    const id = String(card.lineageId || card.period?.id || card.period?.ref || `legacy-${groupIndex}-${cardIndex}`)
    const period = card.period || {}
    nodes.push({
      ...period,
      id,
      lineageId: id,
      ref: period.ref,
      nameMain: period.name?.main || card.resolved?.name?.main || card.name || '',
      nameTitle: period.name?.title || card.resolved?.name?.title || '',
      from: period.foundationDate ?? period.from ?? (card.from == null ? null : { _seconds: card.from }),
      to: period.dissolutionDate ?? period.defunctionDate ?? period.to ?? (card.to == null ? null : { _seconds: card.to }),
      flagMode: period.flag || period.logo ? 'url' : 'inherit',
      flagUrl: period.flag || period.logo || card.image || '',
      current: false,
      system: true
    })
    return id
  }))
  const currentGroup = [currentStageId.value]
  const allGroups = [...groups, currentGroup]
  const links = []
  for (let index = 0; index < allGroups.length - 1; index++) {
    for (const from of allGroups[index]) {
      for (const to of allGroups[index + 1]) links.push({ from, to, relation: 'continuity' })
    }
  }
  return { nodes, links, currentStageId: currentStageId.value }
})

const selectedStageId = computed(() => {
  if (!props.selectedKey || props.selectedKey === 'current') return currentStageId.value
  for (const stage of stages.value) {
    const cardIndex = stage.cards.findIndex((item) => item.key === props.selectedKey)
    if (cardIndex >= 0) return cardNodeId(stage.cards[cardIndex], stage, cardIndex)
  }
  return currentStageId.value
})

function selectStage(node) {
  const stage = stages.value.find((item) => item.cards.some((card, index) => cardNodeId(card, item, index) === String(node.lineageId)))
  const card = stage?.cards.find((item, index) => cardNodeId(item, stage, index) === String(node.lineageId))
  if (!card || !stage) return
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
    :current-name="entry.name?.main || ''"
    :current-title="entry.name?.title || ''"
    :current-date="entry.foundationDate || null"
    :current-image="entry.flag || entry.logo || ''"
    :entry-type="entryType"
    :read-only="true"
    :expanded-read-only="expanded"
    :micronations-directory="micronationsDirectory"
    :organizations-directory="organizationsDirectory"
    @select-stage="selectStage"
  />
</template>
