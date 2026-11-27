<script setup>
import { ref, watch } from 'vue'

const props = defineProps({
  modelValue: { type: String, default: '' },
  assetType: { type: String, default: 'flag' }
})
const emit = defineEmits(['update:modelValue', 'image-change'])
const externalUrl = ref(props.modelValue && !props.modelValue.startsWith('data:') ? props.modelValue : '')

watch(() => props.modelValue, (value) => {
  externalUrl.value = value && !value.startsWith('data:') ? value : ''
})

function updateUrl() {
  const url = externalUrl.value.trim()
  emit('update:modelValue', url)
  emit('image-change', { mode: 'url', url })
}
</script>

<template>
  <div class="moderation-image-editor">
    <input
      type="text"
      inputmode="url"
      :value="externalUrl"
      :placeholder="$t('settings.imageUrl', { type: assetType })"
      @input="externalUrl = $event.target.value; updateUrl()"
    >
    <small>{{ $t('settings.imageHelp') }}</small>
  </div>
</template>

<style scoped>
.moderation-image-editor {
  display: grid;
  gap: 8px;
  width: 100%;
  margin-top: 12px;
}

.moderation-image-editor > input {
  box-sizing: border-box;
  width: 100%;
  min-width: 0;
  padding: 8px 10px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  color: var(--color-heading);
  background: var(--color-surface);
  font: inherit;
}

.moderation-image-editor small {
  color: var(--color-muted);
  font-size: 11px;
}
</style>
