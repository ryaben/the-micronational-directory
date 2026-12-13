<script setup>
import { computed } from 'vue'
import DirectoryEntry from '../components/directory/DirectoryEntry.vue'
import OrganizationEntry from '../components/organizations/OrganizationEntry.vue'
import LimitedDirectoryCard from '../components/directory/LimitedDirectoryCard.vue'
import NewEntryForm from '../components/forms/NewEntryForm.vue'
import AppModal from '../components/shared/AppModal.vue'
import ModerationToolWorkspace from '../components/moderation/ModerationToolWorkspace.vue'
import LoadingSpinner from '../components/icons/LoadingSpinner.vue'
import store from '../store'
import { useDirectoryData } from '../composables/useDirectoryData.js'
import { theme } from '../composables/userSettings.js'
import { notify } from '@kyvg/vue3-notification'
import {
  fetchGitHubIssues,
  sendModerationEmail,
  convertIssueToEntry,
  parseIssueBody,
  addIssueLabel,
  closeIssue,
  addIssueComment,
  fetchRepoFile,
  updateRepoFile,
  updateGitHubIssueEntry,
  createRepoFile,
  importExternalImage,
  extractBase64Image,
  extractFileMetadata,
  getPublicAssetPath,
  stableStringify
} from '../utils/githubFunctions.js'
import { organizationMembershipAliases, syncOrganizationMemberships } from '../utils/organizationMembers.js'
import { sanitizeHistoricalProjectEntries } from '../utils/entryLineagePayloads.js'

const { micronationsDirectory, organizationsDirectory, visibleOrganizations, userIsModerator } = useDirectoryData()
const authReady = computed(() => store.getters.authReady)
const findPublishedEntry = (entry) => {
  if (!entry?.isEdit) return null
  const directory = entry.entryType === 'micronation' ? micronationsDirectory.value : organizationsDirectory.value
  const targetId = entry.editTargetId || entry.directoryEntryId
  if (targetId == null) return null
  return directory.find((published) => String(published.id) === String(targetId)) || null
}
</script>

<template>
  <section class="site-section site-section--flush site-section--flat-top">
    <div v-if="!authReady" class="loading-message loading-message--with-spinner" role="status" aria-live="polite">
      <LoadingSpinner :label="$t('moderation.checkingAccess')" />
      <span>{{ $t('moderation.checkingAccess') }}</span>
    </div>
    <ModerationToolWorkspace v-else-if="userIsModerator">
      <template #description>
        <p class="workspace-description">{{ $t('moderation.description') }}</p>
      </template>
      <template #summary>
        <strong>{{
          micronationsModerationDirectory.length + organizationsModerationDirectory.length
        }}</strong>
        <span class="summary-label">{{ $t('moderation.waitingForReview') }}</span>
      </template>

      <template #main>
        <div id="moderationMicronationsContainer">
          <div v-if="loadingIssues" class="loading-message loading-message--with-spinner" role="status" aria-live="polite">
            <LoadingSpinner :label="$t('moderation.loadingPending')" />
            <span>{{ $t('moderation.loadingPending') }}</span>
          </div>
          <div
            v-else-if="
              githubIssues.length === 0 ||
              (micronationsModerationDirectory.length === 0 &&
                organizationsModerationDirectory.length === 0)
            "
            class="loading-message"
          >
            {{ $t('moderation.noPending') }}
          </div>
          <div
            v-else
            class="micronations-list"
            id="moderationMicronations"
            ref="micronationsListModeration"
            :key="componentKey"
            :class="{ 'fixed-height': fixedHeight, 'moderation-action-running': moderationAction }"
          >
            <template v-for="item in micronationsModerationDirectory" :key="item.id">
            <LimitedDirectoryCard
              v-if="item.limited"
              entry-type="micronation"
              :entry="item"
              :width="entryWidth"
              :expandable="true"
              :inline-profile-preview="true"
              :moderation-label="item.isEdit ? 'Edit' : 'New'"
              @open-profile="openEntryProfile(item, 'Micronation', findPublishedEntry(item)?.location)"
              @click="selectEntry(item, 'Micronation')"
            />
            <DirectoryEntry
              v-else
              :width="entryWidth"
              :flag-height="entryWidth * 0.6"
              :view-mode="'micronations'"
              :micronations-directory="micronationsDirectory"
              :organizations-directory="organizationsDirectory"
              :visible-organizations="visibleOrganizations"
              :inline-profile-preview="true"
              :show-favorite="false"
              :moderation-label="item.isEdit ? 'Edit' : 'New'"
              :info="{
                id: item.id,
                directoryEntryId: item.directoryEntryId,
                editTargetId: item.editTargetId,
                name: item.name,
                flag: item.flag,
                motto: item.motto,
                type: item.type,
                languages: item.languages,
                capital: item.capital,
                currency: item.currency,
                foundationDate: item.foundationDate,
                location: item.location,
                memberships: item.memberships,
                constituentOf: item.constituentOf,
                contactInfo: item.contactInfo,
                websites: item.websites,
                author: item.author,
                approved: item.approved,
                periods: item.periods,
                historicalLineage: item.historicalLineage,
                creationDate: item.creationDate
              }"
              @open-profile="openEntryProfile(item, 'Micronation', findPublishedEntry(item)?.location)"
              @click="selectEntry(item, 'Micronation')"
            />
            </template>
            <template v-for="item in organizationsModerationDirectory" :key="item.id">
            <LimitedDirectoryCard
              v-if="item.limited"
              entry-type="organization"
              :entry="item"
              :width="entryWidth"
              :expandable="true"
              :inline-profile-preview="true"
              :moderation-label="item.isEdit ? 'Edit' : 'New'"
              @open-profile="openEntryProfile(item, 'Organization', findPublishedEntry(item)?.location)"
              @click="selectEntry(item, 'Organization')"
            />
            <OrganizationEntry
              v-else
              :width="entryWidth"
              :flag-height="entryWidth * 0.6"
              :micronations-directory="micronationsDirectory"
              :inline-profile-preview="true"
              :show-favorite="false"
              :moderation-label="item.isEdit ? 'Edit' : 'New'"
              :info="{
                id: item.id,
                directoryEntryId: item.directoryEntryId,
                editTargetId: item.editTargetId,
                name: {
                  main: item.name.main,
                  mainAlt: item.name.mainAlt
                },
                logo: item.logo,
                motto: item.motto,
                languages: item.languages,
                foundationDate: item.foundationDate,
                contactInfo: item.contactInfo,
                websites: item.websites,
                author: item.author,
                approved: item.approved,
                periods: item.periods,
                historicalLineage: item.historicalLineage,
                creationDate: item.creationDate
              }"
              @open-profile="openEntryProfile(item, 'Organization', findPublishedEntry(item)?.location)"
              @click="selectEntry(item, 'Organization')"
            />
            </template>
          </div>
          <AppModal
            size="wide"
            :near-fullscreen="true"
            :scroll-content="true"
            :open="Boolean(selectedProfileEntry)"
            :eyebrow="selectedProfileEntry ? $t('moderation.submissionNumber', { number: selectedProfileEntry.issueNumber }) : ''"
            :title="selectedProfileEntry ? $t(selectedProfileEntry.isEdit ? 'moderation.proposedEdits' : 'moderation.submissionDetails') : ''"
            :aria-label="selectedProfileEntry ? $t('moderation.fullProfileFor', { name: selectedProfileEntry.name.main }) : ''"
            :close-disabled="savingProfile || profileImageProcessing"
            :close-on-outside="false"
            @close="closeSelectedPreview"
          >
            <template #actions>
              <a
                v-if="selectedProfileEntry?.githubUrl"
                class="details-heading-link"
                :href="selectedProfileEntry.githubUrl"
                target="_blank"
                rel="noopener noreferrer"
              >{{ $t('moderation.openIssue') }} ↗</a>
            </template>
                <p v-if="selectedProfileEntry.isEdit" class="edit-difference-legend">
                  <span class="edit-difference-legend-highlight">{{ $t('moderation.highlightedFields') }}</span>
                  {{ $t('moderation.differFromPublished') }}
                </p>
                <section v-if="selectedProfileEntry.historicalProject?.entries?.length > 1" class="historical-project-review">
                  <h3>{{ $t('newEntry.modeProject') }} · {{ selectedProfileEntry.historicalProject.entries.length }} {{ $t('moderation.projectEntries') }}</h3>
                  <p>{{ $t('moderation.projectReviewNote') }}</p>
                  <div class="historical-project-review-entries">
                    <div v-for="projectEntry in projectReviewEntries" :key="projectEntry.id" class="historical-project-review-entry">
                      <DirectoryEntry
                        v-if="selectedProfileEntry.entryType === 'micronation'"
                        :width="entryWidth" :flag-height="entryWidth * 0.6" :micronations-directory="projectMicronationsDirectory"
                        :organizations-directory="projectOrganizationsDirectory" :visible-organizations="visibleOrganizations"
                        :show-favorite="false" :inline-profile-preview="true"
                        :info="projectEntry"
                      />
                      <OrganizationEntry
                        v-else :width="entryWidth" :flag-height="entryWidth * 0.6" :micronations-directory="projectMicronationsDirectory"
                        :show-favorite="false" :inline-profile-preview="true" :info="projectEntry"
                      />
                    </div>
                  </div>
                </section>
                <NewEntryForm
                  v-if="profileDraft && moderationFormDraft"
                  :key="selectedProfileEntry.issueNumber"
                  :entry-type="selectedProfileEntry.entryType"
                  :directory-data="
                    selectedProfileEntry.entryType === 'micronation'
                      ? micronationsDirectory
                      : organizationsDirectory
                  "
                  :micronations-directory="projectMicronationsDirectory"
                  :organizations-directory="projectOrganizationsDirectory"
                  :form-placeholders="moderationFormDraft"
                  :initial-entry="profileDraft"
                  :edit-target-id="selectedProfileEntry.editTargetId || selectedProfileEntry.directoryEntryId || ''"
                  :limited="selectedProfileEntry.limited"
                  :submitted-entry="profileSubmissionDraft"
                  :published-entry="findPublishedEntry(selectedProfileEntry)"
                  :initial-image-mode="profileImageMode"
                  :theme="theme"
                  :is-moderation-editor="true"
                  :saving="savingProfile"
                  :image-processing="profileImageProcessing"
                  @save-corrections="saveProfileEdits"
                  @edit-image-change="updateProfileImage"
                  @image-error="notifyProfileImageError"
                  @image-processing="profileImageProcessing = $event"
                />
          </AppModal>
        </div>
      </template>

      <template #support>
        <div class="moderation-buttons">
          <header class="selection-header" :class="{ 'is-empty': !selectedEntry }">
            <div class="selection-header-topline">
              <div class="selection-label-group">
                <span class="selection-kicker">{{ $t('moderation.submissionReview') }}</span>
                <span v-if="selectedEntry" class="selection-kind" :class="selectedEntry.isEdit ? 'is-edit' : 'is-new'">
                  {{ $t(selectedEntry.isEdit ? 'moderation.edit' : 'moderation.new') }}
                </span>
              </div>
            </div>
            <h3 class="selected-entry-name">{{ selectedEntry ? selectedEntryName : $t('moderation.noneSelected') }}</h3>
            <div class="selection-meta">
              <div class="selection-meta-item">
                <span>{{ $t('moderation.type') }}</span>
                <strong>{{ selectedEntryType === 'Micronation' ? $t('moderation.micronation') : selectedEntryType === 'Organization' ? $t('moderation.organization') : '—' }}</strong>
              </div>
              <div class="selection-meta-item">
                <span>{{ $t('moderation.author') }}</span>
                <strong>{{ selectedEntryAuthor || '—' }}</strong>
              </div>
              <div class="selection-meta-item selection-meta-item--date">
                <span>{{ $t('moderation.created') }}</span>
                <strong>{{ formatSubmissionDate(selectedEntry?.createdAt) || '—' }}</strong>
              </div>
              <div class="selection-meta-item">
                <span>{{ $t('moderation.issue') }}</span>
                <strong>
                  <a
                    v-if="selectedEntry?.issueNumber && selectedEntry?.githubUrl"
                    :href="selectedEntry.githubUrl"
                    target="_blank"
                    rel="noopener noreferrer"
                    >#{{ selectedEntry.issueNumber }}</a
                  >
                  <template v-else>{{
                    selectedEntry?.issueNumber ? `#${selectedEntry.issueNumber}` : '—'
                  }}</template>
                </strong>
              </div>
            </div>
          </header>

          <section v-if="selectedEntry" class="ai-review-card" aria-labelledby="ai-review-title">
            <div class="ai-review-heading">
              <h4 id="ai-review-title">{{ $t('moderation.aiReview') }}</h4>
              <span>{{ $t('moderation.notFinal') }}</span>
            </div>
            <template v-if="selectedEntry.aiReview">
              <p v-if="selectedEntry.aiReview.summary" class="ai-review-summary">
                {{ selectedEntry.aiReview.summary }}
              </p>
              <ul v-if="selectedEntry.aiReview.checks?.length" class="ai-review-checks">
                <li
                  v-for="(check, index) in selectedEntry.aiReview.checks"
                  :key="`${check.criterion}-${index}`"
                  :class="`is-${check.status || 'uncertain'}`"
                >
                  <details class="ai-review-check">
                    <summary>
                      <span class="ai-review-indicator" :class="`is-${check.status || 'uncertain'}`" aria-hidden="true">
                        {{ check.status === 'pass' ? '✓' : check.status === 'fail' ? '×' : '?' }}
                      </span>
                      <span class="ai-review-status" :class="`is-${check.status || 'uncertain'}`">
                        {{ $t(`moderation.status.${check.status || 'uncertain'}`) }}
                      </span>
                      <strong>{{ check.criterion }}</strong>
                    </summary>
                    <p v-if="check.reason" class="ai-review-reason">{{ check.reason }}</p>
                  </details>
                </li>
              </ul>
              <p class="ai-review-triage">
                {{ $t('moderation.triage') }} <strong>{{ $t(`moderation.verdict.${selectedEntry.aiReview.verdict || 'needs_review'}`) }}</strong>
              </p>
            </template>
            <p v-else class="ai-review-summary">
              {{ $t('moderation.noAiReview') }}
            </p>
          </section>

          <div class="moderation-actions">
            <textarea
              class="login-input"
              v-model="rejectionReason"
              rows="6"
              :placeholder="$t('moderation.decisionNotePlaceholder')"
            ></textarea>
            <button
              id="entrySendEmail"
              class="login-button login-button--primary"
              :disabled="selectedEntry === undefined || !authorEmail(selectedEntry.author) || moderationAction !== null"
              @click="sendIssueEmail(selectedEntry)"
            >
              <LoadingSpinner
                v-if="moderationAction === 'email'"
                class="action-spinner"
                :label="$t('moderation.sendingEmail')"
                :size="16"
              />
              {{ moderationAction === 'email' ? $t('moderation.sendingEmail') : $t('moderation.sendEmail') }}
            </button>
            <button
              id="entryReject"
              class="login-button login-button--danger"
              :disabled="selectedEntry === undefined || moderationAction !== null"
              @click="entryReject(selectedEntry)"
            >
              <LoadingSpinner
                v-if="moderationAction === 'reject'"
                class="action-spinner"
                :label="$t('moderation.rejecting')"
                :size="16"
              />
              {{ moderationAction === 'reject' ? $t('moderation.rejecting') : $t('moderation.reject') }}
            </button>
            <button
              id="entryApprove"
              class="login-button login-button--success"
              :disabled="selectedEntry === undefined || moderationAction !== null"
              @click="entryApprove(selectedEntry)"
            >
              <LoadingSpinner
                v-if="moderationAction === 'approve'"
                class="action-spinner"
                :label="$t('moderation.approving')"
                :size="16"
              />
              {{ moderationAction === 'approve' ? $t('moderation.approving') : $t('moderation.approve') }}
            </button>
          </div>
        </div>
      </template>
    </ModerationToolWorkspace>
    <div
      id="notEnoughPrivileges"
      v-else-if="micronationsDirectory.length !== 0"
    >
      {{ $t('moderation.noPrivileges') }}
    </div>
  </section>
</template>

<script>
import { formatDate, dateFormats } from '../i18n.js'
import { language } from '../composables/userSettings.js'
import { repoFileExists } from '../utils/githubFunctions.js'
import { projectCurrentStage, removeProjectedStageFields, setCurrentStageField } from '../utils/entryCurrentStage.js'

export default {
  components: {
    OrganizationEntry,
    DirectoryEntry
  },
  data() {
    return {
      componentKey: 0,
      entryWidth: 180,
      fixedHeight: false,
      selectedEntry: undefined,
      selectedProfileEntry: undefined,
      savingProfile: false,
      profileDraft: null,
      moderationFormDraft: null,
      profileSubmissionDraft: null,
      profileImageMode: 'url',
      profileMediaDraft: null,
      profileImageProcessing: false,
      selectedEntryName: '',
      selectedEntryAuthor: '',
      authorLookupRequest: 0,
      selectedEntryType: undefined,
      rejectionReason: '',
      moderationAction: null,
      githubIssues: [],
      loadingIssues: false
    }
  },
  computed: {
    projectReviewEntries() {
      const parent = this.selectedProfileEntry
      const entries = parent?.historicalProject?.entries || []
      // The primary entry's lineage is stored once at the top level; project
      // entries may omit their copy to keep the issue body small.
      return entries.map((entry) => {
        const resolved = entry?.historicalLineage
          ? entry
          : { ...entry, historicalLineage: parent?.historicalLineage }
        // Marked so lineage graph expansion never treats a sibling project
        // entry as an external sovereign/constituent parent.
        return { ...projectCurrentStage(resolved, entries), projectPreviewEntry: true }
      })
    },
    projectMicronationsDirectory() {
      const entries = this.projectReviewEntries
      const directory = Array.isArray(store.getters.micronations) ? store.getters.micronations : []
      return [...directory, ...entries.filter((entry) => entry.type || entry.flag)]
    },
    projectOrganizationsDirectory() {
      const entries = this.projectReviewEntries
      const directory = Array.isArray(store.getters.organizations) ? store.getters.organizations : []
      return [...directory, ...entries.filter((entry) => entry.logo && !entry.flag)]
    },
    issueDirectories() {
      return {
        micronations: store.getters.micronations || [],
        organizations: store.getters.organizations || []
      }
    },
    micronationsModerationDirectory() {
      return this.githubIssues
        .map((issue) => convertIssueToEntry(issue, this.issueDirectories))
        .filter((entry) => entry && entry.entryType === 'micronation' && !entry.approved)
        .map((entry) => {
          const rest = { ...entry }
          delete rest.issueBody
          return rest
        })
    },
    organizationsModerationDirectory() {
      return this.githubIssues
        .map((issue) => convertIssueToEntry(issue, this.issueDirectories))
        .filter((entry) => entry && entry.entryType === 'organization' && !entry.approved)
        .map((entry) => {
          const rest = { ...entry }
          delete rest.issueBody
          return rest
        })
    }
  },
  methods: {
    async disambiguatedMediaPath(path, entry) {
      if (!(await repoFileExists(path)).exists) return path

      const slash = path.lastIndexOf('/')
      const filename = path.slice(slash + 1)
      const dot = filename.lastIndexOf('.')
      const extension = dot >= 0 ? filename.slice(dot) : ''
      const base = dot >= 0 ? filename.slice(0, dot) : filename
      const suffix = String(entry?.name?.title || entry?.name?.mainAlt || 'entry')
        .normalize('NFKC')
        .replace(/[^\p{L}\p{N}._'&(), -]+/gu, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 60) || 'entry'
      let candidate = `${path.slice(0, slash + 1)}${base}-${suffix}${extension}`
      let duplicate = 2
      while ((await repoFileExists(candidate)).exists) {
        candidate = `${path.slice(0, slash + 1)}${base}-${suffix}-${duplicate}${extension}`
        duplicate += 1
      }
      return candidate
    },
    async firestoreStyleIdFromIssueNumber(issueNumber) {
      const namespace = '6ba7b8109dad11d180b400c04fd430c8'
      const namespaceBytes = new Uint8Array(
        namespace.match(/.{2}/g).map((byte) => Number.parseInt(byte, 16))
      )
      const issueBytes = new TextEncoder().encode(`tmd-entry:${issueNumber}`)
      const input = new Uint8Array(namespaceBytes.length + issueBytes.length)
      input.set(namespaceBytes)
      input.set(issueBytes, namespaceBytes.length)
      const digest = new Uint8Array(await crypto.subtle.digest('SHA-1', input))
      const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'
      return Array.from(digest, (byte) => alphabet[byte % 62]).join('')
    },
    findFullIssueEntry(item) {
      // Find the full entry data with issueBody from the original issues
      return this.githubIssues
        .map((issue) => convertIssueToEntry(issue, this.issueDirectories))
        .find((entry) => entry && entry.id === item.id)
    },
    sanitizeSubmissionDraft(draft) {
      if (draft?.historicalProject) {
        const sanitized = sanitizeHistoricalProjectEntries(
          draft.historicalProject,
          this.issueDirectories,
          draft.historicalLineage
        )
        if (sanitized) draft.historicalProject = sanitized
        else delete draft.historicalProject
      }
      return draft
    },
    authorUser(author) {
      const uid = typeof author === 'string' ? author : author?.uid || author?.id
      const storedUser = store.getters.users.find((record) => record.id === uid)
      if (storedUser) return { ...(typeof author === 'object' ? author : {}), ...storedUser }
      return author && typeof author === 'object' ? author : null
    },
    authorEmail(author) {
      return this.authorUser(author)?.email || ''
    },
    authorLabel(author) {
      const record = this.authorUser(author)
      if (!record) return typeof author === 'string' ? author : author?.email || ''
      const name = record.displayName || record.name || ''
      const email = record.email || ''
      if (name && email) return `${name} (${email})`
      return name || email || (typeof author === 'string' ? author : '')
    },
    resolveAuthorId(author) {
      if (typeof author === 'string' && author) return author
      if (author?.uid || author?.id) return author.uid || author.id
      const email = author?.email?.toLowerCase()
      const user = store.getters.users.find((record) =>
        (author?.uid && record.id === author.uid) || (author?.id && record.id === author.id) ||
        (email && record.email?.toLowerCase() === email)
      )
      if (!user) throw new Error(`Could not resolve contributor ${email || 'without an ID'} to a Firebase user.`)
      return user.id
    },
    async selectEntry(item, type) {
      if (this.moderationAction) return
      const selectedEntry = projectCurrentStage(this.findFullIssueEntry(item) || item)
      const requestId = ++this.authorLookupRequest
      this.selectedEntry = selectedEntry
      this.selectedEntryName = selectedEntry.name?.main || this.$t('moderation.selectedEntry')
      this.selectedEntryType = type

      const authorIds = [...new Set([
        selectedEntry.author,
        ...(selectedEntry.editHistory || []).map((edit) => edit.author)
      ].map((author) => typeof author === 'string' ? author : author?.uid || author?.id).filter(Boolean))]
      const cachedAuthor = this.authorUser(selectedEntry.author)
      this.selectedEntryAuthor = cachedAuthor?.displayName && cachedAuthor?.email
        ? this.authorLabel(selectedEntry.author)
        : (typeof selectedEntry.author === 'object' ? this.authorLabel(selectedEntry.author) : '')
      if (!authorIds.length) return

      try {
        await Promise.all([
          store.dispatch('getUsers', { ids: authorIds, includePrivate: true })
        ])
        if (requestId === this.authorLookupRequest && this.selectedEntry === selectedEntry) {
          this.selectedEntryAuthor = this.authorLabel(selectedEntry.author)
          this.forceRerender()
        }
      } catch (error) {
        console.error('Unable to load selected entry author details:', error)
      }
    },
    formatSubmissionDate(value) {
      return value ? formatDate(value, dateFormats.compact) : ''
    },
    openEntryProfile(item, type, publishedLocation = null) {
      if (this.moderationAction) return
      this.selectEntry(item, type)
      this.selectedProfileEntry = this.selectedEntry
      this.profileDraft = JSON.parse(JSON.stringify(this.selectedEntry))
      if (this.profileDraft.isEdit && this.profileDraft.entryType === 'micronation' && !this.profileDraft.location) {
        if (publishedLocation) this.profileDraft.location = { ...publishedLocation }
      }
      this.profileDraft.name ||= { main: '', mainAlt: '', title: '', titleAlt: '' }
      this.profileDraft.motto ||= ''
      this.profileDraft.type ||= []
      this.profileDraft.languages ||= []
      this.profileDraft.memberships ||= []
      this.profileDraft.contactInfo ||= []
      this.profileDraft.websites ||= []
      this.moderationFormDraft = {
        newEntryFlag: this.profileDraft.flag || this.profileDraft.logo || '',
        newEntryEnhancedFlag: this.profileDraft.flagEnhanced || this.profileDraft.logoEnhanced || '',
        newEntryName: this.profileDraft.name.main || '',
        newEntryNameAlt: this.profileDraft.name.mainAlt || '',
        newEntryAltNames:
          this.profileDraft.name.alt ||
          (this.profileDraft.name.mainAlt || this.profileDraft.name.titleAlt
            ? [
                {
                  main: this.profileDraft.name.mainAlt || '',
                  title: this.profileDraft.name.titleAlt || ''
                }
              ]
            : []),
        newEntryTitle: this.profileDraft.name.title || '',
        newEntryTitleAlt: this.profileDraft.name.titleAlt || '',
        newEntryTypePhysical: (this.profileDraft.type || []).includes('Physical'),
        newEntryTypeDigital: (this.profileDraft.type || []).includes('Digital'),
        newEntryTypeFictional: (this.profileDraft.type || []).includes('Fictional'),
        newEntryMotto: this.profileDraft.motto || '',
        newEntryCapital: this.profileDraft.capital || '',
        newEntryCurrency: this.profileDraft.currency || '',
        newEntryLanguages: [...this.profileDraft.languages],
        newEntryMemberships: [...this.profileDraft.memberships],
        newEntryEmails: [...this.profileDraft.contactInfo],
        newEntryWebsites: [...this.profileDraft.websites]
      }
      this.profileSubmissionDraft = this.sanitizeSubmissionDraft(
        parseIssueBody(this.selectedEntry?.issueBody)
      )
      if (publishedLocation && !this.profileSubmissionDraft?.location) {
        this.profileSubmissionDraft.location = { ...publishedLocation }
      }
      this.profileImageMode = extractFileMetadata(this.selectedEntry?.issueBody) ? 'file' : 'url'
      this.profileMediaDraft = null
    },
    closeSelectedPreview() {
      if (this.savingProfile || this.profileImageProcessing) return
      this.selectedProfileEntry = undefined
      this.profileDraft = null
      this.moderationFormDraft = null
      this.profileSubmissionDraft = null
      this.profileMediaDraft = null
    },
    async saveProfileEdits(formData) {
      if (!this.profileDraft || !formData || this.savingProfile || this.profileImageProcessing)
        return
      const currentStageName = projectCurrentStage(formData)?.name?.main
      if (!currentStageName?.trim()) {
        notify({
          title: this.$t('moderation.notifications.cannotSaveTitle'),
          text: this.$t('moderation.notifications.nameRequired'),
          type: 'error'
        })
        return
      }

      this.savingProfile = true
      try {
        if (!this.profileSubmissionDraft) {
          throw new Error(this.$t('moderation.errors.originalSubmissionMissing'))
        }
        const updatedData = JSON.parse(JSON.stringify(this.profileSubmissionDraft))
        Object.assign(updatedData, formData)
        if (updatedData.historicalLineage?.version === 2) delete updatedData.periods
        if (!updatedData.historicalProject) delete updatedData.historicalProject
        const imageField = this.selectedProfileEntry.entryType === 'micronation' ? 'flag' : 'logo'
        if (this.profileMediaDraft?.mode === 'upload') {
          updatedData[imageField] = this.profileMediaDraft.path
        } else if (this.profileMediaDraft?.mode === 'url') {
          updatedData[imageField] = this.profileMediaDraft.url
        }

        const entryType = this.selectedProfileEntry.entryType
        const updatedIssue = await updateGitHubIssueEntry(
          this.selectedProfileEntry.issueNumber,
          this.selectedProfileEntry.issueBody,
          updatedData,
          entryType,
          this.profileMediaDraft
        )
        this.githubIssues = this.githubIssues.map((issue) =>
          issue.number === updatedIssue.number ? updatedIssue : issue
        )
        const updatedEntry = projectCurrentStage(convertIssueToEntry(updatedIssue, this.issueDirectories))
        this.selectedEntry = updatedEntry
        this.selectedProfileEntry = updatedEntry
        this.selectedEntryName = updatedEntry.name.main
        this.profileDraft = JSON.parse(JSON.stringify(updatedEntry))
        this.profileSubmissionDraft = this.sanitizeSubmissionDraft(parseIssueBody(updatedIssue.body))
        this.profileImageMode = extractFileMetadata(updatedIssue.body) ? 'file' : 'url'
        this.profileMediaDraft = null
        notify({
          title: this.$t('moderation.notifications.updatedTitle'),
          text: this.$t('moderation.notifications.updatedText'),
          type: 'success'
        })
      } catch (error) {
        notify({
          title: this.$t('moderation.notifications.updateFailedTitle'),
          text: error.message || String(error),
          type: 'error'
        })
      } finally {
        this.savingProfile = false
      }
    },
    updateProfileImage(change) {
      this.profileMediaDraft = change
    },
    notifyProfileImageError(message) {
      notify({ title: this.$t('moderation.notifications.imageFailedTitle'), text: message, type: 'error' })
    },
    async fetchPendingIssues() {
      this.loadingIssues = true
      try {
        const issues = await fetchGitHubIssues(['new-entry', 'edit-entry', 'review-required'])
        this.githubIssues = issues
        const authorIds = [...new Set(issues
          .map((issue) => convertIssueToEntry(issue, this.issueDirectories)?.author)
          .map((author) => typeof author === 'string' ? author : author?.uid || author?.id)
          .filter(Boolean))]
        if (authorIds.length && store.getters.user?.isModerator === true) {
          await store.dispatch('getUsers', { ids: authorIds, includePrivate: true })
        }
        this.forceRerender()
      } catch (error) {
        console.error('Error fetching GitHub issues:', error)
        notify({
          title: this.$t('moderation.notifications.loadFailedTitle'),
          text: this.$t('moderation.notifications.loadFailedText'),
          type: 'error'
        })
      } finally {
        this.loadingIssues = false
      }
    },
    async entryReject(entry) {
      if (
        !entry ||
        this.moderationAction ||
        !window.confirm(this.$t('moderation.confirmReject', {
          name: entry.name?.main || this.selectedEntryName
        }))
      ) {
        return
      }

      this.moderationAction = 'reject'
      const that = this

      try {
        // Add rejection comment to the GitHub issue
        const localeMarker = `<!-- TMD_EMAIL_LOCALE:${language.value === 'es' ? 'es' : 'en'} -->`
        const comment = `${localeMarker}\n\n**Entry Rejected**\n\n${
          that.rejectionReason ? `Reason: ${that.rejectionReason}` : 'No reason provided.'
        }\n\nThe entry was rejected by a moderator.`
        await addIssueComment(entry.issueNumber, comment)

        // Add 'rejected' label and close the issue
        await addIssueLabel(entry.issueNumber, 'rejected')
        await closeIssue(entry.issueNumber)
        await this.sendDecisionEmail(entry.issueNumber, 'rejected')

        // Remove from local list
        this.githubIssues = this.githubIssues.filter((issue) => issue.id !== entry.id)
        this.forceRerender()
        this.selectedEntry = undefined
        this.selectedProfileEntry = undefined
        this.selectedEntryName = ''
        this.selectedEntryAuthor = ''
        this.selectedEntryType = undefined
        this.rejectionReason = ''

        notify({
          title: this.$t('moderation.notifications.decisionTitle'),
          text: this.$t('moderation.notifications.rejectSuccess'),
          type: 'warning'
        })
      } catch (error) {
        console.error('Error rejecting entry:', error)
        notify({
          title: this.$t('moderation.notifications.decisionFailedTitle'),
          text: error.message || error,
          type: 'error'
        })
      } finally {
        this.moderationAction = null
      }
    },
    async sendIssueEmail(entry) {
      if (!entry || !entry.issueNumber || !this.authorEmail(entry.author) || this.moderationAction) return

      this.moderationAction = 'email'
      try {
        const emailNote = this.rejectionReason.trim()
        const localeMarker = `<!-- TMD_EMAIL_LOCALE:${language.value === 'es' ? 'es' : 'en'} -->`
        const emailComment = [localeMarker, emailNote].filter(Boolean).join('\n\n')
        await addIssueComment(entry.issueNumber, emailComment)
        await sendModerationEmail(entry.issueNumber, 'manual')
        if (emailNote) this.rejectionReason = ''
        notify({
          title: this.$t('moderation.notifications.emailSentTitle'),
          text: this.$t('moderation.notifications.emailSentText'),
          type: 'success'
        })
      } catch (error) {
        console.error('Error requesting moderation email:', error)
        notify({
          title: this.$t('moderation.notifications.emailRequestFailedTitle'),
          text: error.message || error,
          type: 'error'
        })
      } finally {
        this.moderationAction = null
      }
    },
    async entryApprove(entry) {
      if (
        !entry ||
        this.moderationAction ||
        !window.confirm(this.$t('moderation.confirmApprove', {
          name: entry.name?.main || this.selectedEntryName
        }))
      ) {
        return
      }

      this.moderationAction = 'approve'
      const that = this
      const isMicronation = entry.entryType
        ? entry.entryType === 'micronation'
        : this.selectedEntryType === 'Micronation'

      try {
        // Determine entry type and file paths
        const jsonFilePath = isMicronation
          ? 'public/micronations.json'
          : 'public/organizations.json'
        const entryTypeName = isMicronation ? 'micronation' : 'organization'

        // Fetch the current JSON file
        const { content: currentData, sha: currentSha } = await fetchRepoFile(jsonFilePath)

        // Handle image file if present in the issue
        let base64Image = null
        let fileMetadata = null
        let enhancedBase64Image = null
        let enhancedFileMetadata = null
        if (entry.issueBody) {
          base64Image = extractBase64Image(entry.issueBody)
          fileMetadata = extractFileMetadata(entry.issueBody)
          enhancedBase64Image = extractBase64Image(entry.issueBody, true)
          enhancedFileMetadata = extractFileMetadata(entry.issueBody, true)
        }

        // Prepare the entry data for the JSON file
        const relatedProjectEntries = Array.isArray(entry.historicalProject?.entries)
          ? entry.historicalProject.entries
          : []
        const entryForJson = { ...entry }
        if (entryForJson.author) {
          entryForJson.author = this.resolveAuthorId(entryForJson.author)
        }
        if (Array.isArray(entryForJson.editHistory)) {
          entryForJson.editHistory = entryForJson.editHistory.map((edit) => {
            return { ...edit, author: this.resolveAuthorId(edit.author) }
          })
        }
        delete entryForJson.id
        entryForJson.id =
          entry.directoryEntryId ||
          entry.directoryId ||
          (await this.firestoreStyleIdFromIssueNumber(entry.issueNumber || entry.id))
        delete entryForJson.directoryEntryId
        delete entryForJson.directoryId
        delete entryForJson.editTargetId
        delete entryForJson.issueNumber
        delete entryForJson.githubUrl
        delete entryForJson.issueBody
        delete entryForJson.entryType
        delete entryForJson.flagFile
        delete entryForJson.flagEnhancedFile
        delete entryForJson.logoFile
        // AI triage belongs to the GitHub review issue, not the public directory data.
        delete entryForJson.aiReview
        // Organization member lists are applied to micronations.json on approval
        // and are not persisted on the organization entry itself.
        delete entryForJson.members
        delete entryForJson.historicalProject
        delete entryForJson.searchDisplay
        delete entryForJson.filterDisplay
        if (isMicronation && entryForJson.location) {
          const latitude = Number(entryForJson.location.latitude)
          const longitude = Number(entryForJson.location.longitude)
          if (Number.isFinite(latitude) && Number.isFinite(longitude)) {
            entryForJson.location = { latitude, longitude }
          }
        }
        delete entryForJson.approved
        const submittedAt = entry.createdAt ? new Date(entry.createdAt) : new Date()
        if (Number.isFinite(submittedAt.getTime())) {
          entryForJson.creationDate = { _seconds: Math.floor(submittedAt.getTime() / 1000) }
        }

        // Restore the original flag/logo path (not the data URL) for JSON file
        if (fileMetadata) {
          if (!base64Image) throw new Error(this.$t('moderation.errors.imageDataMissing'))
          fileMetadata.path = await this.disambiguatedMediaPath(fileMetadata.path, entryForJson)
          if (isMicronation) {
            setCurrentStageField(entryForJson, 'flag', getPublicAssetPath(fileMetadata.path), relatedProjectEntries)
          } else {
            setCurrentStageField(entryForJson, 'logo', getPublicAssetPath(fileMetadata.path), relatedProjectEntries)
          }
        }
        if (enhancedFileMetadata && isMicronation) {
          if (!enhancedBase64Image) throw new Error(this.$t('moderation.errors.imageDataMissing'))
          enhancedFileMetadata.path = await this.disambiguatedMediaPath(enhancedFileMetadata.path, entryForJson)
          setCurrentStageField(entryForJson, 'flagEnhanced', getPublicAssetPath(enhancedFileMetadata.path), relatedProjectEntries)
        }

        const formatStageLabel = (item, fallbackName, stageId) => {
          const rawName = typeof item?.name === 'string'
            ? item.name
            : [item?.name?.title, item?.name?.main].filter(Boolean).join(' ').trim() || item?.name?.mainAlt || ''
          const name = rawName || fallbackName || ''
          const id = item?.id || stageId || ''
          if (name && id) return `${name} (${id})`
          return name || id || 'unknown'
        }
        const importImageWithStageContext = async (url, name, stageLabel, field) => {
          try {
            return await importExternalImage(url, entryTypeName, name)
          } catch (error) {
            const message = error?.message || String(error)
            throw new Error(this.$t('moderation.errors.externalImageImportFailed', {
              message,
              stage: stageLabel,
              field,
              url
            }))
          }
        }

        const imageField = isMicronation ? 'flag' : 'logo'
        const mainStageLabel = formatStageLabel(
          entryForJson,
          entry.name?.main,
          entryForJson.historicalLineage?.currentId
        )
        const imageValue = String(entryForJson[imageField] || '').trim()
        if (!fileMetadata && /^https?:\/\//i.test(imageValue)) {
          const imported = await importImageWithStageContext(imageValue, entry.name.main, mainStageLabel, imageField)
          setCurrentStageField(entryForJson, imageField, getPublicAssetPath(imported.path), relatedProjectEntries)
        }
        const enhancedFlag = String(entryForJson.flagEnhanced || '').trim()
        if (isMicronation && /^https?:\/\//i.test(enhancedFlag)) {
          const imported = await importImageWithStageContext(
            enhancedFlag,
            `${entry.name.main}-enhanced`,
            mainStageLabel,
            'flagEnhanced'
          )
          setCurrentStageField(entryForJson, 'flagEnhanced', getPublicAssetPath(imported.path), relatedProjectEntries)
        }

        // Import external images referenced by historical periods, including
        // nested parallel-stage groups. Refs and inherited values are skipped.
        let periodImageIndex = 0
        const importPeriodImages = async (periods, { fallbackName = entry.name?.main, stageId = '' } = {}) => {
          for (const item of periods || []) {
            if (Array.isArray(item)) {
              await importPeriodImages(item, { fallbackName, stageId })
              continue
            }
            if (!item || typeof item !== 'object' || item.ref) continue
            const imageFields = isMicronation ? ['flag', 'flagEnhanced'] : ['logo']
            const stageLabel = formatStageLabel(item, fallbackName, stageId)
            for (const field of imageFields) {
              const value = String(item[field] || '').trim()
              if (!/^https?:\/\//i.test(value)) continue
              periodImageIndex += 1
              const safeName = `${entry.name?.main || 'entry'}-${item.id || stageId || 'period'}-${field}-${periodImageIndex}`
              const imported = await importImageWithStageContext(value, safeName, stageLabel, field)
              item[field] = getPublicAssetPath(imported.path)
            }
          }
        }
        await importPeriodImages(entryForJson.periods)
        for (const stage of entryForJson.historicalLineage?.stages || []) {
          await importPeriodImages([stage?.period], { stageId: stage?.id })
        }

        // Match the JSON representation GitHub will store, excluding undefined fields.
        const persistedEntry = JSON.parse(JSON.stringify(removeProjectedStageFields(entryForJson)))
        const integratedEntryIds = new Set(
          (persistedEntry.historicalLineage?.stages || [])
            .map((stage) => String(stage?.period?.sourceEntryId || ''))
            .filter(Boolean)
        )
        for (const stage of persistedEntry.historicalLineage?.stages || []) {
          if (stage?.period) delete stage.period.sourceEntryId
        }
        // Keep approval retries idempotent: replace exact copies of this entry
        // instead of publishing another duplicate.
        const projectEntries = Array.isArray(entry.historicalProject?.entries) ? entry.historicalProject.entries : []
        for (const projectEntry of projectEntries) {
          for (const stage of projectEntry.historicalLineage?.stages || []) {
            const sourceEntryId = String(stage?.period?.sourceEntryId || '')
            if (sourceEntryId) integratedEntryIds.add(sourceEntryId)
            if (stage?.period) delete stage.period.sourceEntryId
          }
        }
        const entriesToPublish = [persistedEntry]
        const primaryProjectId = String(entry.historicalProject?.primaryEntryId || '')
        for (const projectEntry of projectEntries) {
          if (
            String(projectEntry.id) === String(persistedEntry.id) ||
            (primaryProjectId && String(projectEntry.id) === primaryProjectId)
          ) continue
          const secondary = { ...projectEntry }
          delete secondary.approved
          delete secondary.directoryId
          delete secondary.editTargetId
          delete secondary.directoryEntryId
          delete secondary.members
          secondary.author = this.resolveAuthorId(secondary.author || entry.author)
          secondary.creationDate = entry.createdAt
            ? { _seconds: Math.floor(new Date(entry.createdAt).getTime() / 1000) }
            : persistedEntry.creationDate
          const secondaryImage = String(secondary[imageField] || '').trim()
          const secondaryStageLabel = formatStageLabel(
            secondary,
            secondary.name?.main || 'project-entry',
            secondary.historicalLineage?.currentId
          )
          if (/^https?:\/\//i.test(secondaryImage)) {
            const imported = await importImageWithStageContext(
              secondaryImage,
              secondary.name?.main || 'project-entry',
              secondaryStageLabel,
              imageField
            )
            secondary[imageField] = getPublicAssetPath(imported.path)
          }
          await importPeriodImages(secondary.periods, { fallbackName: secondary.name?.main })
          for (const stage of secondary.historicalLineage?.stages || []) {
            await importPeriodImages([stage?.period], { fallbackName: secondary.name?.main, stageId: stage?.id })
          }
          entriesToPublish.push(JSON.parse(JSON.stringify(secondary)))
        }

        let updatedData
        if (entry.isEdit) {
          const targetId = entry.editTargetId || entry.directoryEntryId
          const targetIndex = currentData.findIndex((item) => String(item.id) === String(targetId))
          if (targetIndex < 0) throw new Error(this.$t('moderation.errors.directoryEntryMissing', { id: targetId }))
          const publishedEntry = currentData[targetIndex]
          persistedEntry.id = publishedEntry.id
          persistedEntry.creationDate = publishedEntry.creationDate || persistedEntry.creationDate
          persistedEntry.author = publishedEntry.author || persistedEntry.author
          updatedData = currentData.filter((item) => !integratedEntryIds.has(String(item.id)))
          const updatedTargetIndex = updatedData.findIndex((item) => String(item.id) === String(targetId))
          if (updatedTargetIndex < 0) throw new Error(this.$t('moderation.errors.directoryEntryMissing', { id: targetId }))
          updatedData[updatedTargetIndex] = { ...updatedData[updatedTargetIndex], ...persistedEntry }
          if (persistedEntry.historicalLineage?.version === 2) delete updatedData[updatedTargetIndex].periods
          for (const projectEntry of entriesToPublish.slice(1)) {
            const signature = stableStringify(projectEntry)
            updatedData = updatedData.filter((item) => String(item.id) !== String(projectEntry.id) && stableStringify(item) !== signature)
            updatedData.push(projectEntry)
          }
        } else {
          updatedData = currentData.filter((item) => !integratedEntryIds.has(String(item.id)))
          for (const projectEntry of entriesToPublish) {
            const signature = stableStringify(projectEntry)
            updatedData = updatedData.filter((item) => stableStringify(item) !== signature)
            updatedData.push(projectEntry)
          }
        }

        // Publish the media before adding a JSON reference to it. If GitHub
        // rejects the upload (for example, during a burst of approvals), stop
        // here so the directory never publishes an entry with a missing image.
        if (base64Image && fileMetadata) {
          await createRepoFile(
            fileMetadata.path,
            base64Image,
            `Add ${entryTypeName} image: ${fileMetadata.name}`
          )
        }
        if (enhancedBase64Image && enhancedFileMetadata) {
          await createRepoFile(
            enhancedFileMetadata.path,
            enhancedBase64Image,
            `Add enhanced micronation flag: ${enhancedFileMetadata.name}`
          )
        }

        // Commit the directory reference only after its image is available.
        await updateRepoFile(
          jsonFilePath,
          JSON.stringify(updatedData, null, 2),
          currentSha,
          `${entry.isEdit ? 'Edit approved' : 'Add approved'} ${entryTypeName}: ${entry.name.main}`
        )

        // Organization submissions can carry a `members` list of micronation
        // ids. Apply the diff to micronations.json so members are managed from
        // the organization entry instead of editing each micronation by hand.
        if (!isMicronation && Array.isArray(entry.members)) {
          const { content: micronationsData, sha: micronationsSha } = await fetchRepoFile('public/micronations.json')
          const aliases = organizationMembershipAliases(entry)
          const syncedMicronations = syncOrganizationMemberships(
            micronationsData,
            String(persistedEntry.id || ''),
            entry.members,
            aliases
          )
          if (stableStringify(syncedMicronations) !== stableStringify(micronationsData)) {
            await updateRepoFile(
              'public/micronations.json',
              JSON.stringify(syncedMicronations, null, 2),
              micronationsSha,
              `${entry.isEdit ? 'Update' : 'Add'} organization members: ${entry.name.main}`
            )
          }
        }

        // Add approval comment to the GitHub issue
        const localeMarker = `<!-- TMD_EMAIL_LOCALE:${language.value === 'es' ? 'es' : 'en'} -->`
        const comment = `${localeMarker}\n\n**Entry Approved**\n\n${
          that.rejectionReason ? `Note: ${that.rejectionReason}` : ''
        }\n\nThe entry has been approved and automatically added to ${jsonFilePath}.`
        await addIssueComment(entry.issueNumber, comment)

        // Close before adding the label so the label-triggered GitHub Action
        // (which handles manual approvals on open issues) does not add it again.
        await closeIssue(entry.issueNumber)
        await addIssueLabel(entry.issueNumber, 'approved')
        await this.sendDecisionEmail(entry.issueNumber, 'approved')

        // Remove from local list
        this.githubIssues = this.githubIssues.filter((issue) => issue.id !== entry.id)
        this.forceRerender()
        this.selectedEntry = undefined
        this.selectedProfileEntry = undefined
        this.selectedEntryName = ''
        this.selectedEntryAuthor = ''
        this.selectedEntryType = undefined
        this.rejectionReason = ''

        notify({
          title: this.$t('moderation.notifications.decisionTitle'),
          text: this.$t('moderation.notifications.approveSuccess'),
          type: 'success'
        })
      } catch (error) {
        console.error('Error approving entry:', error)
        notify({
          title: this.$t('moderation.notifications.decisionFailedTitle'),
          text: error.message || error,
          type: 'error'
        })
      } finally {
        this.moderationAction = null
      }
    },
    forceRerender() {
      this.componentKey += 1
    },
    async sendDecisionEmail(issueNumber, decision) {
      try {
        await sendModerationEmail(issueNumber, decision)
      } catch (error) {
        console.error(`Could not send ${decision} email:`, error)
        notify({
          title: this.$t('moderation.notifications.emailRequestFailedTitle'),
          text: this.$t('moderation.notifications.emailRequestFailedText'),
          type: 'error'
        })
      }
    },
    scrollToTop() {
      window.scrollTo(0, 0)
    }
  },
  mounted() {
    if (store.getters.user?.isModerator === true) {
      this.fetchPendingIssues()
      return
    }
    let stopWatchingModerator = () => {}
    stopWatchingModerator = this.$watch(
      () => store.getters.user?.isModerator === true,
      (isModerator) => {
        if (!isModerator) return
        stopWatchingModerator()
        this.fetchPendingIssues()
      }
    )
  }
}
</script>

<style scoped>
#moderationTitle {
  font-size: 20px;
  font-weight: bold;
  width: 100%;
}

#moderationMicronationsContainer {
  display: flex;
  flex-direction: column;
  width: 100%;
  min-width: 0;
  padding: 4px;
}

#moderationMicronations {
  display: flex;
  flex-wrap: wrap;
  justify-content: left;
}

.historical-project-review-entries {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 12px;
}

.historical-project-review-entry {
  flex: 0 0 auto;
}

#moderationMicronations.moderation-action-running {
  pointer-events: none;
  cursor: wait;
  opacity: 0.5;
  filter: grayscale(0.75);
  transition:
    opacity 160ms ease,
    filter 160ms ease;
}

.moderation-buttons {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  justify-content: flex-start;
  padding: 0;
  background: transparent;
  border: 0;
  min-height: fit-content;
  height: auto;
  width: 100%;
}

.selection-header,
.moderation-actions {
  width: 100%;
  box-sizing: border-box;
}

.selection-header {
  padding: 16px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  background: linear-gradient(
    145deg,
    color-mix(in srgb, var(--color-accent) 9%, var(--color-surface)),
    var(--color-surface) 72%
  );
}

.selection-header-topline {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 10px;
}

.selection-label-group {
  display: flex;
  align-items: center;
  gap: 8px;
}

.selection-kind {
  padding: 3px 8px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-full);
  color: var(--color-heading);
  background: var(--color-background-soft);
  font-size: 10px;
  font-weight: 750;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.selection-kind.is-edit {
  border-color: color-mix(in srgb, var(--color-moderation-edit) 35%, var(--color-border));
  color: color-mix(in srgb, var(--color-moderation-edit) 82%, var(--color-heading));
  background: color-mix(in srgb, var(--color-moderation-edit) 9%, var(--color-surface));
}

.selection-kicker {
  color: var(--color-muted);
  font-size: 11px;
  font-weight: 750;
  letter-spacing: 0.09em;
  text-transform: uppercase;
}

.moderation-buttons .selected-entry-name {
  margin: 0 0 14px;
  color: var(--color-heading);
  font-size: 20px;
  font-weight: 750;
  line-height: 1.25;
  text-align: center;
  overflow-wrap: anywhere;
}

.selection-meta {
  display: grid;
  width: 100%;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}

.selection-meta-item {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
  padding: 9px 10px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: color-mix(in srgb, var(--color-surface) 85%, transparent);
}

.selection-meta-item span {
  color: var(--color-muted);
  font-size: 11px;
  font-weight: 700;
  text-transform: uppercase;
}

.selection-meta-item strong {
  color: var(--color-text);
  font-size: 13px;
  line-height: 1.35;
  overflow-wrap: anywhere;
}

.ai-review-card {
  margin-top: 14px;
  padding: 14px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  background: var(--color-background-soft);
  color: var(--color-text);
  font-size: 13px;
  line-height: 1.5;
}

.ai-review-heading {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 6px 12px;
}

.ai-review-heading h4 {
  margin: 0;
  color: var(--color-heading);
  font-size: 14px;
}

.ai-review-heading > span,
.ai-review-triage {
  color: var(--color-muted);
  font-size: 12px;
}

.ai-review-summary {
  margin: 8px 0;
}

.ai-review-checks {
  display: grid;
  gap: 4px;
  list-style: none;
  margin: 10px 0;
  padding: 0;
}

.ai-review-checks li {
  min-width: 0;
}

.ai-review-check {
  overflow: hidden;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: color-mix(in srgb, var(--color-surface) 72%, transparent);
  transition:
    border-color var(--transition-base) ease,
    background-color var(--transition-base) ease;
}

.ai-review-check[open] {
  border-color: color-mix(in srgb, var(--color-accent) 35%, var(--color-border));
  background: var(--color-surface);
}

.ai-review-check summary {
  display: flex;
  align-items: center;
  gap: 7px;
  min-height: 38px;
  padding: 5px 10px;
  color: var(--color-heading);
  cursor: pointer;
  list-style: none;
  transition: background-color var(--transition-base) ease;
}

.ai-review-check summary::-webkit-details-marker {
  display: none;
}

.ai-review-check summary:hover {
  background: var(--navbar-tab-background-color-hover);
}

.ai-review-check summary::after {
  width: 8px;
  height: 8px;
  margin-left: auto;
  border-right: 2px solid var(--color-muted);
  border-bottom: 2px solid var(--color-muted);
  content: '';
  flex: 0 0 8px;
  transform: rotate(-45deg);
  transition: transform var(--transition-base) ease, border-color var(--transition-base) ease;
}

.ai-review-check[open] summary::after {
  border-color: var(--color-accent);
  transform: rotate(45deg);
}

.ai-review-check summary:focus-visible {
  outline: 2px solid color-mix(in srgb, var(--color-accent) 45%, transparent);
  outline-offset: 1px;
}

.ai-review-indicator {
  display: inline-flex;
  flex: 0 0 16px;
  width: 16px;
  height: 16px;
  align-items: center;
  justify-content: center;
  font-weight: 800;
}

.ai-review-indicator.is-pass {
  color: var(--success-tone);
}

.ai-review-indicator.is-uncertain {
  color: var(--color-muted);
}

.ai-review-indicator.is-fail {
  color: var(--failure-tone);
}

.ai-review-status {
  display: inline-block;
  margin-right: 5px;
  font-weight: 750;
  text-transform: capitalize;
}

.ai-review-status.is-pass {
  color: var(--success-tone);
  background: color-mix(in srgb, var(--success-tone) 10%, var(--color-surface));
  padding: 1px 4px;
  border-radius: var(--radius-sm);
}
.ai-review-status.is-fail {
  color: var(--failure-tone);
  background: color-mix(in srgb, var(--failure-tone) 10%, var(--color-surface));
  padding: 1px 4px;
  border-radius: var(--radius-sm);
}
.ai-review-status.is-uncertain {
  color: var(--color-muted);
  background: color-mix(in srgb, var(--color-muted) 10%, var(--color-surface));
  padding: 1px 4px;
  border-radius: var(--radius-sm);
}

.ai-review-reason {
  margin: 0;
  padding: 2px 12px 11px 39px;
  color: var(--color-text);
  line-height: 1.55;
}

.ai-review-triage {
  margin: 10px 0 0;
}

.moderation-actions {
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin-top: 14px;
}

.moderation-buttons .moderation-actions .login-input {
  width: 100%;
  box-sizing: border-box;
  max-width: none;
  min-height: 170px;
  margin: 0;
  resize: none;
}

#notEnoughPrivileges {
  margin: 20px;
}

.edit-difference-legend {
  display: flex;
  align-items: center;
  gap: 4px;
  margin: -2px 0 12px;
  color: var(--color-muted);
  font-size: 13px;
}

.edit-difference-legend-highlight {
  padding: 2px 6px;
  border: 1px solid rgb(245 200 74 / 35%);
  border-radius: 4px;
  background: rgb(245 200 74 / 14%);
  color: var(--color-heading);
}

.details-heading-link {
  color: var(--color-accent);
  font-weight: 650;
}

.save-entry-button {
  color: white;
  border-color: var(--success-tone);
  background: var(--success-tone);
}

.moderation-buttons .login-button {
  width: 100%;
  margin: 0;
}

.moderation-buttons .login-button:disabled {
  cursor: wait;
  opacity: 0.72;
}

.action-spinner {
  margin-right: 8px;
  vertical-align: -2px;
}

.loading-message {
  padding: 20px;
  text-align: center;
  color: var(--text-color);
  font-size: 16px;
}

.loading-message--with-spinner {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
}

.summary-label {
  margin-left: 8px;
}

@media (max-width: 520px) {
  .selection-meta {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
