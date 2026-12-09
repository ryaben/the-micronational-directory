<script setup>
import { ref } from 'vue'
import { notify } from '@kyvg/vue3-notification'
import LoadingSpinner from '../icons/LoadingSpinner.vue'
import ChevronDownIcon from '../icons/ChevronDownIcon.vue'
import { translate } from '../../i18n.js'

const props = defineProps({
  entryType: { type: String, required: true },
  title: { type: String, default: 'entryForm.aiTitle' },
  bordered: { type: Boolean, default: false },
  embedded: { type: Boolean, default: false }
})
const emit = defineEmits(['suggestion'])
const panelOpen = ref(false)
const sourceText = ref('')
const sourceFile = ref(null)
const busy = ref(false)
function notifyError(message = 'entryForm.messages.couldNotAnalyze') {
  notify({
    title: translate('entryForm.messages.submitError'),
    text: translate(message),
    type: 'error'
  })
}

function onFileChange(event) {
  const file = event.target.files?.[0] || null
  if (file && file.size > 3 * 1024 * 1024) {
    event.target.value = ''
    sourceFile.value = null
    notifyError('entryForm.messages.imageTooLarge')
    return
  }
  sourceFile.value = file
}

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.readAsDataURL(file)
    reader.onload = () => resolve(reader.result)
    reader.onerror = reject
  })
}

async function extract() {
  if (busy.value || (!sourceText.value.trim() && !sourceFile.value)) return
  busy.value = true
  try {
    let file
    if (sourceFile.value) {
      file = {
        name: sourceFile.value.name,
        mimeType: sourceFile.value.type || 'application/octet-stream',
        data: await fileToBase64(sourceFile.value)
      }
    }
    const response = await fetch('/api/ai-assistant', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'extract', entryType: props.entryType, text: sourceText.value, file })
    })
    const payload = await response.json()
    if (!response.ok) throw new Error(payload.error || 'entryForm.messages.couldNotAnalyze')
    if (!payload.entry || typeof payload.entry !== 'object' || Array.isArray(payload.entry)) {
      throw new Error('entryForm.messages.invalidAiFields')
    }
    emit('suggestion', payload.entry)
    panelOpen.value = false
  } catch (error) {
    // Provider/API errors may contain internal model, quota, or billing details.
    // Keep those out of the UI and show a localized generic notification.
    notifyError()
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <section class="ai-assistant" :class="{ 'has-border': bordered, 'is-embedded': embedded }">
    <button
      type="button"
      class="ai-assistant-title"
      :aria-expanded="panelOpen"
      @click="panelOpen = !panelOpen"
    >
      <span aria-hidden="true">✨</span>
      <span>{{ $t(title) }}</span>
      <ChevronDownIcon class="ai-assistant-chevron" :class="{ 'is-open': panelOpen }" aria-hidden="true" />
    </button>
    <Transition name="grid-expand">
      <div v-if="panelOpen" class="ai-assistant-collapse grid-expand-transition" :aria-hidden="!panelOpen" :inert="!panelOpen">
        <div class="ai-assistant-content">
          <p>{{ $t('entryForm.aiDescription') }}</p>
          <div class="ai-assistant-inputs">
            <textarea v-model="sourceText" rows="4" maxlength="12000" :placeholder="$t('entryForm.aiPlaceholder')"></textarea>
            <input type="file" accept="image/png,image/jpeg,image/webp,.pdf" @change="onFileChange" />
          </div>
          <button type="button" class="login-button short color-transition ai-action-button" :disabled="busy || (!sourceText.trim() && !sourceFile)" @click="extract">
            <LoadingSpinner v-if="busy" class="submit-spinner" :label="$t('entryForm.analyzing')" :size="18" />
            <span :role="busy ? 'status' : null">{{ $t(busy ? 'entryForm.analyzing' : 'entryForm.suggestValues') }}</span>
          </button>
        </div>
      </div>
    </Transition>
  </section>
</template>

<style scoped>
.ai-assistant { display: grid; gap: 0; margin: 0 0 14px; padding: 14px; overflow: hidden; border: 1px solid transparent; border-radius: var(--radius-lg); background: transparent; }
.ai-assistant.has-border { border-color: var(--color-border); background: var(--color-background-soft); }
.ai-assistant-title { display: flex; width: 100%; align-items: center; gap: 8px; padding: 0; border: 0; color: var(--color-heading); background: transparent; font: inherit; font-size: 1.17em; font-weight: 700; text-align: left; cursor: pointer; }
.ai-assistant-title > span:first-child { font-size: 1.1em; }
.ai-assistant-title:focus-visible { outline: 2px solid var(--color-border-hover); outline-offset: 4px; border-radius: 2px; }
.ai-assistant-chevron { display: block; width: 20px; height: 20px; margin-left: auto; color: var(--color-muted); transition: transform 220ms ease; }
.ai-assistant-chevron.is-open { transform: rotate(180deg); }
.ai-assistant-collapse { margin-top: 8px; }
.ai-assistant-content { display: grid; min-height: 0; gap: 8px; overflow: hidden; }
.ai-assistant-content p { margin: 0; }
.ai-assistant-inputs { display: grid; grid-template-columns: minmax(0, 1.5fr) minmax(220px, 1fr); align-items: start; gap: 10px; }
.ai-assistant textarea { width: 100%; min-height: 112px; box-sizing: border-box; resize: vertical; }
.ai-assistant-inputs input[type='file'] { width: 100%; height: auto; min-height: 0; align-self: start; box-sizing: border-box; padding: 12px; border: 1px dashed var(--color-border-hover); border-radius: var(--radius-md); background: var(--color-surface); }
.ai-assistant-error { color: var(--color-danger, #c74440) !important; }
.ai-action-button { position: relative; justify-content: center; }
.ai-action-button .submit-spinner { position: absolute; left: calc(50% - 68px); }
.ai-assistant.is-embedded { margin: 0; padding: 0; border: 0; border-radius: 0; background: transparent; }
@media (max-width: 600px) { .ai-assistant-inputs { grid-template-columns: minmax(0, 1fr); } }
</style>
