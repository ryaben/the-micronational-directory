<script setup>
import { computed, nextTick, ref } from 'vue'
import { notify } from '@kyvg/vue3-notification'
import LoadingSpinner from '../icons/LoadingSpinner.vue'
import { language } from '../../composables/userSettings.js'
import { translate } from '../../i18n.js'
import store from '../../store'

const open = ref(false)
const input = ref('')
const busy = ref(false)
const cooldown = ref(false)
const SEND_COOLDOWN_MS = 5000
let cooldownTimer = null
const messages = ref([])
const listEl = ref(null)

const suggestions = computed(() => [
  translate('assistant.suggestionSearch'),
  translate('assistant.suggestionSubmit'),
  translate('assistant.suggestionStats')
])

const stats = computed(() => ({
  micronations: store.getters.micronations?.length || 0,
  organizations: store.getters.organizations?.length || 0
}))

function entryTexts(entry) {
  const name = entry?.name || {}
  const nameParts = [name.main, name.title, name.mainAlt]
  if (Array.isArray(name.alt)) {
    for (const alt of name.alt) nameParts.push(alt?.main, alt?.title)
  }
  const fieldParts = [entry?.motto, entry?.capital, entry?.currency]
  if (Array.isArray(entry?.languages)) fieldParts.push(...entry.languages)
  if (Array.isArray(entry?.type)) fieldParts.push(...entry.type)
  if (Array.isArray(entry?.contactInfo)) fieldParts.push(...entry.contactInfo)
  if (Array.isArray(entry?.websites)) fieldParts.push(...entry.websites)
  return {
    nameText: nameParts.filter(Boolean).join(' ').toLowerCase(),
    fieldText: fieldParts.filter(Boolean).join(' ').toLowerCase()
  }
}

function formatFounded(value) {
  const seconds = value?._seconds ?? value?.seconds
  const date = seconds != null && Number(seconds)
    ? new Date(Number(seconds) * 1000)
    : value ? new Date(value) : null
  return date && !Number.isNaN(date.getTime()) ? date.toISOString().slice(0, 10) : ''
}

function searchDirectory(query) {
  const tokens = (query || '')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(token => token.length >= 3)
  if (!tokens.length) return []
  const micronations = store.getters.micronations || []
  const organizations = store.getters.organizations || []
  const nameById = new Map()
  for (const entry of [...micronations, ...organizations]) {
    const entryName = entry?.name?.main || entry?.name?.mainAlt
    if (entry?.id && entryName) nameById.set(entry.id, entryName)
  }
  const stringList = (value, max) => (Array.isArray(value) ? value.filter(item => typeof item === 'string' && item.trim()).slice(0, max) : [])
  const results = []
  const collect = (entries, kind, basePath) => {
    for (const entry of entries || []) {
      const { nameText, fieldText } = entryTexts(entry)
      if (!nameText && !fieldText) continue
      let score = 0
      for (const token of tokens) {
        if (nameText.includes(token)) score += 3
        if (fieldText.includes(token)) score += 1
      }
      if (score < 2) continue
      const name = entry?.name?.main || entry?.name?.mainAlt || ''
      const identifier = entry?.id || name
      if (!identifier) continue
      const location = entry?.location
      const hasLocation = location && (Number(location.latitude) || Number(location.longitude))
      results.push({
        score,
        result: {
          kind,
          name,
          motto: typeof entry?.motto === 'string' ? entry.motto : '',
          capital: typeof entry?.capital === 'string' ? entry.capital : '',
          currency: typeof entry?.currency === 'string' ? entry.currency : '',
          founded: formatFounded(entry?.foundationDate),
          dissolved: formatFounded(entry?.dissolutionDate),
          location: hasLocation ? `${Number(location.latitude).toFixed(4)}, ${Number(location.longitude).toFixed(4)}` : '',
          type: stringList(entry?.type, 10),
          languages: stringList(entry?.languages, 10),
          memberships: stringList(entry?.memberships, 10)
            .map(id => nameById.get(id) || (/^[a-zA-Z0-9]{20}$/.test(id) ? null : id))
            .filter(Boolean),
          contactInfo: stringList(entry?.contactInfo, 5),
          websites: stringList(entry?.websites, 5),
          url: `${basePath}/${encodeURIComponent(identifier)}`
        }
      })
    }
  }
  collect(micronations, 'micronation', '/directory')
  collect(organizations, 'organization', '/organizations')
  return results
    .sort((a, b) => b.score - a.score)
    .slice(0, 8)
    .map(item => item.result)
}

function parseInline(text) {
  const parts = []
  const pattern = /\[([^\]]+)\]\(([^)\s]+)\)|\*\*(\S(?:[^*]*\S)?)\*\*|\*(\S(?:[^*\n]*\S)?)\*/g
  let last = 0
  let match
  while ((match = pattern.exec(text))) {
    if (match.index > last) parts.push({ type: 'text', value: text.slice(last, match.index) })
    if (match[1] !== undefined) {
      parts.push({ type: 'link', label: match[1], href: match[2] })
    } else if (match[3] !== undefined) {
      parts.push({ type: 'bold', value: match[3] })
    } else {
      parts.push({ type: 'italic', value: match[4] })
    }
    last = match.index + match[0].length
  }
  if (last < text.length) parts.push({ type: 'text', value: text.slice(last) })
  return parts.length ? parts : [{ type: 'text', value: text }]
}

function isInternal(href) {
  return typeof href === 'string' && href.startsWith('/') && !href.startsWith('//')
}

async function scrollToBottom() {
  await nextTick()
  if (listEl.value) listEl.value.scrollTop = listEl.value.scrollHeight
}

async function send(text) {
  const content = (text ?? input.value).trim()
  if (!content || busy.value || cooldown.value) return
  input.value = ''
  cooldown.value = true
  clearTimeout(cooldownTimer)
  cooldownTimer = setTimeout(() => { cooldown.value = false }, SEND_COOLDOWN_MS)
  messages.value.push({ role: 'user', text: content })
  await scrollToBottom()
  busy.value = true
  try {
    const history = messages.value
      .filter(message => message.role !== 'system')
      .slice(-24)
      .map(message => ({ role: message.role, text: message.text }))
    const results = searchDirectory(content)
    const response = await fetch('/api/ai-assistant', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'chat',
        locale: language.value === 'es' ? 'es' : 'en',
        stats: stats.value,
        messages: history,
        ...(results.length ? { results } : {})
      })
    })
    const payload = await response.json().catch(() => ({}))
    if (!response.ok || !payload.reply) throw new Error(payload.error || 'request failed')
    messages.value.push({ role: 'assistant', text: payload.reply })
  } catch {
    notify({
      title: translate('assistant.errorTitle'),
      text: translate('assistant.errorText'),
      type: 'error'
    })
    messages.value.push({ role: 'assistant', text: translate('assistant.errorReply'), error: true })
  } finally {
    busy.value = false
    await scrollToBottom()
  }
}

function toggle() {
  open.value = !open.value
  if (open.value) scrollToBottom()
}
</script>

<template>
  <div class="assistant-chat">
    <Transition name="assistant-panel">
      <section v-if="open" class="assistant-panel" :aria-label="translate('assistant.title')">
        <header class="assistant-header">
          <div class="assistant-header-text">
            <strong>{{ translate('assistant.title') }}</strong>
            <span>{{ translate('assistant.subtitle') }}</span>
          </div>
          <button type="button" class="assistant-close" :aria-label="translate('assistant.close')" @click="open = false">
            <span aria-hidden="true">×</span>
          </button>
        </header>

        <div ref="listEl" class="assistant-messages" role="log" aria-live="polite">
          <div v-if="!messages.length" class="assistant-empty">
            <p>{{ translate('assistant.welcome') }}</p>
            <div class="assistant-suggestions">
              <button
                v-for="suggestion in suggestions"
                :key="suggestion"
                type="button"
                class="assistant-suggestion"
                @click="send(suggestion)"
              >
                {{ suggestion }}
              </button>
            </div>
          </div>
          <template v-for="(message, index) in messages" :key="index">
            <div class="assistant-message" :class="`assistant-message--${message.role}`">
              <div class="assistant-bubble" :class="{ 'assistant-bubble--error': message.error }">
                <template v-for="(part, partIndex) in parseInline(message.text)" :key="partIndex">
                  <router-link v-if="part.type === 'link' && isInternal(part.href)" :to="part.href" class="assistant-link" @click="open = false">
                    {{ part.label }}
                  </router-link>
                  <a
                    v-else-if="part.type === 'link'"
                    :href="part.href"
                    class="assistant-link"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {{ part.label }}
                  </a>
                  <strong v-else-if="part.type === 'bold'">{{ part.value }}</strong>
                  <em v-else-if="part.type === 'italic'">{{ part.value }}</em>
                  <template v-else>{{ part.value }}</template>
                </template>
              </div>
            </div>
          </template>
          <div v-if="busy" class="assistant-message assistant-message--assistant">
            <div class="assistant-bubble assistant-bubble--typing"><LoadingSpinner /></div>
          </div>
        </div>

        <form class="assistant-input-row" @submit.prevent="send()">
          <input
            v-model="input"
            type="text"
            class="assistant-input"
            :placeholder="translate('assistant.placeholder')"
            :aria-label="translate('assistant.placeholder')"
            :disabled="busy"
            maxlength="4000"
          />
          <button type="submit" class="assistant-send" :disabled="busy || cooldown || !input.trim()" :aria-label="translate('assistant.send')">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M4 12l16-8-6 16-3-7-7-1z" />
            </svg>
          </button>
        </form>
      </section>
    </Transition>

    <button
      type="button"
      class="assistant-fab"
      :class="{ 'assistant-fab--open': open }"
      :aria-label="open ? translate('assistant.close') : translate('assistant.open')"
      :aria-expanded="open"
      @click="toggle"
    >
      <svg v-if="!open" viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M21 12a8 8 0 0 1-8 8H5l-2 2V12a8 8 0 0 1 8-8h2a8 8 0 0 1 8 8z" />
      </svg>
      <svg v-else viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
        <path d="M6 6l12 12M18 6L6 18" />
      </svg>
    </button>
  </div>
</template>

<style scoped>
.assistant-chat {
  position: fixed;
  right: 20px;
  bottom: 20px;
  z-index: 1000;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 12px;
  font-family: inherit;
}

.assistant-panel {
  display: flex;
  flex-direction: column;
  width: min(380px, calc(100vw - 32px));
  height: min(560px, calc(100vh - 140px));
  min-height: 380px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-xl);
  background: var(--color-surface);
  box-shadow: var(--shadow-soft);
  overflow: hidden;
}

.assistant-panel-enter-active,
.assistant-panel-leave-active {
  transition: opacity var(--transition-base) ease, transform var(--transition-base) ease;
}
.assistant-panel-enter-from,
.assistant-panel-leave-to {
  opacity: 0;
  transform: translateY(12px) scale(0.98);
}

.assistant-header {
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 12px 14px;
  border-bottom: 1px solid var(--color-border);
  background: var(--color-background-soft);
  text-align: left;
}
.assistant-header-text {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.assistant-header-text strong {
  color: var(--color-heading);
  font-size: 0.95rem;
}
.assistant-header-text span {
  color: var(--color-muted);
  font-size: 0.78rem;
}

.assistant-close {
  display: inline-flex;
  width: 38px;
  height: 38px;
  flex: 0 0 38px;
  align-items: center;
  justify-content: center;
  padding: 0;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-full);
  color: var(--color-muted);
  background: var(--color-surface);
  font: inherit;
  cursor: pointer;
}
.assistant-close span {
  font-size: 22px;
  font-weight: 400;
  line-height: 1;
}
.assistant-close:hover {
  color: #b3261e;
  border-color: #b3261e;
  background: color-mix(in srgb, #b3261e 8%, var(--color-surface));
}
.assistant-close:focus-visible {
  outline: 2px solid var(--color-border-hover);
  outline-offset: 2px;
}

.assistant-messages {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 14px;
  overflow-y: auto;
}

.assistant-empty {
  margin: auto 0;
  display: grid;
  gap: 12px;
  justify-items: start;
}
.assistant-empty p {
  margin: 0;
  color: var(--color-muted);
  font-size: 0.88rem;
  line-height: 1.5;
}
.assistant-suggestions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.assistant-suggestion {
  padding: 7px 12px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-full);
  background: var(--color-background-soft);
  color: var(--color-text);
  font-size: 0.8rem;
  cursor: pointer;
  transition: border-color var(--transition-fast) ease, color var(--transition-fast) ease;
}
.assistant-suggestion:hover {
  border-color: var(--color-border-hover);
  color: var(--color-heading);
}

.assistant-message {
  display: flex;
}
.assistant-message--user {
  justify-content: flex-end;
}
.assistant-bubble {
  max-width: 85%;
  padding: 9px 12px;
  border-radius: var(--radius-lg);
  font-size: 0.88rem;
  line-height: 1.5;
  white-space: pre-wrap;
  overflow-wrap: break-word;
}
.assistant-message--user .assistant-bubble {
  background: var(--color-accent);
  color: #fff;
}
.assistant-message--assistant .assistant-bubble {
  background: var(--color-background-mute);
  color: var(--color-text);
}
.assistant-bubble--error {
  border: 1px solid var(--failure-tone);
}
.assistant-bubble--typing {
  display: inline-flex;
  align-items: center;
  padding: 12px;
}
.assistant-link {
  color: var(--color-link);
  text-decoration: underline;
}
.assistant-message--user .assistant-link {
  color: #fff;
}

.assistant-input-row {
  display: flex;
  gap: 8px;
  padding: 10px 12px;
  border-top: 1px solid var(--color-border);
  background: var(--color-background-soft);
}
.assistant-input {
  flex: 1;
  min-width: 0;
  padding: 9px 12px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-full);
  background: var(--color-surface);
  color: var(--color-text);
  font: inherit;
  font-size: 0.88rem;
}
.assistant-input:focus {
  outline: none;
  border-color: var(--color-border-hover);
}
.assistant-input:disabled {
  opacity: 0.6;
}
.assistant-send {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 38px;
  height: 38px;
  flex-shrink: 0;
  padding: 0;
  border: 0;
  border-radius: var(--radius-full);
  background: var(--color-accent);
  color: #fff;
  cursor: pointer;
  transition: opacity var(--transition-fast) ease;
}
.assistant-send:disabled {
  opacity: 0.5;
  cursor: default;
}
.assistant-send:focus-visible {
  outline: 2px solid var(--color-border-hover);
  outline-offset: 2px;
}

.assistant-fab {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 54px;
  height: 54px;
  padding: 0;
  border: 0;
  border-radius: var(--radius-full);
  background: var(--color-accent);
  color: #fff;
  box-shadow: var(--shadow-soft);
  cursor: pointer;
  transition: transform var(--transition-base) ease, background var(--transition-base) ease;
}
.assistant-fab:hover {
  transform: translateY(-2px);
}
.assistant-fab--open {
  background: var(--color-background-mute);
  color: var(--color-heading);
}
.assistant-fab:focus-visible {
  outline: 2px solid var(--color-border-hover);
  outline-offset: 3px;
}

@media (max-width: 600px) {
  .assistant-chat {
    right: 12px;
    bottom: 12px;
  }
  .assistant-panel {
    width: calc(100vw - 24px);
    height: min(70vh, 520px);
    min-height: 320px;
  }
}
</style>
