<script setup>
import { ENTRY_TYPE_CONFIG, ENTRY_TYPES } from '../../constants/entries.js'
import ModerationImageEditor from '../moderation/ModerationImageEditor.vue'
import ImageLoadingInput from './ImageLoadingInput.vue'
import LimitedSupportedInfoEditor from './LimitedSupportedInfoEditor.vue'

defineProps({
  entryType: { type: String, required: true },
  formPlaceholders: { type: Object, required: true },
  isModerationEditor: { type: Boolean, default: false },
  editImageValue: { type: String, default: '' },
  flagPreview: { type: String, default: '' },
  flagImageLoading: { type: Boolean, default: false },
  texts: { type: Array, default: () => [] },
  isPublishedFieldChanged: { type: Function, required: true }
})

const emit = defineEmits([
  'activate-tooltip',
  'edit-image-change',
  'update:edit-image-value',
  'image-input',
  'image-clear',
  'image-loaded',
  'update:texts',
  'update:field'
])
</script>

<template>
  <div class="limited-entry-fields">
    <label for="limitedEntryName" class="new-entry-form-text mandatory">
      <span class="new-entry-label-content">{{ $t('entryForm.name') }}</span>
      <img
        src="/images/info.png"
        :alt="$t('entryForm.info')"
        class="tooltip-activator"
        @click="emit('activate-tooltip', 0, 'Name', $event)"
      />
    </label>
    <div
      class="uncertainty-field-control"
      :class="{ 'moderation-field-changed': isPublishedFieldChanged('name.main') }"
    >
      <input
        id="limitedEntryName"
        :value="formPlaceholders.newEntryName"
        required
        type="text"
        :placeholder="$t(ENTRY_TYPE_CONFIG[entryType].namePlaceholderTranslationKey)"
        @input="emit('update:field', 'newEntryName', $event.target.value)"
      />
    </div>

    <label
      v-if="entryType === ENTRY_TYPES.MICRONATION"
      for="limitedEntryTitle"
      class="new-entry-form-text mandatory"
    >
      <span class="new-entry-label-content">{{ $t('entryForm.title') }}</span>
      <img
        src="/images/info.png"
        :alt="$t('entryForm.info')"
        class="tooltip-activator"
        @click="emit('activate-tooltip', 1, 'Title', $event)"
      />
    </label>
    <div
      v-if="entryType === ENTRY_TYPES.MICRONATION"
      class="uncertainty-field-control"
      :class="{ 'moderation-field-changed': isPublishedFieldChanged('name.title') }"
    >
      <input
        id="limitedEntryTitle"
        :value="formPlaceholders.newEntryTitle"
        type="text"
        :placeholder="$t('entryForm.titlePlaceholder')"
        @input="emit('update:field', 'newEntryTitle', $event.target.value)"
      />
    </div>

    <label for="limitedEntryImage" class="new-entry-form-text">
      <span class="new-entry-label-content">{{
        $t(ENTRY_TYPE_CONFIG[entryType].optionalImageTranslationKey)
      }}</span>
      <img
        src="/images/info.png"
        :alt="$t('entryForm.info')"
        class="tooltip-activator"
        @click="emit('activate-tooltip', 14, ENTRY_TYPE_CONFIG[entryType].imageTooltipTitle, $event)"
      />
    </label>
    <div
      class="uncertainty-field-control flag-input-control"
      :class="{
        'moderation-field-changed': isPublishedFieldChanged(
          ENTRY_TYPE_CONFIG[entryType].imageField
        )
      }"
    >
      <div class="new-entry-option-container flag-preview-container">
        <img
          v-if="(isModerationEditor && editImageValue) || flagPreview"
          :src="isModerationEditor ? editImageValue : flagPreview"
          class="moderation-edit-image-preview"
          @load="emit('image-loaded')"
          @error="emit('image-loaded')"
          :alt="$t(ENTRY_TYPE_CONFIG[entryType].currentImageTranslationKey)"
        />
        <ModerationImageEditor
          v-if="isModerationEditor"
          :model-value="editImageValue"
          :asset-type="ENTRY_TYPE_CONFIG[entryType].imageField"
          @update:model-value="emit('update:edit-image-value', $event)"
          @image-change="emit('edit-image-change', $event)"
        />
        <template v-else>
          <ImageLoadingInput
            id="limitedEntryImage"
            :model-value="formPlaceholders.newEntryFlag"
            name="flagImage"
            wrapper-class="image-url-input-wrapper"
            :loading="flagImageLoading"
            :placeholder="$t('entryForm.imageUrlPlaceholder')"
            :clear-label="$t('entryForm.clearImageUrl')"
            :loading-label="$t('entryForm.processingImage')"
            @update:model-value="emit('update:field', 'newEntryFlag', $event)"
            @input="emit('image-input', $event)"
            @clear="emit('image-clear')"
          />
        </template>
      </div>
    </div>

    <label for="limitedEntryContent" class="new-entry-form-text mandatory">
      <span class="new-entry-label-content">{{
        $t('newEntry.limitedEntryForm.supportedInformation')
      }}</span>
      <img
        src="/images/info.png"
        :alt="$t('entryForm.info')"
        class="tooltip-activator"
        @click="emit('activate-tooltip', 15, 'Info sources', $event)"
      />
    </label>
    <LimitedSupportedInfoEditor
      :model-value="texts"
      @update:model-value="emit('update:texts', $event)"
    />
  </div>
</template>

<style scoped>
.limited-entry-fields {
  display: contents;
}
</style>
