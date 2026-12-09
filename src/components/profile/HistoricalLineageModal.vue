<script setup>
import AppModal from '../shared/AppModal.vue'
import HistoricalTimeline from './HistoricalTimeline.vue'
import LineageRotateHint from './LineageRotateHint.vue'
import store from '../../store'

defineProps({
  open: { type: Boolean, default: false },
  entry: { type: Object, required: true },
  entryType: { type: String, default: 'micronation' },
  selectedKey: { type: String, default: 'current' },
  showBackToPresent: { type: Boolean, default: false },
  micronationsDirectory: { type: Array, default: () => store.getters.micronations },
  organizationsDirectory: { type: Array, default: () => store.getters.organizations }
})

const emit = defineEmits(['update:open', 'select', 'reset-to-current'])
</script>

<template>
  <AppModal
    size="lineage"
    :open="open"
    :title="$t('directory.lineage')"
    :aria-label="$t('directory.lineage')"
    @close="emit('update:open', false)"
  >
    <template #actions>
      <button v-if="showBackToPresent" type="button" class="lineage-reset" @click="emit('reset-to-current')">
        {{ $t('directory.backToPresent') }}
      </button>
    </template>
    <LineageRotateHint />
    <HistoricalTimeline
      class="historical-lineage-modal-canvas"
      :expanded="true"
      :entry="entry"
      :entry-type="entryType"
      :micronations-directory="micronationsDirectory"
      :organizations-directory="organizationsDirectory"
      :selected-key="selectedKey"
      @select="emit('select', $event)"
    />
  </AppModal>
</template>

<style scoped>
.lineage-reset { flex: 0 0 auto; padding: 6px 12px; border: 1px solid var(--color-border); border-radius: var(--radius-full); background: var(--color-surface); color: var(--color-accent); font: inherit; font-size: 12px; font-weight: 650; cursor: pointer; white-space: nowrap; }
.lineage-reset:hover { border-color: var(--color-accent); background: var(--navbar-tab-background-color-hover); }
</style>
