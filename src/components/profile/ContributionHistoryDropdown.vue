<script setup>
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { formatDate } from '../../i18n.js'
import ChevronDownIcon from '../icons/ChevronDownIcon.vue'
import LoadingSpinner from '../icons/LoadingSpinner.vue'
import store from '../../store.js'

const props = defineProps({
  author: { type: String, default: '' },
  creationDate: { type: [Object, String, Number], default: null },
  editHistory: { type: Array, default: () => [] }
})

const historyOpen = ref(false)
const root = ref(null)
const trigger = ref(null)
const popover = ref(null)
const popoverStyle = ref({})
const users = computed(() => store.getters.users)
const authorProfilesReady = ref(false)
function authorId(author) {
  return typeof author === 'string' ? author : author?.uid || author?.id || ''
}

const authorIds = computed(() => [...new Set([props.author, ...props.editHistory.map((edit) => edit.author)])]
  .map(authorId)
  .filter(Boolean))

const cleanTimestamp = formatDate

let profileRequestId = 0
watch(authorIds, async (ids) => {
  const requestId = ++profileRequestId
  historyOpen.value = false
  authorProfilesReady.value = false
  if (!ids.length) {
    authorProfilesReady.value = true
    return
  }

  try {
    await store.dispatch('getUsers', ids)
  } catch (error) {
    console.error('Unable to load contributor names:', error)
  } finally {
    if (requestId === profileRequestId) authorProfilesReady.value = true
  }
}, { immediate: true })

function displayAuthor(value) {
  const id = authorId(value)
  if (!id) return 'Unknown'
  const user = users.value.find((item) => item.id === id)
  return user?.displayName || user?.name || (typeof value === 'object' ? value.displayName || value.name || id : id)
}

function closeOnOutsideClick(event) {
  if (!root.value?.contains(event.target) && !popover.value?.contains(event.target)) {
    historyOpen.value = false
  }
}

function positionPopover() {
  const rect = trigger.value?.getBoundingClientRect()
  if (!rect) return
  const width = Math.min(rect.width, window.innerWidth - 16)
  const left = Math.min(Math.max(8, rect.left), window.innerWidth - width - 8)
  popoverStyle.value = { top: `${rect.bottom}px`, left: `${left}px`, width: `${width}px` }
}

async function toggleHistory() {
  historyOpen.value = !historyOpen.value
  if (historyOpen.value) {
    if (authorIds.value.length) {
      try {
        await store.dispatch('getUsers', authorIds.value)
      } catch (error) {
        console.error('Unable to load contributor names:', error)
      }
    }
    await nextTick()
    positionPopover()
    document.addEventListener('pointerdown', closeOnOutsideClick)
    window.addEventListener('resize', positionPopover)
    window.addEventListener('scroll', positionPopover, true)
  } else {
    document.removeEventListener('pointerdown', closeOnOutsideClick)
    window.removeEventListener('resize', positionPopover)
    window.removeEventListener('scroll', positionPopover, true)
  }
}

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', closeOnOutsideClick)
  window.removeEventListener('resize', positionPopover)
  window.removeEventListener('scroll', positionPopover, true)
})
</script>

<template>
  <div ref="root" class="contribution-history">
    <LoadingSpinner
      v-if="!authorProfilesReady"
      :label="$t('ranking.loadingContributors')"
      :size="18"
    />
    <div
      v-else
      ref="trigger"
      class="article-text contribution-history-trigger"
      :class="{ 'is-open': historyOpen }"
      @click="toggleHistory"
    >
      <span>{{ $t('history.submitted') }} <RouterLink v-if="authorId(props.author)" :to="`/user/${encodeURIComponent(authorId(props.author))}`" class="contributor-link" @click.stop><b>{{ displayAuthor(props.author) }}</b></RouterLink><b v-else>{{ displayAuthor(props.author) }}</b> {{ $t('history.on') }} {{ cleanTimestamp(props.creationDate) }}.</span>
      <button
        class="contribution-history-toggle"
        type="button"
        :aria-expanded="historyOpen"
        aria-haspopup="true"
        :aria-label="$t('history.editHistory')"
        @click.stop="toggleHistory"
      >
        <ChevronDownIcon
          class="contribution-history-chevron"
          :class="{ 'is-open': historyOpen }"
        />
      </button>
    </div>

    <Teleport to="body">
      <Transition name="history-popover">
        <div
          v-if="historyOpen && authorProfilesReady"
          ref="popover"
          class="contribution-history-popover"
          :style="popoverStyle"
          role="region"
          aria-label="Edit history"
        >
          <h3>{{ $t('history.editHistory') }}</h3>
          <p v-if="!editHistory.length" class="contribution-history-empty">{{ $t('history.noEdits') }}</p>
          <ol v-else>
            <li v-for="(edit, index) in [...editHistory].reverse()" :key="edit.issueNumber || `${edit.date}-${index}`">
              <span>{{ $t('history.editedBy') }} <RouterLink v-if="authorId(edit.author)" :to="`/user/${encodeURIComponent(authorId(edit.author))}`" class="contributor-link" @click.stop><b>{{ displayAuthor(edit.author) }}</b></RouterLink><b v-else>{{ displayAuthor(edit.author) }}</b></span>
              <time>{{ cleanTimestamp(edit.date) }}</time>
            </li>
          </ol>
        </div>
      </Transition>
    </Teleport>
  </div>
</template>

<style scoped>
.contribution-history {
  position: relative;
  z-index: 3;
  flex: 0 1 auto;
  width: fit-content;
  max-width: 100%;
  text-align: center;
}

.contribution-history-trigger {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  width: fit-content;
  max-width: 100%;
  min-height: 40px;
  padding: 7px 36px 7px 12px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-surface);
  color: var(--color-muted);
  cursor: pointer;
  transition: border-color var(--transition-base) ease, background-color var(--transition-base) ease;
}

.contribution-history-trigger:hover,
.contribution-history-trigger.is-open {
  border-color: var(--color-accent);
  background: var(--color-surface-raised);
}

.contribution-history-trigger.is-open {
  border-bottom-left-radius: 0;
  border-bottom-right-radius: 0;
}

.contribution-history-trigger b {
  color: var(--color-accent);
}

.contributor-link {
  color: inherit;
  text-decoration: none;
}

.contributor-link:hover b,
.contributor-link:focus-visible b {
  text-decoration: underline;
}

.contribution-history-toggle {
  position: absolute;
  inset: 0 0 0 auto;
  display: grid;
  width: 36px;
  place-items: center;
  padding: 0;
  border: 0;
  border-radius: inherit;
  background: transparent;
  color: inherit;
  cursor: pointer;
}

.contribution-history-toggle:focus-visible,
.contributor-link:focus-visible {
  outline: 2px solid var(--color-accent);
  outline-offset: -3px;
}

.contribution-history-chevron {
  width: 16px;
  height: 16px;
  flex: 0 0 16px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.8;
  stroke-linecap: round;
  stroke-linejoin: round;
  transition: transform 180ms ease;
}

.contribution-history-chevron.is-open {
  transform: rotate(180deg);
}

.contribution-history-popover {
  position: fixed;
  z-index: 10000;
  box-sizing: border-box;
  width: max-content;
  min-width: 0;
  max-height: min(320px, 45vh);
  overflow: auto;
  padding: 14px 16px;
  border: 1px solid var(--color-border);
  border-radius: 0 0 var(--radius-md) var(--radius-md);
  background: var(--color-surface);
  box-shadow: var(--shadow-soft);
  color: var(--color-text);
  text-align: left;
}

.contribution-history-popover h3 {
  margin: 0 0 10px;
  color: var(--color-heading);
  font-size: 14px;
}

.contribution-history-popover ol {
  display: grid;
  gap: 9px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.contribution-history-popover li {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  font-size: 13px;
}

.contribution-history-popover b {
  color: var(--color-accent);
}

.contribution-history-popover time {
  flex: 0 0 auto;
  color: var(--color-muted);
}

.contribution-history-empty {
  margin: 0;
  color: var(--color-muted);
  font-size: 13px;
}

.history-popover-enter-active,
.history-popover-leave-active {
  transition: opacity 160ms ease, transform 160ms ease;
}

.history-popover-enter-from,
.history-popover-leave-to {
  opacity: 0;
  transform: translateY(-6px);
}
</style>
