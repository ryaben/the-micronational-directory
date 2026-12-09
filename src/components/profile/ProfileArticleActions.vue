<script setup>
import { ref, computed, onMounted, onUnmounted, defineAsyncComponent } from 'vue'
import { onAuthStateChanged } from 'firebase/auth'
import { auth } from '../../firebase/auth.js'
import FavoriteToggle from '../settings/FavoriteToggle.vue'
import AppModal from '../shared/AppModal.vue'
import ShareIcon from '../icons/ShareIcon.vue'
import CopyIcon from '../icons/CopyIcon.vue'
import CheckIcon from '../icons/CheckIcon.vue'
import EditIcon from '../icons/EditIcon.vue'

const EditEntry = defineAsyncComponent(() => import('../../views/EditEntry.vue'))

const props = defineProps({
  title: { type: String, required: true },
  entryId: { type: String, default: '' },
  entryType: { type: String, required: true },
  showFavorite: { type: Boolean, default: true }
})
const copied = ref(false)
const editOpen = ref(false)
const editEntryType = computed(() => props.entryType === 'organizations' ? 'organization' : 'micronation')
const loggedIn = ref(!!auth.currentUser)
let unsubscribeAuth
onMounted(() => { unsubscribeAuth = onAuthStateChanged(auth, user => { loggedIn.value = !!user }) })
onUnmounted(() => unsubscribeAuth?.())
function openEdit() {
  editOpen.value = true
}

async function copyProfileLink() {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(window.location.href)
    } else {
      const input = document.createElement('textarea')
      input.value = window.location.href
      input.setAttribute('readonly', '')
      input.style.position = 'fixed'
      input.style.opacity = '0'
      document.body.appendChild(input)
      input.select()
      const didCopy = document.execCommand('copy')
      input.remove()
      if (!didCopy) throw new Error('Clipboard access is unavailable')
    }
    copied.value = true
    window.setTimeout(() => {
      copied.value = false
    }, 1800)
  } catch (error) {
    console.error('Could not copy profile link:', error)
  }
}

async function shareProfile() {
  if (!navigator.share) return copyProfileLink()
  try {
    await navigator.share({ title: props.title, url: window.location.href })
  } catch (error) {
    if (error.name !== 'AbortError') console.error('Could not share profile:', error)
  }
}
</script>

<template>
  <div class="profile-header-actions">
    <FavoriteToggle v-if="showFavorite" :entry-id="entryId" :entry-type="entryType" placement="profile" />
    <button v-if="loggedIn && entryId" class="profile-header-action" type="button" @click="openEdit" :aria-label="$t('actions.suggestEdit')">
      <EditIcon aria-hidden="true" />
    </button>
    <button class="profile-header-action share-profile-action" type="button" @click="shareProfile">
      <ShareIcon aria-hidden="true" />
    </button>
    <button
      class="profile-header-action copy-profile-action"
      type="button"
      @click="copyProfileLink"
      :aria-label="$t(copied ? 'actions.linkCopied' : 'actions.copyProfile')"
    >
      <CopyIcon v-if="!copied" aria-hidden="true" />
      <CheckIcon v-else aria-hidden="true" />
    </button>
  </div>
  <AppModal
    :open="editOpen"
    size="wide"
    :near-fullscreen="true"
    :scroll-content="true"
    :title="$t('editEntry.suggest', { name: title })"
    :subtitle="$t('editEntry.approval')"
    @close="editOpen = false"
  >
    <EditEntry
      v-if="editOpen"
      :entry-id="entryId"
      :entry-type="editEntryType"
      @saved="editOpen = false"
    />
  </AppModal>
</template>

<style scoped>
.profile-header-actions { display: flex; align-items: center; gap: 8px; }
.profile-header-action { display: inline-flex; align-items: center; justify-content: center; width: 42px; height: 42px; padding: 0; border: 1px solid var(--color-border); border-radius: 50%; background: var(--color-surface); color: var(--color-heading); cursor: pointer; transition: background-color var(--transition-base) ease, border-color var(--transition-base) ease, color var(--transition-base) ease, transform var(--transition-base) ease; }
.profile-header-action:hover { border-color: var(--color-accent); background: var(--navbar-tab-background-color-hover); color: var(--color-accent); transform: translateY(-1px); }
.profile-header-action :deep(svg) { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-linecap: round; stroke-linejoin: round; stroke-width: 1.8; }
.profile-header-action:focus-visible { outline: 3px solid color-mix(in srgb, var(--color-accent) 45%, transparent); outline-offset: 2px; }
</style>
