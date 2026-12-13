<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { onAuthStateChanged } from 'firebase/auth'
import NewEntryForm from '../components/forms/NewEntryForm.vue'
import DirectoryArticle from '../components/directory/DirectoryArticle.vue'
import OrganizationArticle from '../components/organizations/OrganizationArticle.vue'
import store from '../store'
import { auth } from '../firebase/auth.js'
import { theme } from '../composables/userSettings.js'

const props = defineProps({
  entryId: { type: String, required: true },
  entryType: { type: String, required: true }
})
const emit = defineEmits(['saved'])
const user = ref(auth.currentUser)
const directoryLoaded = ref(props.entryType === 'micronation' ? store.getters.micronations.length > 0 : store.getters.organizations.length > 0)
let unsubscribe
onMounted(() => {
  unsubscribe = onAuthStateChanged(auth, value => { user.value = value })
  const loads = []
  if (!store.getters.micronations.length) loads.push(store.dispatch('getMicronations'))
  if (!store.getters.organizations.length) loads.push(store.dispatch('getOrganizations'))
  Promise.all(loads).finally(() => { directoryLoaded.value = true })
})
onUnmounted(() => unsubscribe?.())

const directory = computed(() => props.entryType === 'micronation' ? store.getters.micronations : store.getters.organizations)
const entry = computed(() => directory.value.find(item => String(item.id) === props.entryId))
const initialEntry = computed(() => entry.value ? JSON.parse(JSON.stringify(entry.value)) : null)
const placeholders = ref(null)
function setFormValues(item) {
  if (!item) return
  const name = item.name || {}
  placeholders.value = {
    newEntryFlag: item.flag || item.logo || '',
    newEntryEnhancedFlag: item.flagEnhanced || item.logoEnhanced || '',
    newEntryName: name.main || '',
    newEntryNameAlt: name.mainAlt || '',
    newEntryAltNames: name.alt?.length
      ? JSON.parse(JSON.stringify(name.alt))
      : (name.mainAlt || name.titleAlt ? [{ main: name.mainAlt || '', title: name.titleAlt || '' }] : []),
    newEntryTitle: name.title || '',
    newEntryTitleAlt: name.titleAlt || '',
    newEntryTypePhysical: (item.type || []).includes('Physical'),
    newEntryTypeDigital: (item.type || []).includes('Digital'),
    newEntryTypeFictional: (item.type || []).includes('Fictional'),
    newEntryMotto: item.motto || '',
    newEntryCapital: item.capital || '',
    newEntryCurrency: item.currency || '',
    newEntryLanguages: [...(item.languages || [])],
    newEntryMemberships: [...(item.memberships || [])],
    newEntryMembers: [...(item.members || [])],
    newEntryEmails: [...(item.contactInfo || [])],
    newEntryWebsites: [...(item.websites || [])]
  }
}
watch(entry, setFormValues, { immediate: true })
function onSuccess() {
  emit('saved')
}
</script>

<template>
  <section>
    <div v-if="!user?.emailVerified" class="edit-entry-message">
      <h2>{{ $t('editEntry.verifyTitle') }}</h2>
      <p>{{ $t('editEntry.verifyBody') }}</p>
      <router-link to="/login">{{ $t('common.signIn') }}</router-link>
    </div>
    <div v-else-if="!directoryLoaded" class="edit-entry-message">{{ $t('editEntry.loading') }}</div>
    <div v-else-if="!entry" class="edit-entry-message">
      <h2>{{ $t('common.notFound') }}</h2>
      <p>{{ $t('editEntry.notFoundBody') }}</p>
    </div>
    <div v-else>
      <h3 class="approved-entry-heading" id="approved-entry-heading">{{ $t('editEntry.current') }}</h3>
      <DirectoryArticle v-if="entryType === 'micronation'" :info="entry" :preview="true" />
      <OrganizationArticle v-else :info="entry" :micronations-directory="store.getters.micronations" :preview="true" />
      <NewEntryForm v-if="placeholders" :key="entry.id" :entry-type="entryType" :directory-edit="true"
        :edit-target-id="entry.id" :in-modal="true" :initial-entry="initialEntry" :theme="theme"
        :form-placeholders="placeholders" :directory-data="directory"
        :micronations-directory="store.getters.micronations" :organizations-directory="store.getters.organizations"
        :visible-organizations="store.getters.organizations.filter(item => item.searchDisplay && item.filterDisplay)"
        @submission-success="onSuccess" />
    </div>
  </section>
</template>

<style scoped>
.edit-entry-message {
  max-width: 720px;
  margin: 0;
  padding: 1.5rem;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
}

.approved-entry-heading {
  margin: 0 0 0.75rem;
  color: var(--color-heading);
}

:deep(.directory-article-container) {
  margin-bottom: 1.5rem;
}
</style>
