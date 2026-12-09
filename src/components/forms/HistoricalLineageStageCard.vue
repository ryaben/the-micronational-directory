<script setup>
import HistoricalLineageLinkMenu from './HistoricalLineageLinkMenu.vue'
import { formatDate, translate } from '../../i18n.js'
import { dateSeconds } from '../../utils/historicalLineageLayout.js'
import TrashIcon from '../icons/TrashIcon.vue'

const props = defineProps({
  node: { type: Object, required: true },
  selected: { type: Boolean, default: false },
  locked: { type: Boolean, default: false },
  image: { type: String, default: '' },
  targetMode: { type: Boolean, default: false },
  readOnly: { type: Boolean, default: false },
  parentState: { type: Boolean, default: false },
  containerColor: { type: String, default: '' },
  containerParentName: { type: String, default: '' },
  containerParentColor: { type: String, default: '' },
  canClearLinks: { type: Boolean, default: false },
  canAddOccurrence: { type: Boolean, default: false },
  contextOnly: { type: Boolean, default: false },
  embedded: { type: Boolean, default: false },
  sidebar: { type: Boolean, default: false },
  removable: { type: Boolean, default: true }
})

const emit = defineEmits(['select', 'link', 'clear-links', 'remove', 'add-occurrence'])

function rangeLabel() {
  const from = dateSeconds(props.node.from ?? props.node.foundationDate)
  const to = dateSeconds(props.node.to ?? props.node.dissolutionDate)
  return `${from == null ? '…' : formatDate({ _seconds: from })} – ${to == null ? translate('directory.present') : formatDate({ _seconds: to })}`
}

function chooseLink(type) {
  emit('link', type)
}
</script>

<template>
  <article
    class="lineage-stage-card"
    :class="{ 'is-current': node.current, 'is-selected': selected, 'is-locked': locked, 'is-target': targetMode, 'is-read-only': readOnly, 'is-context-only': contextOnly, 'has-container': Boolean(containerColor), 'is-embedded': embedded }"
    :style="containerColor ? { '--container-color': containerColor } : null"
    :role="readOnly || contextOnly ? 'button' : undefined"
    :tabindex="readOnly || contextOnly ? 0 : undefined"
    @click="emit('select')"
    @keydown.enter.prevent="(readOnly || contextOnly) && emit('select')"
    @keydown.space.prevent="(readOnly || contextOnly) && emit('select')"
  >
    <div v-if="parentState || containerParentName" class="lineage-state-tabs">
      <span
        v-if="parentState"
        class="lineage-state-tab"
        :style="{ '--container-color': containerColor || '#8b5cf6' }"
        :title="$t('entryForm.periods.sovereignLabel')"
      ><span class="lineage-state-tab-label">{{ $t('entryForm.periods.sovereignLabel') }}</span></span>
      <span
        v-if="containerParentName"
        class="lineage-state-tab"
        :style="{ '--container-color': containerParentColor || '#8b5cf6' }"
        :title="$t('entryForm.periods.constituentOf', { name: containerParentName })"
      ><span class="lineage-state-tab-label">{{ $t('entryForm.periods.constituentLabel') }}</span></span>
    </div>
    <div class="lineage-card-content">
      <header class="lineage-card-header">
        <img v-if="image" class="lineage-card-image" :src="image" alt="" />
        <span v-else class="lineage-card-image lineage-card-image--empty" aria-hidden="true"></span>
        <div class="lineage-card-text">
          <strong>{{ node.nameMain || $t('entryForm.periods.stageWithoutName') }}<template v-if="node.nameTitle">, {{ node.nameTitle }}</template></strong>
          <span>{{ rangeLabel() }}</span>
        </div>
        <div class="lineage-card-pills">
          <span v-if="node.current" class="lineage-current-pill">{{ $t('entryForm.periods.current') }}</span>
          <span v-if="node.occurrence" class="lineage-occurrence-pill">{{ $t('entryForm.periods.occurrenceLabel') }}</span>
        </div>
      </header>
    <footer v-if="sidebar || (!readOnly && !contextOnly && !node.system)" class="lineage-card-toolbar">
      <template v-if="sidebar">
        <span v-if="!node.occurrence" class="lineage-unlinked-label">{{ $t('entryForm.periods.unlinked') }}</span>
      </template>
      <template v-else>
        <span v-if="targetMode" class="lineage-target-hint">{{ $t('entryForm.periods.targetStage') }}</span>
        <span v-else-if="!locked && !node.occurrence" class="lineage-unlinked-label">{{ $t('entryForm.periods.unlinked') }}</span>
        <button
          v-if="canAddOccurrence"
          class="lineage-card-action"
          type="button"
          :title="$t('entryForm.periods.addOccurrence')"
          @click.stop="emit('add-occurrence')"
        >{{ $t('entryForm.periods.addOccurrence') }}</button>
      </template>
      <HistoricalLineageLinkMenu
        v-if="!targetMode && !contextOnly && !node.system"
        :can-clear-links="canClearLinks"
        @link="chooseLink"
        @clear-links="emit('clear-links')"
      />
      <button v-if="removable" class="lineage-card-action lineage-card-delete" type="button" :aria-label="$t('entryForm.periods.removeStage')" :title="$t('entryForm.periods.removeStage')" @click.stop="emit('remove')"><TrashIcon class="lineage-trash-icon" /></button>
    </footer>
    </div>
  </article>
</template>

<style scoped src="../../styles/components/HistoricalLineageStageCard.css"></style>
