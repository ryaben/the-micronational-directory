<script setup>
import { computed, ref, watch } from 'vue'
import {
  EmailAuthProvider,
  GoogleAuthProvider,
  onAuthStateChanged,
  reauthenticateWithCredential,
  sendEmailVerification,
  signOut,
  updatePassword,
  updateProfile,
  linkWithCredential,
  linkWithPopup
} from 'firebase/auth'
import { doc, setDoc } from 'firebase/firestore'
import { notify } from '@kyvg/vue3-notification'
import { auth } from '../firebase/auth.js'
import { db } from '../firebase/firestore.js'
import router from '../router/index'
import { useRoute } from 'vue-router'
import DirectoryEntry from '../components/directory/DirectoryEntry.vue'
import OrganizationEntry from '../components/organizations/OrganizationEntry.vue'
import LimitedDirectoryCard from '../components/directory/LimitedDirectoryCard.vue'
import Sectionbar from '../components/navigation/Sectionbar.vue'
import Settingsbar from '../components/settings/Settingsbar.vue'
import PreferenceControls from '../components/settings/PreferenceControls.vue'
import UserAvatarIcon from '../components/icons/UserAvatarIcon.vue'
import LoadingSpinner from '../components/icons/LoadingSpinner.vue'
import ImageLoadingInput from '../components/forms/ImageLoadingInput.vue'
import HelpTooltip from '../components/shared/HelpTooltip.vue'
import NewEntryForm from '../components/forms/NewEntryForm.vue'
import { useDirectoryData } from '../composables/useDirectoryData.js'
import { convertIssueToEntry, fetchGitHubIssues, parseIssueBody, extractFileMetadata, updateGitHubIssueEntry } from '../utils/githubFunctions.js'
import { language, setLanguage } from '../composables/userSettings.js'
import { formatDate, translate } from '../i18n.js'

defineProps({
  theme: { type: String, default: 'dark' },
})
const { micronationsDirectory, organizationsDirectory, userIsModerator, user } = useDirectoryData()
const emit = defineEmits(['update:theme'])

const route = useRoute()
const profileTabTargets = new Set(['profile', 'password', 'contributions'])
const activeSection = computed(() => profileTabTargets.has(route.query.section) ? route.query.section : 'profile')
const displayNameDraft = ref('')
const photoUrlDraft = ref('')
const photoImageLoading = ref(false)
let photoImageRequest = 0
const photoTooltip = ref(null)
const photoTooltipPosition = ref({ x: 0, y: 0 })
const savingProfile = ref(false)
const profileSections = computed(() => [
  { text: translate('profile.accountData'), target: 'profile', display: true },
  { text: translate('profile.updatePassword'), target: 'password', display: true },
  { text: translate('profile.contributions'), target: 'contributions', display: true }
])
const currentUser = ref(auth.currentUser || user.value || {})
const pagedEntries = ref([])
const stageScope = ref('current')
const issueSubmissions = ref([])
const loadingIssueSubmissions = ref(false)
const submissionsNeedVerification = ref(false)
const issueSubmissionsLoadError = ref(false)
const selectedIssueEntry = ref(null)
const profileDraft = ref(null)
const profileFormDraft = ref(null)
const profileSubmissionDraft = ref(null)
const profileImageMode = ref('url')
const profileMediaDraft = ref(null)
const savingIssue = ref(false)
const profileImageProcessing = ref(false)
const oldPassword = ref('')
const newPassword = ref('')
const repeatNewPassword = ref('')
const hasPasswordProvider = computed(
  () =>
    currentUser.value?.providerData?.some((provider) => provider.providerId === 'password') ?? false
)
const hasGoogleProvider = computed(
  () =>
    currentUser.value?.providerData?.some((provider) => provider.providerId === 'google.com') ??
    false
)

function isCurrentUserAuthor(author) {
  const uid = currentUser.value?.uid
  const email = currentUser.value?.email?.trim().toLowerCase()
  if (typeof author === 'string') {
    const value = author.trim()
    return value === uid || (!!email && value.toLowerCase() === email)
  }
  if (!author || typeof author !== 'object') return false
  return author.uid === uid || author.id === uid || (!!email && author.email?.trim().toLowerCase() === email)
}

watch(
  user,
  (currentUserValue) => {
    if (currentUserValue?.email) currentUser.value = currentUserValue
  },
  { immediate: true }
)

watch(() => [currentUser.value?.displayName, currentUser.value?.photoURL], ([name, photoURL]) => {
  displayNameDraft.value = name || ''
  photoUrlDraft.value = photoURL || ''
}, { immediate: true })

function processPhotoUrl(value) {
  photoUrlDraft.value = value
  const requestId = ++photoImageRequest
  if (!value.trim()) {
    photoImageLoading.value = false
    return
  }
  photoImageLoading.value = true
  const image = new Image()
  image.onload = image.onerror = () => {
    if (requestId === photoImageRequest) photoImageLoading.value = false
  }
  image.src = value.trim()
}

function openPhotoTooltip(event) {
  photoTooltip.value = true
  photoTooltipPosition.value = {
    x: Math.max(12, Math.min(event.clientX + 12, window.innerWidth - 352)),
    y: Math.max(12, Math.min(event.clientY + 12, window.innerHeight * 0.3))
  }
}

function navigateToSection(target) {
  router.replace({ query: { ...route.query, section: target === 'profile' ? undefined : target } })
}

async function saveProfile() {
  const authUser = auth.currentUser
  const displayName = displayNameDraft.value.trim()
  const photoURL = photoUrlDraft.value.trim()
  if (!authUser || !displayName || savingProfile.value) return
  savingProfile.value = true
  try {
    await updateProfile(authUser, { displayName, photoURL })
    await setDoc(doc(db, 'users', authUser.uid), { displayName, photoURL }, { merge: true })
    currentUser.value = authUser
    notify({ title: translate('profile.messages.profileUpdated'), text: translate('profile.messages.profileUpdatedText'), type: 'success' })
  } catch (error) {
    notify({ title: translate('profile.messages.profileUpdateFailed'), text: error.message || String(error), type: 'error' })
  } finally { savingProfile.value = false }
}

const authoredEntries = computed(() => {
  const uid = currentUser.value?.uid
  if (!uid) return []
  const micronations = micronationsDirectory.value
    .filter((entry) => entry.author === uid)
    .map((entry) => ({ ...entry, approved: true, entryType: 'micronation' }))
  const organizations = organizationsDirectory.value
    .filter((entry) => entry.author === uid)
    .map((entry) => ({ ...entry, approved: true, entryType: 'organization' }))
  const issueEntries = issueSubmissions.value
    .map((issue) => {
      if ((issue.labels || []).some(({ name }) => ['approved', 'rejected'].includes(name?.toLowerCase()))) return null
      const entry = convertIssueToEntry(issue, {
        micronations: micronationsDirectory.value || [],
        organizations: organizationsDirectory.value || []
      })
      return entry ? { ...entry, creationDate: issue.created_at } : null
    })
    .filter((entry) => isCurrentUserAuthor(entry?.author))
  return [...micronations, ...organizations, ...issueEntries]
})

const approvedMicronations = computed(() =>
  micronationsDirectory.value
)
const approvedOrganizations = computed(() =>
  organizationsDirectory.value
)
const userContributions = computed(
  () =>
    authoredEntries.value.filter((entry) => entry.entryType === 'micronation' && entry.approved)
      .length
)
const userOrganizationContributions = computed(
  () =>
    authoredEntries.value.filter((entry) => entry.entryType === 'organization' && entry.approved)
      .length
)
const percentageContributions = computed(() =>
  approvedMicronations.value.length
    ? ((userContributions.value * 100) / approvedMicronations.value.length).toFixed(2)
    : '0.00'
)
const percentageOrganizationContributions = computed(() =>
  approvedOrganizations.value.length
    ? ((userOrganizationContributions.value * 100) / approvedOrganizations.value.length).toFixed(2)
    : '0.00'
)
const settingsEntries = computed(() =>
  authoredEntries.value.map((entry) => ({
    ...entry,
    name: { ...entry.name, mainAlt: entry.name?.mainAlt || '' },
    searchDisplay: true,
    filterDisplay: true
  }))
)

function entryInfo(entry) {
  return {
    id: entry.id,
    name: entry.name,
    flag: entry.flag,
    logo: entry.logo,
    motto: entry.motto,
    type: entry.type,
    languages: entry.languages,
    capital: entry.capital,
    currency: entry.currency,
    foundationDate: entry.foundationDate,
    foundationDateDisplay: formatFoundationDate(entry.foundationDate),
    location: entry.location,
    memberships: entry.memberships || [],
    constituentOf: entry.constituentOf,
    contactInfo: entry.contactInfo || [],
    websites: entry.websites || [],
    uncertain: entry.uncertain || [],
    author: entry.author,
    approved: entry.approved,
    creationDate: entry.creationDate,
    editHistory: Array.isArray(entry.editHistory) ? entry.editHistory : [],
    periods: entry.periods,
    historicalLineage: entry.historicalLineage
  }
}

function formatFoundationDate(date) {
  return formatDate(date)
}

function updatePagedEntries(entries) {
  pagedEntries.value = entries
}

function updateStageScope(scope) {
  stageScope.value = scope
}

function openIssueEditor(entry) {
  if (!entry?.issueNumber || entry.approved || !entry.issueBody) return
  selectedIssueEntry.value = entry
  profileDraft.value = JSON.parse(JSON.stringify(entry))
  profileDraft.value.name ||= { main: '', mainAlt: '', title: '', titleAlt: '' }
  profileDraft.value.motto ||= ''
  profileDraft.value.type ||= []
  for (const field of ['languages', 'memberships', 'contactInfo', 'websites']) profileDraft.value[field] ||= []
  profileFormDraft.value = {
    newEntryFlag: profileDraft.value.flag || profileDraft.value.logo || '',
    newEntryName: profileDraft.value.name.main || '',
    newEntryNameAlt: profileDraft.value.name.mainAlt || '',
    newEntryAltNames: profileDraft.value.name.alt || [],
    newEntryTitle: profileDraft.value.name.title || '',
    newEntryTitleAlt: profileDraft.value.name.titleAlt || '',
    newEntryTypePhysical: profileDraft.value.type.includes('Physical'),
    newEntryTypeDigital: profileDraft.value.type.includes('Digital'),
    newEntryTypeFictional: profileDraft.value.type.includes('Fictional'),
    newEntryMotto: profileDraft.value.motto,
    newEntryCapital: profileDraft.value.capital || '',
    newEntryCurrency: profileDraft.value.currency || '',
    newEntryLanguages: [...profileDraft.value.languages],
    newEntryMemberships: [...profileDraft.value.memberships],
    newEntryEmails: [...profileDraft.value.contactInfo],
    newEntryWebsites: [...profileDraft.value.websites]
  }
  profileSubmissionDraft.value = parseIssueBody(entry.issueBody)
  profileImageMode.value = extractFileMetadata(entry.issueBody) ? 'file' : 'url'
  profileMediaDraft.value = null
}

function closeIssueEditor() {
  if (savingIssue.value || profileImageProcessing.value) return
  selectedIssueEntry.value = null
  profileDraft.value = null
}

async function saveIssueEdits(formData) {
  if (!selectedIssueEntry.value || !formData || savingIssue.value || profileImageProcessing.value) return
  savingIssue.value = true
  try {
    const entry = selectedIssueEntry.value
    const updatedData = { ...profileSubmissionDraft.value, ...formData }
    const imageField = entry.entryType === 'micronation' ? 'flag' : 'logo'
    if (profileMediaDraft.value?.mode === 'upload') updatedData[imageField] = profileMediaDraft.value.path
    else if (profileMediaDraft.value?.mode === 'url') updatedData[imageField] = profileMediaDraft.value.url
    await updateGitHubIssueEntry(entry.issueNumber, entry.issueBody, updatedData, entry.entryType, profileMediaDraft.value, true)
    await loadUserIssueSubmissions()
    closeIssueEditorAfterSave()
    notify({ title: translate('moderation.notifications.updatedTitle'), text: translate('moderation.notifications.updatedText'), type: 'success' })
  } catch (error) {
    notify({ title: translate('moderation.notifications.updateFailedTitle'), text: error.message || String(error), type: 'error' })
  } finally { savingIssue.value = false }
}

function closeIssueEditorAfterSave() { selectedIssueEntry.value = null; profileDraft.value = null }

async function loadUserIssueSubmissions() {
  const authUser = auth.currentUser
  if (!authUser) return
  loadingIssueSubmissions.value = true
  submissionsNeedVerification.value = false
  issueSubmissionsLoadError.value = false
  try {
    await authUser.reload()
    if (!authUser.emailVerified) {
      submissionsNeedVerification.value = true
      issueSubmissions.value = []
      return
    }
    await authUser.getIdToken(true)
    issueSubmissions.value = await fetchGitHubIssues(['new-entry', 'edit-entry', 'review-required'])
  } catch (error) {
    if (!auth.currentUser?.emailVerified) submissionsNeedVerification.value = true
    else issueSubmissionsLoadError.value = true
    console.error('Unable to load the current user’s GitHub submissions:', error)
  } finally {
    loadingIssueSubmissions.value = false
  }
}

async function resendVerification() {
  try {
    await sendEmailVerification(auth.currentUser)
    notify({
      title: translate('profile.messages.session'),
      text: translate('profile.messages.emailSent'),
      type: 'success'
    })
  } catch (error) {
    notify({ title: translate('profile.messages.emailFailed'), text: error.message, type: 'error' })
  }
}

async function linkGoogleAccount() {
  try {
    const provider = new GoogleAuthProvider()
    provider.setCustomParameters({
      prompt: 'select_account',
      ...(auth.currentUser?.email ? { login_hint: auth.currentUser.email } : {})
    })
    const result = await linkWithPopup(auth.currentUser, provider)
    currentUser.value = result.user
    notify({
      title: translate('profile.messages.googleLinked'),
      text: translate('profile.messages.googleReady'),
      type: 'success'
    })
  } catch (error) {
    const messages = {
      'auth/credential-already-in-use': translate('profile.messages.googleInUse'),
      'auth/provider-already-linked': translate('profile.messages.googleExists'),
      'auth/popup-closed-by-user': translate('profile.messages.googleCancelled'),
      'auth/popup-blocked':
        translate('profile.messages.googlePopupBlocked')
    }
    notify({
      title: translate('profile.messages.googleFailed'),
      text: messages[error.code] || error.message,
      type: 'error'
    })
  }
}

async function changePassword() {
  const addingPassword = !hasPasswordProvider.value
  if (newPassword.value !== repeatNewPassword.value) {
    notify({
      title: translate('profile.messages.passwordMismatch'),
      text: translate('profile.messages.passwordMismatchText'),
      type: 'error'
    })
    return
  }
  try {
    if (!addingPassword) {
      const credential = EmailAuthProvider.credential(auth.currentUser.email, oldPassword.value)
      await reauthenticateWithCredential(auth.currentUser, credential)
      await updatePassword(auth.currentUser, newPassword.value)
    } else {
      const credential = EmailAuthProvider.credential(auth.currentUser.email, newPassword.value)
      await linkWithCredential(auth.currentUser, credential)
      currentUser.value = auth.currentUser
    }
    oldPassword.value = ''
    newPassword.value = ''
    repeatNewPassword.value = ''
    notify({
      title: translate(addingPassword ? 'profile.messages.passwordAdded' : 'profile.messages.passwordUpdated'),
      text: addingPassword
        ? translate('profile.messages.passwordAddedText')
        : translate('profile.messages.passwordUpdatedText'),
      type: 'success'
    })
  } catch (error) {
    const messages = {
      'auth/invalid-credential': translate('profile.messages.invalidCredential'),
      'auth/credential-already-in-use':
        translate('profile.messages.credentialsUsed'),
      'auth/email-already-in-use': translate('profile.messages.emailUsed'),
      'auth/weak-password': translate('profile.messages.weakPassword')
    }
    notify({
      title: translate(addingPassword ? 'profile.messages.passwordAddFailed' : 'profile.messages.passwordUpdateFailed'),
      text: messages[error.code] || error.message,
      type: 'error'
    })
  }
}

async function signOutCall() {
  localStorage.removeItem('firebase-auth-user')
  await signOut(auth)
  notify({
    title: translate('profile.messages.session'),
    text: translate('profile.messages.signedOut'),
    type: 'warning'
  })
  router.push('/login')
}

onAuthStateChanged(auth, async (authUser) => {
  if (authUser) {
    currentUser.value = authUser
    await loadUserIssueSubmissions()
  }
  else if (!user.value?.email && localStorage.getItem('firebase-auth-user') === null)
    router.push('/login')
})

</script>

<template>
  <section class="site-section profile-shell">
    <HelpTooltip
      v-if="photoTooltip"
      :title="$t('profile.photoHelpTitle')"
      :help-text="$t('profile.photoHelp')"
      :position="photoTooltipPosition"
      @closed-tooltip="photoTooltip = null"
    />
    <div class="profile-heading">
      <div class="profile-avatar" aria-hidden="true">
        <img v-if="currentUser.photoURL" :src="currentUser.photoURL" alt="" />
        <UserAvatarIcon v-else />
      </div>
      <div>
        <h1>{{ $t('profile.hello', { name: currentUser.displayName || $t('profile.there') }) }}</h1>
        <p class="profile-intro">{{ $t('profile.intro') }}</p>
      </div>
    </div>

    <Sectionbar :sections="profileSections" :initial-selected-section="activeSection"
      @section-change="navigateToSection">
      <template #profile>
        <div class="section-content profile-data">
          <form @submit.prevent="saveProfile">
            <div class="panel-heading">
              <div>
                <h2>{{ $t('profile.yourData') }}</h2>
              </div>
            </div>
            <div class="data-card account-data-card">
              <div class="account-columns">
                <div class="account-editable-column">
                <label>
                  <span class="profile-photo-label">
                    <span class="data-label">{{ $t('profile.photo') }}</span>
                    <button
                      class="profile-photo-help tooltip-activator"
                      type="button"
                      :aria-label="$t('profile.photoHelpTitle')"
                      @click="openPhotoTooltip"
                    ><img src="/images/info.png" alt="" /></button>
                  </span>
                  <ImageLoadingInput
                    v-model="photoUrlDraft"
                    type="url"
                    autocomplete="url"
                    input-class="login-input"
                    :loading="photoImageLoading"
                    :clear-label="$t('profile.clearPhoto')"
                    :loading-label="$t('profile.processingPhoto')"
                    @input="processPhotoUrl"
                    @clear="processPhotoUrl('')"
                  />
                  </label>
                  <label><span class="data-label">{{ $t('profile.displayName') }}</span>
                    <input v-model="displayNameDraft" class="login-input" type="text" maxlength="80" required
                      autocomplete="name" />
                  </label>
                  <label><span class="data-label">{{ $t('profile.email') }}</span>
                    <input class="login-input" type="email" :value="currentUser.email || ''" disabled />
                  </label>
                </div>
                <div class="account-readonly-column">
                  <div class="account-status-row">
                    <span class="data-label">{{ $t('profile.accountStatus') }}</span><span class="status-pill"
                      :class="currentUser.emailVerified ? 'verified' : 'unverified'">{{ $t(currentUser.emailVerified ?
                        'profile.verified' : 'profile.notVerified') }}</span><button v-if="!currentUser.emailVerified"
                      class="text-action" type="button" @click="resendVerification">
                      {{ $t('profile.resend') }}
                    </button>
                  </div>
                  <div class="moderator-card">
                    <span class="data-label">{{ $t('profile.role') }}</span>
                    <strong :class="userIsModerator
                        ? 'verified-text'
                        : 'contributor-text'
                      ">
                      {{
                        userIsModerator
                          ? $t('profile.moderator')
                          : $t('profile.contributor')
                      }}
                    </strong>
                    <span>{{
                      userIsModerator
                        ? $t('profile.modDescription')
                        : $t('profile.contributorDescription')
                      }}</span>
                  </div>
                </div>
              </div>
            </div>
            <div class="profile-save-row">
              <button class="primary-action" type="submit" :disabled="savingProfile || !displayNameDraft.trim()">
                <LoadingSpinner v-if="savingProfile" :label="$t('profile.messages.savingProfile')" :size="18" />
                {{ $t(savingProfile ? 'profile.messages.savingProfile' : 'profile.messages.saveProfile') }}
              </button>
            </div>
          </form>
          <section class="profile-settings" aria-labelledby="profileSettingsTitle">
            <h3 id="profileSettingsTitle">{{ $t('profile.settings') }}</h3>
            <div class="profile-settings-grid">
              <div class="settings-card">
                <div>
                  <span class="data-label">{{ $t('profile.google') }}</span>
                  <strong>{{ $t(hasGoogleProvider ? 'profile.connected' : 'profile.notConnected') }}</strong>
                </div>
                <button v-if="!hasGoogleProvider" class="text-action" type="button" @click="linkGoogleAccount">
                  {{ $t('profile.connectGoogle') }}
                </button>
              </div>
              <div class="settings-card settings-preferences">
                <PreferenceControls :theme="theme" :language="language" @update:theme="emit('update:theme', $event)"
                  @update:language="setLanguage" />
              </div>
            </div>
          </section>
          <div class="profile-footer">
            <span>{{ $t('profile.signOut') }}</span><button class="logout-button" type="button" @click="signOutCall">
              {{ $t('profile.logout') }} <span aria-hidden="true">↗</span>
            </button>
          </div>
        </div>
      </template>

      <template #password>
        <form class="section-content password-content" @submit.prevent="changePassword">
          <div class="password-fields">
            <div class="panel-heading">
              <div>
                <h2>{{ $t('profile.updatePassword') }}</h2>
              </div>
            </div>
            <p class="section-description">
              {{
                hasPasswordProvider
                  ? $t('profile.passwordDescription')
                  : $t('profile.addPasswordDescription')
              }}
            </p>
            <label v-if="hasPasswordProvider">{{ $t('profile.currentPassword') }}<input v-model="oldPassword"
                class="login-input" type="password" autocomplete="current-password" required
                :placeholder="$t('profile.enterCurrent')" /></label>
            <label>{{ hasPasswordProvider ? $t('profile.newPassword') : $t('login.password')
            }}<input v-model="newPassword" class="login-input" type="password" autocomplete="new-password" required
                minlength="6" :placeholder="$t('profile.minPassword')" /></label>
            <label>{{ hasPasswordProvider ? $t('profile.confirmNewPassword') : $t('profile.confirmPassword')
            }}<input v-model="repeatNewPassword" class="login-input" type="password" autocomplete="new-password"
                required minlength="6" :placeholder="$t('profile.reenter')" /></label>
            <button class="primary-action" type="submit">
              {{ hasPasswordProvider ? $t('profile.savePassword') : $t('profile.addPassword') }}
            </button>
          </div>
        </form>
      </template>

      <template #contributions>
        <div class="section-content contributions-content">
          <div class="panel-heading">
            <div>
              <h2>{{ $t('profile.contributions') }}</h2>
              <p class="section-description">
                {{ $t('profile.contributionDescription') }}
              </p>
            </div>
          </div>
          <div class="stats-grid">
            <article class="stat-card">
              <span>{{ $t('profile.micronations') }}</span><strong>{{ userContributions }}</strong><small>{{
                percentageContributions }}{{ $t('profile.approvedPercent') }}</small>
            </article>
            <article class="stat-card">
              <span>{{ $t('profile.organizations') }}</span><strong>{{ userOrganizationContributions
                }}</strong><small>{{ percentageOrganizationContributions }}{{ $t('profile.approvedPercent') }}</small>
            </article>
            <article class="stat-card total-stat">
              <span>{{ $t('profile.total') }}</span><strong>{{ authoredEntries.length }}</strong><small>{{
                authoredEntries.filter((entry) => !entry.approved).length }} {{ $t('profile.awaiting') }}</small>
            </article>
          </div>

          <div class="listing-header">
            <div>
              <h3>{{ $t('profile.entries') }}</h3>
            </div>
          </div>
          <Settingsbar v-if="authoredEntries.length" view-mode="micronations" store-getter="micronations"
            :elements-directory="settingsEntries" :show-unapproved="true" :hidden-subcontainers="['Display', 'Flags']"
            initial-stage-scope="current"
            @loaded-directory="updatePagedEntries" @stage-scope-changed="updateStageScope" />
          <p v-if="loadingIssueSubmissions && !authoredEntries.length" class="empty-state" role="status">
            <LoadingSpinner :label="$t('profile.loadingEntries')" />
            {{ $t('profile.loadingEntries') }}
          </p>
          <p v-if="submissionsNeedVerification" class="empty-state">
            {{ $t('profile.verifyToSeeEntries') }}
          </p>
          <p v-if="issueSubmissionsLoadError" class="empty-state">
            {{ $t('profile.entriesLoadFailed') }}
          </p>
          <p v-if="!loadingIssueSubmissions && !submissionsNeedVerification && !issueSubmissionsLoadError && !authoredEntries.length"
            class="empty-state">
            {{ $t('profile.noEntries') }}
          </p>
          <p v-if="authoredEntries.length && !pagedEntries.length" class="empty-state">
            {{ $t('profile.noMatch') }}
          </p>
          <div v-if="authoredEntries.length && pagedEntries.length" class="entries-list">
            <div v-for="entry in pagedEntries" :key="`${entry.entryType}-${entry.id || entry.name.main}`"
              class="entry-wrapper">
              <span class="entry-status" :class="entry.approved ? 'approved' : 'pending'">{{
                $t(entry.approved ? 'profile.approvedStatus' : 'profile.pendingStatus')
              }}</span>
              <LimitedDirectoryCard v-if="entry.limited && entry.issueNumber" :entry-type="entry.entryType"
                :entry="entry" :width="190" :logo-height="114" :expandable="true"
                :inline-profile-preview="!!entry.issueNumber" @open-profile="openIssueEditor(entry)" />
              <DirectoryEntry v-else-if="entry.entryType === 'micronation'" :info="entryInfo(entry)" :width="190"
                :flag-height="114" :micronations-directory="micronationsDirectory"
                :organizations-directory="organizationsDirectory" :disable-full-profile-button="!entry.approved"
                :show-stage-navigation="stageScope === 'current'"
                :inline-profile-preview="!!entry.issueNumber" @open-profile="openIssueEditor(entry)" />
              <OrganizationEntry v-else :info="entryInfo(entry)" :width="190" :logo-height="114"
                :micronations-directory="micronationsDirectory" :show-stage-navigation="stageScope === 'current'"
                :inline-profile-preview="!!entry.issueNumber"
                @open-profile="openIssueEditor(entry)" />
            </div>
          </div>
          <Teleport to="body">
            <div v-if="selectedIssueEntry" class="profile-preview-overlay" role="presentation"
              @click.self="closeIssueEditor">
              <section class="selected-entry-details" role="dialog" aria-modal="true">
                <div class="details-heading">
                  <div><span>{{ $t('moderation.submissionNumber', { number: selectedIssueEntry.issueNumber }) }}</span>
                    <h3>{{ selectedIssueEntry.name.main }}</h3>
                  </div>
                  <div class="details-heading-actions">
                    <a v-if="userIsModerator && selectedIssueEntry.githubUrl" :href="selectedIssueEntry.githubUrl"
                      target="_blank" rel="noopener noreferrer">{{ $t('moderation.openIssue') }} ↗</a>
                    <button type="button" class="close-preview-button" :disabled="savingIssue || profileImageProcessing"
                      @click="closeIssueEditor"><span aria-hidden="true">×</span> {{ $t('common.close') }}</button>
                  </div>
                </div>
                <NewEntryForm v-if="profileDraft && profileFormDraft" :key="selectedIssueEntry.issueNumber"
                  :entry-type="selectedIssueEntry.entryType"
                  :directory-data="selectedIssueEntry.entryType === 'micronation' ? micronationsDirectory : organizationsDirectory"
                  :micronations-directory="micronationsDirectory"
                  :organizations-directory="organizationsDirectory"
                  :form-placeholders="profileFormDraft" :initial-entry="profileDraft"
                  :limited="selectedIssueEntry.limited" :submitted-entry="profileSubmissionDraft"
                  :initial-image-mode="profileImageMode" :is-moderation-editor="true" :saving="savingIssue"
                  :image-processing="profileImageProcessing" @save-corrections="saveIssueEdits"
                  @edit-image-change="profileMediaDraft = $event"
                  @image-error="notify({ title: translate('moderation.notifications.updateFailedTitle'), text: $event, type: 'error' })"
                  @image-processing="profileImageProcessing = $event" />
              </section>
            </div>
          </Teleport>
        </div>
      </template>
    </Sectionbar>
  </section>
</template>

<style scoped>
.profile-preview-overlay {
  position: fixed;
  z-index: 1000;
  inset: 0;
  display: grid;
  place-items: center;
  padding: 20px;
  overflow-y: auto;
  background: #10131bcc;
}

.selected-entry-details {
  width: min(100%, 900px);
  max-height: min(92vh, 1100px);
  overflow-y: auto;
  padding: 22px;
  border: 1px solid var(--color-border);
  border-radius: 16px;
  background: var(--color-background, #fff);
  box-shadow: 0 24px 80px #0005;
}

.details-heading {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 16px;
  margin-bottom: 18px;
}

.details-heading h3 {
  margin: 6px 0 0;
}

.details-heading-actions {
  display: flex;
  align-items: center;
  gap: 14px;
  flex-wrap: wrap;
  justify-content: flex-end;
}

.details-heading-actions a {
  color: var(--color-accent);
  font-weight: 650;
}

.close-preview-button {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 36px;
  padding: 0 12px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-full);
  color: var(--color-muted);
  background: var(--color-surface);
  font: inherit;
  font-size: 13px;
  font-weight: 650;
  cursor: pointer;
}

.close-preview-button:hover {
  color: var(--color-heading);
  border-color: var(--color-accent);
  background: var(--color-surface-raised);
}

.close-preview-button:disabled {
  cursor: wait;
  opacity: 0.65;
}

.close-preview-button span {
  font-size: 19px;
  font-weight: 400;
  line-height: 1;
}

.profile-shell {
  margin-inline: auto;
  padding: clamp(18px, 4vw, 42px);
}

.profile-heading {
  display: flex;
  align-items: center;
  gap: 18px;
  padding: 8px 4px 28px;
}

.profile-avatar {
  display: grid;
  place-items: center;
  width: 64px;
  height: 64px;
  flex: 0 0 auto;
  box-sizing: border-box;
  border: 1px solid var(--color-border);
  border-radius: 20px;
  color: var(--color-muted);
  background: transparent;
  box-shadow: none;
}

.profile-heading h1 {
  margin: 0;
  color: var(--color-heading);
  font-size: clamp(25px, 4vw, 34px);
}

.profile-intro,
.section-description {
  margin: 6px 0 0;
  color: var(--color-muted);
  line-height: 1.55;
}

.section-content {
  width: 100%;
  margin: 0;
  padding: clamp(20px, 4vw, 32px);
  border: 1px solid var(--color-border);
  border-top: 0;
  border-radius: 0 0 18px 18px;
  background: var(--color-surface);
  box-shadow: var(--shadow-soft);
}

.panel-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 22px;
}

.panel-heading h2 {
  margin: 0;
  color: var(--color-heading);
  font-size: 23px;
}

.status-pill,
.entry-status {
  display: inline-flex;
  align-items: center;
  width: fit-content;
  padding: 6px 10px;
  border-radius: var(--radius-full);
  font-size: 12px;
  font-weight: 700;
}

.status-pill.verified {
  color: #16834b;
  background: #22c55e24;
}

.entry-status.approved {
  color: #2f855a;
  background: #35a66c1c;
}

.status-pill.unverified {
  color: #c62828;
  background: #ef444426;
}

.entry-status.pending {
  color: #a86b10;
  background: #e9a3291f;
}

.data-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.data-card {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 7px;
  min-height: 90px;
  padding: 17px;
  border: 1px solid var(--color-border);
  border-radius: 13px;
  background: var(--color-background-soft);
}

.data-label {
  color: var(--color-muted);
  font-size: 12px;
  font-weight: 650;
}

.data-card strong {
  color: var(--color-heading);
  overflow-wrap: anywhere;
}

.data-card>span:last-child {
  color: var(--color-muted);
  font-size: 13px;
}

.account-data-card {
  gap: 0;
  min-height: 0;
  padding: 22px;
}

.account-columns {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 24px;
  width: 100%;
  box-sizing: border-box;
}

.account-editable-column,
.account-readonly-column {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 18px;
  min-width: 0;
}

.account-readonly-column {
  padding-left: 24px;
  border-left: 1px solid var(--color-border);
}

.account-editable-column label {
  display: flex;
  flex-direction: column;
  gap: 7px;
  min-width: 0;
}

.profile-photo-label {
  display: flex;
  align-items: center;
  gap: 6px;
}

.profile-photo-help {
  display: inline-grid;
  width: 20px;
  height: 20px;
  padding: 0;
  place-items: center;
  border: 0;
  background: transparent;
  cursor: pointer;
}

.profile-photo-help img {
  display: block;
  width: 16px;
  height: 16px;
}

.account-editable-column .login-input {
  width: 100%;
  box-sizing: border-box;
  margin: 0;
}

.account-editable-column .login-input:disabled {
  opacity: 0.72;
  cursor: not-allowed;
}

.account-status-row {
  display: flex;
  flex-direction: column;
  flex-wrap: wrap;
  gap: 10px;
}

.account-data-card .moderator-card {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 7px;
  padding-top: 18px;
  border-top: 1px solid var(--color-border);
}

.profile-avatar img {
  width: 100%;
  height: 100%;
  border-radius: inherit;
  object-fit: cover;
}

.profile-avatar>svg {
  width: 70%;
  height: 70%;
}

.profile-save-row {
  display: flex;
  justify-content: flex-end;
}

.profile-data form>.profile-save-row .primary-action {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
}

.profile-data form>.profile-save-row .primary-action:disabled {
  opacity: 0.6;
  cursor: wait;
}

.profile-settings {
  margin-top: 24px;
}

.profile-settings h3 {
  margin: 0 0 12px;
  color: var(--color-heading);
  font-size: 18px;
}

.profile-settings-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  align-items: stretch;
  gap: 12px;
}

.settings-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  min-height: 90px;
  padding: 18px;
  border: 1px solid var(--color-border);
  border-radius: 14px;
  background: var(--color-background-soft);
}

.settings-card>div {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 7px;
}

.settings-preferences {
  display: block;
}

.verified-text {
  color: var(--success-tone) !important;
}

.text-action {
  padding: 0;
  border: 0;
  color: var(--color-link);
  background: transparent;
  font: inherit;
  font-size: 12px;
  cursor: pointer;
}

.profile-footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 16px;
  margin-top: 20px;
  padding-top: 20px;
  border-top: 1px solid var(--color-border);
  color: var(--color-muted);
  font-size: 14px;
}

.logout-button,
.primary-action {
  padding: 10px 16px;
  border: 0;
  border-radius: 10px;
  color: #fff;
  background: #bd4852;
  font: inherit;
  font-weight: 700;
  cursor: pointer;
  transition: 0.18s ease;
}

.logout-button:hover {
  background: #a63943;
  transform: translateY(-1px);
}

.password-content {
  max-width: none;
}

.password-fields {
  width: 50%;
}

.password-fields>label {
  display: flex;
  flex-direction: column;
  gap: 7px;
  margin-top: 17px;
  color: var(--color-heading);
  font-size: 14px;
  font-weight: 650;
}

.password-fields .login-input {
  width: 100%;
  box-sizing: border-box;
  margin: 0;
}

.primary-action {
  margin-top: 22px;
  background: var(--vt-c-indigo);
}

.primary-action:hover {
  background: var(--vt-c-indigo-dark);
}

.stats-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
  margin-bottom: 30px;
}

.stat-card {
  display: flex;
  flex-direction: column;
  gap: 7px;
  padding: 18px;
  border: 1px solid var(--color-border);
  border-radius: 14px;
  background: var(--color-background-soft);
}

.stat-card span {
  color: var(--color-muted);
  font-size: 13px;
  font-weight: 650;
}

.stat-card strong {
  color: var(--color-heading);
  font-size: 30px;
  line-height: 1;
}

.stat-card small {
  color: var(--color-muted);
  font-size: 12px;
}

.total-stat {
  background: linear-gradient(140deg,
      var(--color-background-soft),
      var(--navbar-tab-background-color-selected));
}

.listing-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 12px;
}

.listing-header>div {
  display: flex;
  align-items: baseline;
  gap: 10px;
}

.listing-header h3 {
  margin: 0;
  color: var(--color-heading);
  font-size: 18px;
}

.listing-header span {
  color: var(--color-muted);
  font-size: 13px;
}

.entries-list {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 18px;
  padding-top: 20px;
}

.entry-wrapper {
  position: relative;
  padding-top: 14px;
}

.entry-status {
  position: absolute;
  z-index: 1;
  top: 0;
  right: 7px;
  padding: 4px 8px;
  box-shadow: 0 2px 8px #0002;
}

.empty-state {
  padding: 30px 16px;
  color: var(--color-muted);
  text-align: center;
}

@media (max-width: 560px) {
  .profile-shell {
    padding: 14px;
  }

  .profile-heading {
    align-items: flex-start;
    gap: 12px;
  }

  .profile-avatar {
    width: 48px;
    height: 48px;
    border-radius: 15px;
  }

  .data-grid,
  .account-columns,
  .stats-grid {
    grid-template-columns: 1fr;
  }

  .account-readonly-column {
    padding: 18px 0 0;
    border-top: 1px solid var(--color-border);
    border-left: 0;
  }

  .settings-card {
    align-items: flex-start;
    flex-direction: column;
  }

  .profile-settings-grid {
    grid-template-columns: 1fr;
  }

  .settings-preferences {
    align-items: stretch;
  }

  .panel-heading {
    align-items: flex-start;
    flex-direction: column;
  }

  .profile-footer {
    align-items: flex-start;
    flex-direction: column;
  }

  .password-fields {
    width: 100%;
  }
}
</style>
