<script setup>
import { ref } from 'vue'
import { ENTRY_TYPES } from '../../constants/entries.js'
import ChevronDownIcon from '../icons/ChevronDownIcon.vue'
import HistoricalLineageCanvas from './HistoricalLineageCanvas.vue'
import DirectoryEntry from '../directory/DirectoryEntry.vue'
import OrganizationEntry from '../organizations/OrganizationEntry.vue'

defineProps({
  modelValue: { type: Object, default: () => ({ nodes: [], links: [] }) },
  unified: { type: Boolean, default: false },
  showCollapsibleHistory: { type: Boolean, default: false },
  historyOpen: { type: Boolean, default: false },
  projectMode: { type: Boolean, default: false },
  previewEntryId: { type: String, default: '' },
  projectPreviewEntries: { type: Array, default: () => [] },
  projectPreviewEntryLabel: { type: Function, default: null },
  entryPreviewInfo: { type: Object, default: () => ({}) },
  entryType: { type: String, required: true },
  currentStageId: { type: String, required: true },
  currentName: { type: String, default: '' },
  currentTitle: { type: String, default: '' },
  currentDate: { type: [Date, String, Object, null], default: null },
  currentImage: { type: String, default: '' },
  currentEnhancedImage: { type: String, default: '' },
  showEnhancedImage: { type: Boolean, default: false },
  moderationEditor: { type: Boolean, default: false },
  isPublishedFieldChanged: { type: Function, default: null },
  currentStage: { type: Object, default: null },
  inheritedValues: { type: Object, default: () => ({}) },
  dark: { type: Boolean, default: true },
  micronationsDirectory: { type: Array, default: () => [] },
  organizationsDirectory: { type: Array, default: () => [] },
  visibleOrganizations: { type: Array, default: () => [] },
  supranationalMicronations: { type: Array, default: () => [] },
  projectPreviewMicronationsDirectory: { type: Array, default: () => [] },
  projectPreviewOrganizationsDirectory: { type: Array, default: () => [] },
  reusableStages: { type: Array, default: () => [] },
  entryContext: { type: Object, default: null }
})

const emit = defineEmits([
  'update:modelValue', 'update:history-open', 'update:preview-entry-id',
  'update:current-stage', 'current-image-change', 'update:current-enhanced-image',
  'remove-current-stage', 'select-stage', 'activate-tooltip'
])

const canvas = ref(null)
function validateGraph() {
  return canvas.value?.validateGraph?.() ?? false
}

defineExpose({ validateGraph })
</script>

<template>
  <section v-if="unified" class="history-periods history-periods--unified">
    <HistoricalLineageCanvas
      ref="canvas"
      :model-value="modelValue"
      :current-stage-id="currentStageId"
      :current-name="currentName"
      :current-title="currentTitle"
      :current-date="currentDate"
      :current-image="currentImage"
      :current-enhanced-image="currentEnhancedImage"
      :show-enhanced-image="showEnhancedImage"
      :moderation-editor="moderationEditor"
      :is-published-field-changed="isPublishedFieldChanged"
      :current-stage="currentStage"
      :entry-type="entryType"
      :inherited-values="inheritedValues"
      :dark="dark"
      :micronations-directory="micronationsDirectory"
      :organizations-directory="organizationsDirectory"
      :reusable-stages="reusableStages"
      :entry-context="entryContext"
      @update:model-value="emit('update:modelValue', $event)"
      @update:current-stage="emit('update:current-stage', $event)"
      @remove-current-stage="emit('remove-current-stage', $event)"
      @current-image-change="emit('current-image-change', $event)"
      @update:current-enhanced-image="emit('update:current-enhanced-image', $event)"
      @select-stage="emit('select-stage', $event)"
      @activate-tooltip="(...args) => emit('activate-tooltip', ...args)"
    >
      <template #preview>
        <aside class="new-entry-preview new-entry-preview--inline">
          <h3>{{ $t('entryForm.preview') }}</h3>
          <label v-if="projectMode && projectPreviewEntries.length > 1" class="project-preview-selector">
            <select :value="previewEntryId" @change="emit('update:preview-entry-id', $event.target.value)">
              <option v-for="(entry, index) in projectPreviewEntries" :key="entry.id" :value="entry.id">
                {{ projectPreviewEntryLabel?.(entry, index) || entry.name?.main || entry.name }}
              </option>
            </select>
          </label>
          <DirectoryEntry
            v-if="entryType === ENTRY_TYPES.MICRONATION"
            :key="entryPreviewInfo.id"
            :always-expanded="true" :width="180" :flag-height="108"
            :prefer-entry-image="true"
            view-mode="micronations"
            :micronations-directory="projectPreviewMicronationsDirectory"
            :organizations-directory="projectPreviewOrganizationsDirectory"
            :visible-organizations="visibleOrganizations"
            :supranational-micronations="supranationalMicronations"
            :disable-full-profile-button="true"
            :info="entryPreviewInfo"
          />
          <OrganizationEntry
            v-else
            :key="entryPreviewInfo.id"
            :always-expanded="true" :width="180" :flag-height="108"
            :prefer-entry-image="true"
            view-mode="micronations"
            :micronations-directory="projectPreviewMicronationsDirectory"
            :info="entryPreviewInfo"
          />
        </aside>
      </template>
    </HistoricalLineageCanvas>
  </section>

  <section v-else-if="showCollapsibleHistory" class="history-periods" :class="{ 'is-open': historyOpen }">
    <button
      type="button"
      class="history-periods-toggle"
      :aria-expanded="historyOpen"
      @click="emit('update:history-open', !historyOpen)"
    >
      <span>{{ $t('entryForm.periods.title') }}</span>
      <ChevronDownIcon class="history-periods-chevron" :class="{ 'is-open': historyOpen }" aria-hidden="true" />
    </button>
    <div class="history-periods-body" :class="{ 'is-open': historyOpen }" :aria-hidden="!historyOpen" :inert="!historyOpen">
      <div class="history-periods-inner">
        <HistoricalLineageCanvas
          ref="canvas"
          :model-value="modelValue"
          :current-stage-id="currentStageId"
          :current-name="currentName"
          :current-title="currentTitle"
          :current-date="currentDate"
          :current-image="currentImage"
          :current-enhanced-image="currentEnhancedImage"
          :show-enhanced-image="showEnhancedImage"
          :moderation-editor="moderationEditor"
          :is-published-field-changed="isPublishedFieldChanged"
          :entry-type="entryType"
          :inherited-values="inheritedValues"
          :dark="dark"
          :micronations-directory="micronationsDirectory"
          :organizations-directory="organizationsDirectory"
          :reusable-stages="reusableStages"
          :entry-context="entryContext"
          @update:model-value="emit('update:modelValue', $event)"
          @update:current-enhanced-image="emit('update:current-enhanced-image', $event)"
          @activate-tooltip="(...args) => emit('activate-tooltip', ...args)"
        />
      </div>
    </div>
  </section>
</template>

<style scoped>
.history-periods { grid-column: 1 / -1; margin: 4px 0 8px; border: 1px solid var(--color-border); border-radius: var(--radius-lg); background: var(--color-background-soft); }
.history-periods--unified { width: 100%; min-width: 0; margin: 0; border: 0; border-radius: 0; background: transparent; }
.history-periods-toggle { display: flex; width: 100%; align-items: center; justify-content: space-between; gap: 8px; padding: 12px 16px; border: 0; background: transparent; color: var(--color-heading); font: inherit; font-size: 1em; font-weight: 700; text-align: left; cursor: pointer; }
.history-periods-chevron { width: 20px; height: 20px; color: var(--color-muted); transition: transform 220ms ease; }
.history-periods-chevron.is-open { transform: rotate(180deg); }
.history-periods-body { display: grid; grid-template-rows: 0fr; margin: 0; opacity: 0; transition: grid-template-rows 260ms cubic-bezier(0.2, 0.7, 0.2, 1), opacity 180ms ease; }
.history-periods-body.is-open { grid-template-rows: 1fr; opacity: 1; }
.history-periods-body > * { min-height: 0; }
.history-periods-inner { padding: 0 16px 14px; }
.history-periods--unified :deep(.lineage-workspace) { width: 100%; max-width: none; min-width: 0; }
.new-entry-preview--inline { display: flex; flex-direction: column; align-items: center; position: sticky; top: 18px; align-self: start; box-sizing: border-box; width: 100%; min-width: 0; margin: 0; padding: 14px; border: 1px solid var(--color-border); border-radius: var(--radius-xl); border-left: 1px solid var(--color-border); background: var(--color-background-soft); }
.new-entry-preview--inline h3 { margin: 0 0 14px; }
.project-preview-selector { display: grid; box-sizing: border-box; width: 180px; max-width: 100%; gap: 5px; margin: 0 0 12px; color: var(--color-muted); font-size: 12px; }
.project-preview-selector select { box-sizing: border-box; width: 100%; min-width: 0; min-height: 34px; padding: 5px 8px; border: 1px solid var(--color-border); border-radius: var(--radius-md); color: var(--color-text); background: var(--color-surface-raised); font: inherit; }
@media (max-width: 720px) { .new-entry-preview--inline { position: static; margin-top: 14px; } }
</style>
