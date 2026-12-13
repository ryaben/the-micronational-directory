<script setup>
import store from '../../store'
import Recaptcha from './ReCaptcha.vue'
import HelpTooltip from '../shared/HelpTooltip.vue'
import EntryFormModeSwitch from './EntryFormModeSwitch.vue'
import LimitedDirectoryCard from '../directory/LimitedDirectoryCard.vue'
import UncertaintyToggle from '../settings/UncertaintyToggle.vue'
import LoadingSpinner from '../icons/LoadingSpinner.vue'
import NewEntryHistoricalSections from './NewEntryHistoricalSections.vue'
import FormAlert from './FormAlert.vue'
import LimitedEntryFields from './LimitedEntryFields.vue'
import { ENTRY_TYPES } from '../../constants/entries.js'

defineProps({
  theme: {
    type: String,
    default: 'dark'
  },
  entryType: {
    type: String,
    required: false,
    default: ENTRY_TYPES.MICRONATION
  },
  limited: { type: Boolean, default: false },
  externalModeSwitch: { type: Boolean, default: false },
  inModal: { type: Boolean, default: false },
  initialLineage: { type: Object, default: null },
  isModerationEditor: { type: Boolean, default: false },
  initialEntry: { type: Object, default: null },
  submittedEntry: { type: Object, default: null },
  publishedEntry: { type: Object, default: null },
  directoryEdit: { type: Boolean, default: false },
  editTargetId: { type: String, default: '' },
  saving: { type: Boolean, default: false },
  imageProcessing: { type: Boolean, default: false },
  directoryData: {
    type: Array,
    required: true,
    default: () => []
  },
  formPlaceholders: {
    type: Object,
    required: false,
    default: () => ({
      newEntryFlag: '',
      newEntryEnhancedFlag: '',
      newEntryName: '',
      newEntryNameAlt: '',
      newEntryAltNames: [],
      newEntryTitle: '',
      newEntryTitleAlt: '',
      newEntryTypePhysical: false,
      newEntryTypeDigital: true,
      newEntryTypeFictional: false,
      newEntryMotto: '',
      newEntryCapital: '',
      newEntryCurrency: '',
      newEntryLanguages: [],
      newEntryMemberships: [],
      newEntryMembers: [],
      newEntryEmails: [],
      newEntryWebsites: []
    })
  },
  micronationsDirectory: {
    type: Array,
    required: false,
    default: store.getters.micronations
  },
  organizationsDirectory: {
    type: Array,
    required: false,
    default: store.getters.organizations
  },
  visibleOrganizations: {
    type: Array,
    required: false,
    default: store.getters.organizations.filter(
      (element) => element.searchDisplay && element.filterDisplay
    )
  }
})
const emit = defineEmits([
  'save-corrections',
  'edit-image-change',
  'submission-success',
  'update:limited',
  'open-guidelines'
])
</script>

<template>
  <Transition name="opacity">
    <div
      class="new-entry-container"
      :class="{ 'new-entry-container--moderation': isModerationEditor, 'new-entry-container--unified': unifiedStageForm, 'new-entry-container--modal': inModal }"
    >
      <div v-if="!externalModeSwitch && !isModerationEditor && !directoryEdit" class="entry-mode-switch-row">
        <EntryFormModeSwitch
          :model-value="limited"
          @update:model-value="emit('update:limited', $event)"
        />
        <button
          type="button"
          class="entry-mode-info"
          :aria-label="$t('newEntry.formModeHelpTitle')"
          :title="$t('newEntry.formModeHelpTitle')"
          @click="activateTooltip(16, 'Entry mode', $event)"
        >
          <img src="/images/info.png" :alt="$t('entryForm.info')" />
        </button>
      </div>
      <div class="new-entry-content">
        <h2 v-if="!isModerationEditor && !inModal" class="new-entry-form-heading">{{ $t(entryFormTitleKey) }}</h2>
        <p v-if="!isModerationEditor && !limited" class="new-entry-intro">
          {{ $t('entryForm.readInstructionsBeforeUncertainty') }}
          <UncertaintyToggle :active="true" disabled style="margin: 0 4px" />
          <span v-html="$t('entryForm.readInstructionsAfterUncertainty')"></span>
          <button v-if="!directoryEdit" type="button" class="forgot-guidelines-link" @click="emit('open-guidelines')">
            {{ $t('newEntry.forgotGuidelines') }}
          </button>
        </p>
        <Transition name="duplicate-alert">
          <FormAlert v-if="!isModerationEditor && duplicateMicronation" class="entry-name-duplicate-alert" variant="warning">
            <template #title>
              {{ $t('entryForm.duplicateStart') }}
              <router-link class="duplicate-entry-link" :to="`/directory/${duplicateMicronation.name.main}`">{{ duplicateMicronation.name.main }}</router-link>
              {{ $t('entryForm.duplicateEnd') }}
            </template>
            <template #description>{{ $t('entryForm.checkExisting') }}</template>
          </FormAlert>
        </Transition>
        <Transition name="duplicate-alert">
          <FormAlert
            v-if="!limited && historicalStageDuplicates.length"
            class="entry-name-duplicate-alert"
            variant="warning"
          >
            <template #title>{{ $t('entryForm.periods.duplicateHistoricalStagesTitle') }}</template>
            <template #description>{{ $t('entryForm.periods.duplicateHistoricalStagesDescription') }}</template>
            <ul>
              <li v-for="duplicate in historicalStageDuplicates" :key="duplicate.lineageId">
                <strong>{{ duplicate.name }}</strong>
                <template v-if="duplicate.options.length">
                  — {{ $t('entryForm.periods.importableFrom') }}
                  {{ duplicate.options.map((option) => option.label).join('; ') }}
                </template>
              </li>
            </ul>
          </FormAlert>
        </Transition>

        <form class="listing-new-entry" @submit.prevent="addEntry">
          <div class="new-entry-form" :class="{ 'mode-transitioning': formModeTransitioning }">
            <Transition name="fade">
              <HelpTooltip
                v-if="tooltipDisplay"
                @closed-tooltip="deactivateTooltip"
                :position="{ y: tooltipPosition.y, x: tooltipPosition.x }"
                :help-text="tooltipTexts[activeTooltipText]"
                :title="tooltipTitle"
              />
            </Transition>
            <LimitedEntryFields
              v-if="limited"
              :entry-type="entryType"
              :form-placeholders="formPlaceholders"
              :is-moderation-editor="isModerationEditor"
              :edit-image-value="editImageValue"
              :flag-preview="flagPreview"
              :flag-image-loading="flagImageLoading"
              :texts="limitedTexts"
              :is-published-field-changed="isPublishedFieldChanged"
              @activate-tooltip="activateTooltip"
              @edit-image-change="emit('edit-image-change', $event)"
              @update:edit-image-value="editImageValue = $event"
              @image-input="scheduleImagePreview"
              @image-clear="clearEntryImage"
              @image-loaded="finishFlagImageLoading"
              @update:texts="limitedTexts = $event"
              @update:field="setPlaceholderField"
            />

            <NewEntryHistoricalSections
              ref="historicalLineageCanvas"
              v-model="historyLineage"
              :unified="unifiedStageForm"
              :show-collapsible-history="!limited && Boolean(initialEntry || directoryEdit || isModerationEditor)"
              :history-open="historyOpen"
              :project-mode="isProjectEntryMode"
              :preview-entry-id="previewEntryId"
              :project-preview-entries="projectPreviewEntries"
              :project-preview-entry-label="projectPreviewEntryLabel"
              :entry-preview-info="entryPreviewInfo"
              :entry-type="entryType"
              :current-stage-id="currentStageId"
              :current-name="unifiedStageForm ? (formPlaceholders.newEntryName || $t('entryForm.periods.stageWithoutName')) : (formPlaceholders.newEntryName || initialEntry?.name?.main || '')"
              :current-title="unifiedStageForm ? formPlaceholders.newEntryTitle : (formPlaceholders.newEntryTitle || initialEntry?.name?.title || '')"
              :current-date="foundationDate"
              :current-image="isModerationEditor ? editImageValue : formPlaceholders.newEntryFlag"
              :current-enhanced-image="formPlaceholders.newEntryEnhancedFlag || ''"
              :show-enhanced-image="userIsModerator"
              :moderation-editor="isModerationEditor"
              :is-published-field-changed="isPublishedFieldChanged"
              :current-stage="unifiedStageForm ? currentStageDraft : null"
              :inherited-values="inheritedPeriodValues"
              :dark="theme === 'dark'"
              :micronations-directory="micronationsDirectory"
              :organizations-directory="organizationsDirectory"
              :visible-organizations="visibleOrganizations"
              :project-preview-micronations-directory="projectPreviewMicronationsDirectory"
              :project-preview-organizations-directory="projectPreviewOrganizationsDirectory"
              :reusable-stages="reusableStageOptions"
              :entry-context="lineageEntryContext"
              @update:history-open="historyOpen = $event"
              @update:preview-entry-id="previewEntryId = $event"
              @update:current-stage="updateCurrentStageDraft"
              @remove-current-stage="removeCurrentStage"
              @current-image-change="updateModerationCurrentImage"
              @update:current-enhanced-image="updateEnhancedImage"
              @select-stage="handlePreviewStageSelected"
              @activate-tooltip="activateTooltip"
            />

            <FormAlert v-if="integratedDirectoryEntries.length" class="wide-row integrated-entry-warning" variant="warning">
              <template #title>{{ $t('entryForm.periods.integratedEntriesTitle') }}</template>
              <template #description>{{ $t('entryForm.periods.integratedEntriesDescription', { entries: integratedDirectoryEntries.join(', ') }) }}</template>
            </FormAlert>

            <div class="wide-row">
              <FormAlert v-if="usesHistoricalLineage && stageRequiredErrors?.length" class="stage-required-error" variant="warning">
                <template #title>{{ $t('entryForm.messages.incompleteStagesTitle') }}</template>
                <template #description>{{ $t('entryForm.messages.incompleteStagesIntro') }}</template>
                <ul>
                  <li v-for="issue in (stageRequiredErrors || [])" :key="`${issue.name}-${issue.title || ''}-${(issue.fields || []).join(',')}`">
                    <strong>{{ issue.name }}</strong><template v-if="issue.title">, {{ issue.title }}</template>: {{ stageRequiredFieldsText(issue.fields || []) }}.
                  </li>
                </ul>
              </FormAlert>
              <Recaptcha v-if="!isModerationEditor" @checkbox="checkRecaptcha" />
              <button
                id="addEntryButton"
                type="submit"
                :disabled="
                  isModerationEditor ? saving || imageProcessing || (stageRequiredErrors?.length || 0) > 0 : !passedRecaptcha || isSubmitting || (usesHistoricalLineage && (stageRequiredErrors?.length || 0) > 0)
                "
                :aria-busy="isModerationEditor ? saving : isSubmitting"
                class="login-button short color-transition"
              >
                <LoadingSpinner
                  v-if="isSubmitting || (isModerationEditor && saving)"
                  class="submit-spinner"
                  :label="$t(isModerationEditor ? 'entryForm.savingCorrections' : 'entryForm.submitting')"
                  :size="18"
                />
                <span>{{
                  isModerationEditor
                    ? saving
                      ? $t('entryForm.savingCorrections')
                      : $t('entryForm.saveCorrections')
                    : isSubmitting
                    ? directoryEdit
                      ? $t('entryForm.submittingEdit')
                      : $t('entryForm.submitting')
                    : directoryEdit
                    ? $t('entryForm.submitEdit')
                    : $t('entryForm.addEntry')
                }}</span>
              </button>
            </div>
          </div>
        </form>
      </div>

      <div v-if="!isModerationEditor && limited" class="new-entry-preview">
        <h3 id="previewTitle">{{ $t('entryForm.preview') }}</h3>
        <LimitedDirectoryCard
          :entry="limitedPreviewEntry"
          :entry-type="entryType"
          :width="180"
          :logo-height="180 * 0.6"
          :show-profile-button="true"
        />
      </div>
    </div>
  </Transition>
</template>

<script>
import { auth } from '../../firebase/auth.js'
import { notify } from '@kyvg/vue3-notification'
import { ENTRY_TYPES as ENTRY_TYPE_VALUES, ENTRY_TYPE_CONFIG as ENTRY_TYPE_CONFIG_VALUES } from '../../constants/entries.js'
import {
  blankPeriodDraft,
  historicalLineageDraftFromEntry,
  inheritedPeriodFields,
  periodToDraft,
  PERIOD_ADDITIONAL_FIELDS
} from '../../utils/historicalPeriodDrafts.js'
import {
  collectReusablePeriods,
  expandConnectedHistoricalLineage,
  findPeriodById,
  resolveCurrentStageId,
  resolvePeriod,
  timestampSeconds
} from '../../utils/historicalPeriods.js'
import {
  buildHistoricalLineagePayload,
  buildHistoricalProjectPayload
} from '../../utils/entryLineagePayloads.js'
import { constituentOfDraftList, serializeConstituentOfList } from '../../utils/constituentOf.js'
import { publishedFieldChanged } from '../../utils/publishedFieldChanges.js'
import { buildTooltipTexts } from '../../utils/entryTooltips.js'
import { calculateTooltipPosition } from '../../utils/tooltipPosition.js'
import { createGitHubIssue, extractBase64Image } from '../../utils/githubFunctions.js'
import { createFirestoreStyleId } from '../../utils/firestoreStyleId.js'
import { projectCurrentStage, removeProjectedStageFields } from '../../utils/entryCurrentStage.js'
import { lineageSnapshotToDraft } from '../../utils/lineageSnapshot.js'
import {
  historicalLineageTerminalIds,
  reachableLineageTerminalIds
} from '../../utils/historicalLineageGraph.js'
import {
  matchesWholeWords as matchWholeNameWords,
  micronationNameVariants
} from '../../utils/nameMatching.mjs'
import {
  IMAGE_LOADING_TIMEOUT_MS,
  MICRONATION_ENTRY_TYPES,
  STAGE_REQUIRED_FIELD_LABEL_KEYS,
  TOOLTIP_MAX_TOP_RATIO,
  TOOLTIP_MIN_OFFSET,
  TOOLTIP_TITLE_KEYS,
  TOOLTIP_WIDTH
} from '../../constants/entryForm.js'
import { getOrganizationMembers, organizationMembershipAliases } from '../../utils/organizationMembers.js'

export default {
  name: 'NewEntryForm',
  data() {
    const entry = this.initialEntry || {}
    const location = entry.location || {}
    const foundationDate = entry.foundationDate
    const foundationSeconds = foundationDate?._seconds ?? foundationDate?.seconds
    const dissolutionDate = entry.dissolutionDate
    const dissolutionSeconds = dissolutionDate?._seconds ?? dissolutionDate?.seconds
    const entryId = entry.id || this.editTargetId || createFirestoreStyleId()
    const currentStageId = resolveCurrentStageId(entry, '', createFirestoreStyleId())
    const organizationId = String(this.editTargetId || entry.directoryEntryId || entry.id || entryId)
    const submittedMembers = Array.isArray(entry.members) ? entry.members.map(String) : null
    const organizationAliases = this.entryType === ENTRY_TYPE_VALUES.ORGANIZATION
      ? organizationMembershipAliases(entry)
      : []
    const initialMembers = this.entryType === ENTRY_TYPE_VALUES.ORGANIZATION
      ? submittedMembers ?? getOrganizationMembers(organizationId, this.micronationsDirectory || [], organizationAliases)
      : []
    if (this.formPlaceholders) this.formPlaceholders.newEntryMembers = [...initialMembers]
    const snapshotStage = this.initialLineage?.currentStage || null
    if (snapshotStage && this.formPlaceholders) {
      const placeholders = this.formPlaceholders
      placeholders.newEntryName = snapshotStage.nameMain || ''
      placeholders.newEntryTitle = snapshotStage.nameTitle || ''
      placeholders.newEntryNameAlt = snapshotStage.nameAlt || ''
      placeholders.newEntryAltNames = [...(snapshotStage.altNames || [])]
      placeholders.newEntryFlag = snapshotStage.flagUrl || ''
      placeholders.newEntryMotto = snapshotStage.motto || ''
      placeholders.newEntryCapital = snapshotStage.capital || ''
      placeholders.newEntryCurrency = snapshotStage.currency || ''
      placeholders.newEntryLanguages = [...(snapshotStage.languages || [])]
      placeholders.newEntryMemberships = [...(snapshotStage.memberships || [])]
      placeholders.newEntryEmails = [...(snapshotStage.contactInfo || [])]
      placeholders.newEntryWebsites = [...(snapshotStage.websites || [])]
      placeholders.newEntryTypePhysical = Boolean(snapshotStage.typePhysical)
      placeholders.newEntryTypeDigital = Boolean(snapshotStage.typeDigital)
      placeholders.newEntryTypeFictional = Boolean(snapshotStage.typeFictional)
    }
    const localStageIds = new Set(
      (entry.historicalLineage?.stages || []).flatMap((stage) => [
        String(stage.id || stage.period?.id || stage.period?.ref || ''),
        ...(stage.occurrences || []).map((occurrence) => String(occurrence.id || ''))
      ]).filter(Boolean)
    )
    const shouldExpandLineage = Boolean(
      !this.limited &&
      (this.directoryEdit || (this.isModerationEditor && this.publishedEntry))
    )
    const expandedEntry = shouldExpandLineage
      ? expandConnectedHistoricalLineage(entry, {
          micronations: (this.micronationsDirectory || []).filter((item) => !item.projectPreviewEntry),
          organizations: (this.organizationsDirectory || []).filter((item) => !item.projectPreviewEntry)
        })
      : entry
    const lineageDraft = historicalLineageDraftFromEntry(
      expandedEntry,
      inheritedPeriodFields(entry),
      currentStageId
    )
    if (expandedEntry !== entry) {
      lineageDraft.nodes.forEach((node) => {
        if (!localStageIds.has(node.lineageId)) node.contextOnly = true
      })
    }
    return {
      entryId,
      foundationDate: snapshotStage
        ? snapshotStage.from ?? null
        : foundationDate == null
        ? null
        : foundationSeconds != null
        ? new Date(foundationSeconds * 1000)
        : new Date(foundationDate),
      dissolutionDate: snapshotStage
        ? snapshotStage.to ?? null
        : dissolutionDate == null
        ? null
        : dissolutionSeconds != null
        ? new Date(dissolutionSeconds * 1000)
        : new Date(dissolutionDate),
      flagPreview: snapshotStage ? snapshotStage.flagUrl || '' : entry.flag || entry.logo || '',
      flagImageLoading: false,
      flagImageLoadingTimeout: null,
      limitedTexts: Array.isArray(entry.texts) ? [...entry.texts] : [],
      editImageValue: entry.flag || entry.logo || '',
      passedRecaptcha: false,
      isSubmitting: false,
      locationPickerMarkerPosition: snapshotStage?.location
        ? [Number(snapshotStage.location.longitude ?? 0), Number(snapshotStage.location.latitude ?? 0)]
        : [
        Number(location.longitude ?? 0),
        Number(location.latitude ?? 0)
      ],
      physicalType: snapshotStage
        ? Boolean(snapshotStage.typePhysical)
        : (entry.type || []).includes(MICRONATION_ENTRY_TYPES.PHYSICAL),
      uncertainFields: snapshotStage
        ? [...(snapshotStage.uncertain || [])]
        : Array.isArray(entry.uncertain) ? [...entry.uncertain] : [],
      tooltipDisplay: false,
      tooltipPosition: {
        x: 0,
        y: 0
      },
      tooltipTitle: '',
      activeTooltipText: 0,
      formModeTransitioning: false,
      formModeTransitionTimer: null,
      historyOpen: true,
      // Directory entry IDs may be numeric; the historical sections component
      // treats the preview selector value as a string.
      previewEntryId: String(entryId),
      historyLineage: this.initialLineage
        ? lineageSnapshotToDraft(this.initialLineage, currentStageId, entryId)
        : lineageDraft,
      currentStageDraft: snapshotStage
        ? {
            ...blankPeriodDraft(),
            ...snapshotStage,
            inheritAdditional: false,
            uncertain: Array.isArray(snapshotStage.uncertain)
              ? [...snapshotStage.uncertain]
              : [],
            members: [...(this.formPlaceholders?.newEntryMembers || [])]
          }
        : {
        ...blankPeriodDraft(),
        inheritAdditional: false,
        uncertain: Array.isArray(entry.uncertain) ? [...entry.uncertain] : [],
        nameMain: this.formPlaceholders?.newEntryName || '',
        nameTitle: this.formPlaceholders?.newEntryTitle || '',
        nameAlt: this.formPlaceholders?.newEntryNameAlt || '',
        altNames: [...(this.formPlaceholders?.newEntryAltNames || [])],
        from: foundationDate == null ? null : foundationSeconds != null ? new Date(foundationSeconds * 1000) : new Date(foundationDate),
        to: dissolutionDate == null ? null : dissolutionSeconds != null ? new Date(dissolutionSeconds * 1000) : new Date(dissolutionDate),
        flagMode: 'url',
        flagUrl: this.formPlaceholders?.newEntryFlag || '',
        motto: this.formPlaceholders?.newEntryMotto || '',
        capital: this.formPlaceholders?.newEntryCapital || '',
        currency: this.formPlaceholders?.newEntryCurrency || '',
        languages: [...(this.formPlaceholders?.newEntryLanguages || [])],
        memberships: [...(this.formPlaceholders?.newEntryMemberships || [])],
        members: [...(this.formPlaceholders?.newEntryMembers || [])],
        constituentOf: constituentOfDraftList(entry.constituentOf),
        contactInfo: [...(this.formPlaceholders?.newEntryEmails || [])],
        websites: [...(this.formPlaceholders?.newEntryWebsites || [])],
        location: { latitude: Number(location.latitude ?? 0), longitude: Number(location.longitude ?? 0) },
        typePhysical: Boolean(this.formPlaceholders?.newEntryTypePhysical),
        typeDigital: Boolean(this.formPlaceholders?.newEntryTypeDigital),
        typeFictional: Boolean(this.formPlaceholders?.newEntryTypeFictional)
      },
      currentStageId
    }
  },
  watch: {
    organizationsDirectory: {
      immediate: true,
      handler() {
        this.resolveMembershipNames()
      }
    },
    'formPlaceholders.newEntryMemberships': {
      deep: true,
      handler() {
        this.resolveMembershipNames()
      }
    },
    limited(newValue, oldValue) {
      if (newValue === oldValue) return
      clearTimeout(this.formModeTransitionTimer)
      this.formModeTransitioning = false
      this.$nextTick(() => {
        this.formModeTransitioning = true
        this.formModeTransitionTimer = setTimeout(() => {
          this.formModeTransitioning = false
        }, 260)
      })
    },
    formPlaceholders(newValue) {
      if (!this.isModerationEditor) this.displayImage(newValue.newEntryFlag)
    }
  },
  computed: {
    unifiedStageForm() {
      return !this.limited
    },
    isProjectEntryMode() {
      return !this.limited
    },
    usesHistoricalLineage() {
      return !this.limited
    },
    lineagePayloadContext() {
      return {
        historyLineage: this.historyLineage,
        isProjectEntryMode: this.isProjectEntryMode,
        currentStageId: this.currentStageId,
        currentStageDraft: {
          ...this.currentStageDraft,
          lineageId: this.currentStageId,
          entryId: this.entryId,
          nameMain: this.formPlaceholders.newEntryName || '',
          nameTitle: this.formPlaceholders.newEntryTitle || '',
          nameAlt: this.formPlaceholders.newEntryNameAlt || '',
          altNames: [...(this.formPlaceholders.newEntryAltNames || [])],
          from: this.currentStageDraft?.from ?? this.foundationDate ?? null,
          to: this.currentStageDraft?.to ?? this.dissolutionDate ?? null,
          flagMode: 'url',
          flagUrl: this.isModerationEditor ? this.editImageValue : this.formPlaceholders.newEntryFlag,
          motto: this.formPlaceholders.newEntryMotto || '',
          capital: this.formPlaceholders.newEntryCapital || '',
          currency: this.formPlaceholders.newEntryCurrency || '',
          location: { latitude: Number(this.locationPickerMarkerPosition?.[1] ?? 0), longitude: Number(this.locationPickerMarkerPosition?.[0] ?? 0) },
          languages: [...(this.formPlaceholders.newEntryLanguages || [])],
          memberships: [...(this.formPlaceholders.newEntryMemberships || [])],
          members: [...(this.formPlaceholders.newEntryMembers || [])],
          constituentOf: this.currentStageDraft?.constituentOf || null,
          contactInfo: [...(this.formPlaceholders.newEntryEmails || [])],
          websites: [...(this.formPlaceholders.newEntryWebsites || [])],
          uncertain: [...(this.uncertainFields || [])],
          typePhysical: Boolean(this.formPlaceholders.newEntryTypePhysical),
          typeDigital: Boolean(this.formPlaceholders.newEntryTypeDigital),
          typeFictional: Boolean(this.formPlaceholders.newEntryTypeFictional),
          advanced: true,
          inheritAdditional: false,
          enhancedImage: this.formPlaceholders.newEntryEnhancedFlag || ''
        },
        entryType: this.entryType,
        inheritedPeriodValues: this.inheritedPeriodValues
      }
    },
    /**
     * Entry-shaped context for the lineage canvas: lets edit mode decorate
     * the draft graph with constituent/parent stages (containers, inner
     * links, extension strips) exactly like the read-only profile map.
     * Stage-level `constituentOf` lives on the period drafts, so each draft
     * node becomes a stage snapshot carrying its own relation window.
     */
    lineageEntryContext() {
      const graphNodes = [...(this.historyLineage?.nodes || [])]
      const rootIndex = graphNodes.findIndex((node) => String(node.lineageId) === String(this.currentStageId))
      if (rootIndex >= 0) {
        graphNodes.splice(rootIndex, 1, {
          ...graphNodes[rootIndex],
          ...this.currentStageDraft,
          lineageId: String(this.currentStageId)
        })
      } else {
        graphNodes.push({ ...this.currentStageDraft, lineageId: String(this.currentStageId) })
      }
      const terminals = historicalLineageTerminalIds(graphNodes, this.historyLineage?.links || [], this.currentStageId)
      const stages = graphNodes.filter((node) => !node.occurrence).map((node) => {
        const occurrences = graphNodes
          .filter((item) => item.occurrence && String(item.occurrenceStageId) === String(node.lineageId))
          .map((item) => ({
            id: String(item.lineageId),
            foundationDate: item.from ?? item.foundationDate ?? null,
            dissolutionDate: item.to ?? item.dissolutionDate ?? null,
            constituentOf: item.constituentOf
          }))
        return {
          current: terminals.has(String(node.lineageId)),
          period: {
            constituentOf: node.constituentOf,
            foundationDate: node.from ?? node.foundationDate ?? null,
            dissolutionDate: node.to ?? node.dissolutionDate ?? null
          },
          ...(occurrences.length ? { occurrences } : {})
        }
      })
      return {
        id: this.initialEntry?.id || this.editTargetId || '',
        name: {
          main:
            this.formPlaceholders?.newEntryName ||
            this.initialEntry?.name?.main ||
            ''
        },
        foundationDate: this.foundationDate,
        dissolutionDate: this.dissolutionDate,
        historicalLineage: { stages }
      }
    },
    entryFormTitleKey() {
      const mode = this.limited ? 'limited' : 'normal'
      const kind = this.entryType === ENTRY_TYPE_VALUES.MICRONATION ? 'Micronation' : 'Organization'
      return this.directoryEdit ? `editEntry.titles.${mode}${kind}` : `newEntry.titles.${mode}${kind}`
    },
    primaryEntryPreviewInfo() {
      const info = {
        name: this.entryType === ENTRY_TYPE_VALUES.MICRONATION
          ? { main: this.formPlaceholders.newEntryName, alt: this.formPlaceholders.newEntryAltNames, title: this.formPlaceholders.newEntryTitle, titleAlt: this.formPlaceholders.newEntryTitleAlt }
          : { main: this.formPlaceholders.newEntryName, mainAlt: this.formPlaceholders.newEntryNameAlt },
        motto: this.formPlaceholders.newEntryMotto,
        languages: this.formPlaceholders.newEntryLanguages,
        contactInfo: this.formPlaceholders.newEntryEmails,
        websites: this.formPlaceholders.newEntryWebsites,
        foundationDate: this.foundationDate ? { seconds: Math.floor(new Date(this.foundationDate).getTime() / 1000) } : null,
        periods: [],
        id: this.entryId
      }
      info[ENTRY_TYPE_CONFIG_VALUES[this.entryType].imageField] = this.isModerationEditor ? this.editImageValue : this.flagPreview
      if (this.entryType === ENTRY_TYPE_VALUES.MICRONATION) {
        info.type = this.checkTypes
        info.capital = this.formPlaceholders.newEntryCapital
        info.currency = this.formPlaceholders.newEntryCurrency
        info.memberships = this.formPlaceholders.newEntryMemberships
      }
      const nodes = this.historyLineage?.nodes || []
      if (nodes.length) {
        info.historicalLineage = buildHistoricalLineagePayload(this.lineagePayloadContext, this.flagPreview)
      }
      return info
    },
    projectPreviewEntries() {
      if (!this.isProjectEntryMode) return []
      const entries = buildHistoricalProjectPayload(
        this.lineagePayloadContext,
        this.primaryEntryPreviewInfo,
        this.flagPreview
      ).entries
      return entries.map((entry) => projectCurrentStage(entry, entries))
    },
    entryPreviewInfo() {
      if (!this.isProjectEntryMode) return this.primaryEntryPreviewInfo
      return this.projectPreviewEntries.find((entry) => String(entry.id) === String(this.previewEntryId)) || this.primaryEntryPreviewInfo
    },
    projectPreviewMicronationsDirectory() {
      return this.isProjectEntryMode
        ? [...(this.micronationsDirectory || []), ...this.projectPreviewEntries.filter((entry) => entry.flag || entry.type)]
        : this.micronationsDirectory
    },
    projectPreviewOrganizationsDirectory() {
      return this.isProjectEntryMode
        ? [...(this.organizationsDirectory || []), ...this.projectPreviewEntries.filter((entry) => entry.logo && !entry.flag)]
        : this.organizationsDirectory
    },
    stageRequiredErrors() {
      if (!this.usesHistoricalLineage) return []
      const issues = []
      const currentName = String(this.formPlaceholders.newEntryName || '').trim()
      // Moderation edits keep the current image in `editImageValue`; the root
      // form placeholder can be empty for GitHub issue attachments even while
      // the moderation image editor and preview already have the image loaded.
      const currentImage = String(
        (this.isModerationEditor
          ? this.editImageValue || this.formPlaceholders.newEntryFlag || this.flagPreview
          : this.formPlaceholders.newEntryFlag) || ''
      ).trim()
      // New-entry issues store uploaded images in their body as base64 instead
      // of a URL in the JSON payload. Keep that attachment valid even if the
      // moderation editor has no URL value to bind to the flag field.
      const hasIssueImageAttachment =
        this.isModerationEditor && Boolean(extractBase64Image(this.initialEntry?.issueBody))
      const currentLanguages = this.formPlaceholders.newEntryLanguages || []
      const currentSources = this.formPlaceholders.newEntryWebsites || []
      const currentFields = []
      if (!currentName) currentFields.push('name')
      if (timestampSeconds(this.foundationDate) == null) currentFields.push('foundation')
      if (this.entryType === ENTRY_TYPE_VALUES.MICRONATION && !this.checkTypes.length) currentFields.push('type')
      const currentImageIsValid =
        this.isValidImageUrl(currentImage) ||
        (this.isModerationEditor && /^data:image\/[a-z0-9.+-]+;base64,[a-z0-9+/]+=*$/i.test(currentImage))
      if ((!currentImage && !hasIssueImageAttachment) || (!currentImageIsValid && !hasIssueImageAttachment)) {
        currentFields.push('image')
      }
      if (!Array.isArray(currentLanguages) || !currentLanguages.some((value) => String(value).trim())) currentFields.push('languages')
      if (!Array.isArray(currentSources) || !currentSources.some((value) => String(value).trim())) currentFields.push('sources')

      const directories = { micronations: this.micronationsDirectory || [], organizations: this.organizationsDirectory || [] }
      const drafts = this.historyLineage?.nodes || []
      const knownIds = new Set([String(this.currentStageId), ...drafts.map((draft) => String(draft.lineageId))])
      let links = (this.historyLineage?.links || []).map((link) => ({
        ...link,
        from: link.from === '$current' || link.from === this.historyLineage?.currentStageId ? this.currentStageId : link.from,
        to: link.to === '$current' || link.to === this.historyLineage?.currentStageId ? this.currentStageId : link.to
      })).filter((link) => knownIds.has(String(link.from)) && knownIds.has(String(link.to)))
      const graphNodes = [...drafts]
      if (!graphNodes.some((draft) => String(draft.lineageId) === String(this.currentStageId))) {
        graphNodes.push({ ...this.currentStageDraft, lineageId: String(this.currentStageId) })
      }
      const terminalIds = historicalLineageTerminalIds(graphNodes, links, this.currentStageId)
      if (currentFields.length) issues.push({
        name: currentName || this.$t('entryForm.periods.stageWithoutName'),
        title: String(this.formPlaceholders.newEntryTitle || '').trim(),
        fields: currentFields
      })

      for (const draft of drafts) {
        if (draft.occurrence) {
          // Occurrences mirror their owner's identity and shared data, but
          // their own appearance dates and graph position are independent.
          // Validate those here instead of treating them as standalone stages.
          if (String(draft.lineageId) === String(this.currentStageId)) continue
          const ownerDraft = drafts.find((item) =>
            !item.occurrence && String(item.lineageId) === String(draft.occurrenceStageId)
          )
          const ownerReference = ownerDraft?.ref
            ? findPeriodById(ownerDraft.ref, null, directories)
            : null
          const resolvedOwner = ownerReference
            ? resolvePeriod(ownerReference.owner, ownerReference.period, directories)
            : null
          const occurrenceName = String(
            draft.nameMain || ownerDraft?.nameMain || resolvedOwner?.name?.main || ''
          ).trim()
          const missing = []
          if (!occurrenceName) missing.push('name')
          if (timestampSeconds(draft.from) == null) missing.push('foundation')
          if (!terminalIds.has(String(draft.lineageId)) && timestampSeconds(draft.to) == null) {
            missing.push('dissolution')
          }
          if (missing.length) issues.push({
            name: occurrenceName || this.$t('entryForm.periods.stageWithoutName'),
            title: String(draft.nameTitle || ownerDraft?.nameTitle || resolvedOwner?.name?.title || '').trim(),
            fields: missing
          })
          continue
        }
        // The root current stage is also present in the editable graph, but its
        // actual form values live in currentStageDraft and are validated above.
        // The card can be current by ID even when the loaded draft's legacy
        // `current` flag is absent, so use the authoritative currentId here.
        if (String(draft.lineageId) === String(this.currentStageId)) continue
        const reference = draft.ref ? findPeriodById(draft.ref, null, directories) : null
        const resolvedReference = reference ? resolvePeriod(reference.owner, reference.period, directories) : null
        const option = draft.ref ? this.reusableStageOptions.find((item) => item.value === draft.ref) : null
        const stageName = String(draft.nameMain || resolvedReference?.name?.main || option?.stageName || '').trim()
        const stageTitle = String(draft.nameTitle || resolvedReference?.name?.title || option?.period?.name?.title || '').trim()
        const stageImage = draft.ref
          ? resolvedReference?.[ENTRY_TYPE_CONFIG_VALUES[this.entryType].imageField] || reference?.owner?.[ENTRY_TYPE_CONFIG_VALUES[this.entryType].imageField] || option?.image || ''
          : draft.flagMode === 'url' ? String(draft.flagUrl || '').trim() : currentImage
        const inheritsValues = Boolean(draft.inheritAdditional) && !draft.ref
        const stageLanguages = draft.ref
          ? resolvedReference?.languages || []
          : inheritsValues ? currentLanguages : draft.languages || []
        const stageSources = draft.ref
          ? resolvedReference?.websites || []
          : inheritsValues ? currentSources : draft.websites || []
        const stageTypes = draft.ref
          ? resolvedReference?.type || reference?.owner?.type || []
          : inheritsValues
            ? this.checkTypes
            : Array.isArray(draft.type)
              ? draft.type
              : [
                  ...(draft.typePhysical ? [MICRONATION_ENTRY_TYPES.PHYSICAL] : []),
                  ...(draft.typeDigital ? [MICRONATION_ENTRY_TYPES.DIGITAL] : []),
                  ...(draft.typeFictional ? [MICRONATION_ENTRY_TYPES.FICTIONAL] : [])
                ]
        const missing = []
        if (!stageName) missing.push('name')
        if (this.entryType === ENTRY_TYPE_VALUES.MICRONATION && !stageTypes.length) missing.push('type')
        const referenceStart = reference?.period?.foundationDate ?? reference?.period?.from ?? option?.from
        const referenceEnd = reference?.period?.dissolutionDate ?? reference?.period?.defunctionDate ?? reference?.period?.to ?? option?.to
        if (timestampSeconds(draft.from ?? referenceStart) == null) missing.push('foundation')
        if (!terminalIds.has(String(draft.lineageId)) && timestampSeconds(draft.to ?? referenceEnd) == null) missing.push('dissolution')
        if (!stageImage || !this.isValidImageUrl(String(stageImage))) missing.push('image')
        if (!Array.isArray(stageLanguages) || !stageLanguages.some((value) => String(value).trim())) missing.push('languages')
        if (!Array.isArray(stageSources) || !stageSources.some((value) => String(value).trim())) missing.push('sources')
        if (missing.length) issues.push({
          name: stageName || this.$t('entryForm.periods.stageWithoutName'),
          title: stageTitle,
          fields: missing
        })
      }
      return issues
    },
    userIsModerator() {
      return store.getters.user?.isModerator === true
    },
    tooltipTexts() {
      return buildTooltipTexts()
    },
    checkTypes() {
      const typesArray = []
      if (this.formPlaceholders.newEntryTypePhysical) {
        typesArray.push(MICRONATION_ENTRY_TYPES.PHYSICAL)
      }
      if (this.formPlaceholders.newEntryTypeDigital) {
        typesArray.push(MICRONATION_ENTRY_TYPES.DIGITAL)
      }
      if (this.formPlaceholders.newEntryTypeFictional) {
        typesArray.push(MICRONATION_ENTRY_TYPES.FICTIONAL)
      }

      return typesArray
    },
    inheritedPeriodValues() {
      return {
        motto: this.formPlaceholders.newEntryMotto || '',
        capital: this.formPlaceholders.newEntryCapital || '',
        currency: this.formPlaceholders.newEntryCurrency || '',
        location: {
          latitude: Number(this.locationPickerMarkerPosition?.[1] ?? 0),
          longitude: Number(this.locationPickerMarkerPosition?.[0] ?? 0)
        },
        type: [...this.checkTypes],
        languages: [...(this.formPlaceholders.newEntryLanguages || [])],
        memberships: [...(this.formPlaceholders.newEntryMemberships || [])],
        contactInfo: [...(this.formPlaceholders.newEntryEmails || [])],
        websites: [...(this.formPlaceholders.newEntryWebsites || [])],
        uncertain: this.uncertainFields.filter((field) => PERIOD_ADDITIONAL_FIELDS.includes(field))
      }
    },
    limitedPreviewEntry() {
      return {
        name: {
          main: this.formPlaceholders.newEntryName,
          ...(this.entryType === ENTRY_TYPE_VALUES.MICRONATION
            ? { title: this.formPlaceholders.newEntryTitle }
            : {})
        },
        [ENTRY_TYPE_CONFIG_VALUES[this.entryType].imageField]: this.flagPreview,
        texts: this.limitedTexts
      }
    },
    duplicateMicronation() {
      const enteredName = this.formPlaceholders.newEntryName.trim()
      if (this.entryType !== ENTRY_TYPE_VALUES.MICRONATION || !enteredName) return null
      return (
        this.directoryData.find((entry) =>
          (!this.directoryEdit || String(entry.id) !== String(this.editTargetId)) &&
          micronationNameVariants(entry.name).some((name) =>
            matchWholeNameWords(name, enteredName)
          )
        ) || null
      )
    },
    historicalStageDuplicates() {
      const normalize = (value) => String(value || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLocaleLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, ' ')
        .trim()
      const optionsByName = new Map()
      for (const option of this.reusableStageOptions) {
        const key = normalize(option.stageName || option.displayName)
        if (!key) continue
        if (!optionsByName.has(key)) optionsByName.set(key, [])
        optionsByName.get(key).push(option)
      }
      return (this.historyLineage?.nodes || []).flatMap((node) => {
        if (node.occurrence || node.ref || node.contextOnly || node.sourceEntryId || node.reusableId) return []
        const name = String(node.nameMain || '').trim()
        const options = optionsByName.get(normalize(name)) || []
        return options.length ? [{ lineageId: node.lineageId, name, options }] : []
      })
    },
    integratedDirectoryEntries() {
      return [...new Set((this.historyLineage?.nodes || [])
        .filter((node) => node.sourceEntryId)
        .map((node) => {
          const option = this.reusableStageOptions.find((item) => String(item.sourceEntryId) === String(node.sourceEntryId))
          const owner = [
            ...(this.micronationsDirectory || []),
            ...(this.organizationsDirectory || []),
            ...(Array.isArray(this.directoryData) ? this.directoryData : [])
          ].find((entry) => String(entry.id || '') === String(node.sourceEntryId))
          return owner?.name
            ? `${owner.name.main || ''}${owner.name.title ? `, ${owner.name.title}` : ''}`
            : option?.displayName || node.nameMain
        })
        .filter(Boolean))]
    },
    reusableStageOptions() {
      const extra = Array.isArray(this.directoryData) ? this.directoryData : []
      const directories = this.entryType === ENTRY_TYPE_VALUES.MICRONATION
        ? { micronations: [...(this.micronationsDirectory || []), ...extra], organizations: [] }
        : { micronations: [], organizations: [...(this.organizationsDirectory || []), ...extra] }
      const pendingProjectEntryIds = new Set(
        (Array.isArray(this.initialEntry?.historicalProject?.entries) ? this.initialEntry.historicalProject.entries : [])
          .map((entry) => String(entry?.id || ''))
          .filter(Boolean)
      )
      return collectReusablePeriods(directories)
        .filter((option) => !this.editTargetId || String(option.ownerId) !== String(this.editTargetId))
        .filter((option) => !pendingProjectEntryIds.has(String(option.ownerId)))
        .map((option) => ({
          ...option,
          key: option.id,
          value: option.id,
          label: option.label,
          image: option.image
        }))
    }
  },
  methods: {
    stageRequiredFieldsText(fields) {
      return (fields || []).map((field) => this.stageRequiredFieldLabel(field)).join(', ')
    },
    stageRequiredFieldLabel(field) {
      if (field === 'image') {
        return this.$t(ENTRY_TYPE_CONFIG_VALUES[this.entryType].imageTranslationKey)
      }
      const key = STAGE_REQUIRED_FIELD_LABEL_KEYS[field]
      if (!key) return field
      const label = this.$t(key)
      return field === 'dissolution' ? `${label}*` : label
    },
    requiredStageErrorText() {
      return (this.stageRequiredErrors || []).map((issue) => {
        const fields = Array.isArray(issue.fields) ? issue.fields : []
        return `${issue.name}${issue.title ? `, ${issue.title}` : ''}: ${fields.map((field) => this.stageRequiredFieldLabel(field)).join(', ')}`
      }).join('; ')
    },
    updateEnhancedImage(value) {
      this.formPlaceholders.newEntryEnhancedFlag = String(value || '').trim()
    },
    updateModerationCurrentImage(change) {
      if (!this.isModerationEditor) return
      this.editImageValue = String(change?.url || '').trim()
      this.$emit('edit-image-change', change)
    },
    resolveMembershipNames() {
      const directory = this.organizationsDirectory
      if (this.entryType !== ENTRY_TYPE_VALUES.MICRONATION || !directory?.length) return
      const memberships = this.formPlaceholders.newEntryMemberships
      if (!Array.isArray(memberships)) return
      const byName = new Map()
      for (const organization of directory) {
        for (const name of [organization.name?.main, organization.name?.mainAlt]) {
          if (name) byName.set(name, [...(byName.get(name) || []), organization.id])
        }
      }
      const otmu = directory.find(organization => organization.name?.main === 'Organización Transcontinental de Micronaciones Unidas')
      if (otmu) byName.set('OMENU', [otmu.id])
      const oam = directory.find(organization => organization.name?.main === 'Organisation of Active Micronations')
      if (oam) byName.set('OAM', [oam.id])
      const umOrganizations = directory.filter(organization => /^United Micronations \((2004|2015)\)$/.test(organization.name?.main || ''))
      const entryYear = this.foundationDate instanceof Date && !Number.isNaN(this.foundationDate.getTime())
        ? this.foundationDate.getUTCFullYear()
        : null
      const resolved = memberships.map(value => {
        const matches = byName.get(value)
        if (value === 'UM' && entryYear && umOrganizations.length) {
          return umOrganizations.reduce((closest, organization) => {
            const year = Number(organization.name.main.match(/\((\d{4})\)$/)?.[1])
            const closestYear = Number(closest.name.main.match(/\((\d{4})\)$/)?.[1])
            return Math.abs(year - entryYear) < Math.abs(closestYear - entryYear) ? organization : closest
          }).id
        }
        return matches?.length === 1 ? matches[0] : value
      })
      const next = [...new Set(resolved)]
      if (next.length === memberships.length && next.every((value, index) => value === memberships[index])) return
      memberships.splice(0, memberships.length, ...next)
    },
    setPlaceholderField(key, value) {
      this.formPlaceholders[key] = value
    },
    updateCurrentStageDraft(value) {
      value = { ...value, flagMode: 'url', inheritAdditional: false }
      this.currentStageDraft = value
      const placeholders = this.formPlaceholders
      placeholders.newEntryName = value.nameMain || ''
      placeholders.newEntryTitle = value.nameTitle || ''
      placeholders.newEntryNameAlt = value.nameAlt || ''
      placeholders.newEntryAltNames = [...(value.altNames || [])]
      placeholders.newEntryFlag = value.flagUrl || ''
      if (this.isModerationEditor && this.editImageValue !== placeholders.newEntryFlag) {
        this.editImageValue = placeholders.newEntryFlag
        this.$emit('edit-image-change', { mode: 'url', url: this.editImageValue })
      }
      placeholders.newEntryMotto = value.motto || ''
      placeholders.newEntryCapital = value.capital || ''
      placeholders.newEntryCurrency = value.currency || ''
      placeholders.newEntryLanguages = [...(value.languages || [])]
      placeholders.newEntryMemberships = [...(value.memberships || [])]
      placeholders.newEntryMembers = [...(value.members || [])]
      placeholders.newEntryEmails = [...(value.contactInfo || [])]
      placeholders.newEntryWebsites = [...(value.websites || [])]
      placeholders.newEntryTypePhysical = Boolean(value.typePhysical)
      placeholders.newEntryTypeDigital = Boolean(value.typeDigital)
      placeholders.newEntryTypeFictional = Boolean(value.typeFictional)
      this.physicalType = Boolean(value.typePhysical)
      this.foundationDate = value.from || null
      this.dissolutionDate = value.to || null
      this.uncertainFields = [...(value.uncertain || [])]
      if (value.location) this.locationPickerMarkerPosition = [Number(value.location.longitude || 0), Number(value.location.latitude || 0)]
      this.displayImage(value.flagUrl || '')
    },
    removeCurrentStage(replacementId) {
      const nextId = String(replacementId || createFirestoreStyleId())
      const candidate = (this.historyLineage?.nodes || []).find((node) =>
        String(node.lineageId) === nextId
      )
      const source = candidate?.occurrence
        ? (this.historyLineage?.nodes || []).find((node) =>
            !node.occurrence && String(node.lineageId) === String(candidate.occurrenceStageId)
          )
        : candidate
      let promoted = source ? { ...source } : blankPeriodDraft()
      if (source?.ref) {
        const directories = {
          micronations: this.micronationsDirectory || [],
          organizations: this.organizationsDirectory || []
        }
        const reference = findPeriodById(source.ref, null, directories)
        const resolved = reference
          ? resolvePeriod(reference.owner, reference.period, directories)
          : null
        if (resolved) promoted = periodToDraft(resolved, inheritedPeriodFields(this.initialEntry))
      }
      const occurrence = candidate?.occurrence ? candidate : null
      const value = {
        ...blankPeriodDraft(),
        ...promoted,
        id: nextId,
        lineageId: nextId,
        ref: '',
        entryId: this.entryId,
        from: occurrence?.from ?? candidate?.from ?? promoted.from ?? null,
        to: occurrence?.to ?? candidate?.to ?? promoted.to ?? null,
        flagUrl: promoted.flagUrl || source?.flagUrl || this.formPlaceholders.newEntryFlag || '',
        flagMode: 'url',
        inheritAdditional: false
      }
      this.currentStageId = nextId
      this.updateCurrentStageDraft(value)
    },
    isPublishedFieldChanged(field) {
      if (!this.isModerationEditor) return false
      return publishedFieldChanged(
        this.submittedEntry || this.initialEntry || {},
        this.publishedEntry,
        field
      )
    },
    async addEntry() {
      if (!this.isModerationEditor && !this.passedRecaptcha) return
      if (this.usesHistoricalLineage && (this.stageRequiredErrors || []).length) {
        return notify({
          title: this.$t(this.isModerationEditor ? 'entryForm.messages.cannotSave' : 'entryForm.messages.submitError'),
          text: this.$t('entryForm.messages.incompleteStages', { details: this.requiredStageErrorText() }),
          type: 'error'
        })
      }

      if (this.isModerationEditor) return this.submitModerationCorrections()
      if (this.limited) return this.submitLimitedEntry()

      if (this.isSubmitting) return

      if (this.usesHistoricalLineage && !this.$refs.historicalLineageCanvas?.validateGraph()) {
        return notify({
          title: this.$t('entryForm.messages.submitError'),
          text: this.$t('entryForm.periods.unlinkedStages'),
          type: 'error'
        })
      }

      if (this.formPlaceholders.newEntryWebsites.length === 0) {
        return notify({
          title: this.$t('entryForm.messages.submitError'),
          text: this.$t('entryForm.messages.missingSource'),
          type: 'error'
        })
      }

      if (this.formPlaceholders.newEntryLanguages.length === 0) {
        return notify({
          title: this.$t('entryForm.messages.submitError'),
          text: this.$t('entryForm.messages.missingLanguages'),
          type: 'error'
        })
      }

      const submittedImageUrl = String(this.formPlaceholders.newEntryFlag || '').trim()
      const submittedEnhancedUrl = String(
        this.formPlaceholders.newEntryEnhancedFlag || ''
      ).trim()
      if (
        !this.isValidImageUrl(submittedImageUrl) ||
        !this.isValidImageUrl(submittedEnhancedUrl)
      ) {
        return notify({
          title: this.$t('entryForm.messages.submitError'),
          text: this.$t('entryForm.messages.invalidImageUrl'),
          type: 'error'
        })
      }

      const duplicateEntry =
        !this.directoryEdit && this.searchElement(this.formPlaceholders.newEntryName)
      if (duplicateEntry && !this.confirmDuplicateSubmission()) return

      this.isSubmitting = true
      try {
        const entryData = await this.buildSubmissionEntryData()
        await createGitHubIssue(
          entryData,
          this.entryType,
          this.directoryEdit ? { editTargetId: this.editTargetId } : {}
        )
        this.successNotification()
        this.$emit('submission-success')
      } catch (error) {
        console.error('Error submitting entry:', error)
        notify({
          title: this.$t('entryForm.messages.submitError'),
          text: error.message || this.$t('entryForm.messages.failedSubmit'),
          type: 'error'
        })
      } finally {
        this.isSubmitting = false
      }
    },
    async submitLimitedEntry() {
      const cleanName = this.formPlaceholders.newEntryName.trim()
      if (!cleanName) return
      if (!this.limitedTexts.length) {
        return notify({
          title: this.$t('entryForm.messages.submitError'),
          text: this.$t('newEntry.limitedEntryForm.atLeastOneText'),
          type: 'error'
        })
      }
      if (
        this.searchElement(cleanName) &&
        !this.confirmDuplicateSubmission()
      ) return
      this.isSubmitting = true
      try {
        const entryData = {
          id: createFirestoreStyleId(),
          name:
            this.entryType === ENTRY_TYPE_VALUES.MICRONATION
              ? { main: cleanName, title: this.formPlaceholders.newEntryTitle.trim() }
              : { main: cleanName },
          texts: [...this.limitedTexts],
          limited: true,
          uncertain: [],
          author: auth.currentUser?.uid || ''
        }
        const imageField = ENTRY_TYPE_CONFIG_VALUES[this.entryType].imageField
        const imageValue = String(this.formPlaceholders.newEntryFlag || '').trim()
        if (imageValue && !this.isValidImageUrl(imageValue)) {
          return notify({
            title: this.$t('entryForm.messages.submitError'),
            text: this.$t('entryForm.messages.invalidImageUrl'),
            type: 'error'
          })
        }
        if (imageValue) entryData[imageField] = imageValue
        await createGitHubIssue(entryData, this.entryType, { limited: true })
        this.successNotification()
        this.$emit('submission-success')
      } catch (error) {
        console.error('Error submitting limited entry:', error)
        notify({
          title: this.$t('entryForm.messages.submitError'),
          text: error.message || this.$t('entryForm.messages.failedSubmit'),
          type: 'error'
        })
      } finally {
        this.isSubmitting = false
      }
    },
    submitModerationCorrections() {
      if (!this.formPlaceholders.newEntryName.trim()) {
        return notify({
          title: this.$t('entryForm.messages.cannotSave'),
          text: this.$t('entryForm.messages.nameRequired'),
          type: 'error'
        })
      }
      if (this.limited) {
        this.$emit('save-corrections', {
          name:
            this.entryType === ENTRY_TYPE_VALUES.MICRONATION
              ? {
                  ...(this.initialEntry?.name || {}),
                  main: this.formPlaceholders.newEntryName,
                  title: this.formPlaceholders.newEntryTitle
                }
              : { ...(this.initialEntry?.name || {}), main: this.formPlaceholders.newEntryName },
          texts: [...this.limitedTexts],
          limited: true,
          uncertain: [],
          [ENTRY_TYPE_CONFIG_VALUES[this.entryType].imageField]:
            this.formPlaceholders.newEntryFlag || ''
        })
        return
      }
      if (!this.formPlaceholders.newEntryLanguages.length) {
        return notify({
          title: this.$t('entryForm.messages.cannotSave'),
          text: this.$t('entryForm.messages.languageRequired'),
          type: 'error'
        })
      }
      if (!this.formPlaceholders.newEntryWebsites.length) {
        return notify({
          title: this.$t('entryForm.messages.cannotSave'),
          text: this.$t('entryForm.messages.sourceRequired'),
          type: 'error'
        })
      }
      if (!this.$refs.historicalLineageCanvas?.validateGraph()) {
        return notify({
          title: this.$t('entryForm.messages.cannotSave'),
          text: this.$t('entryForm.periods.unlinkedStages'),
          type: 'error'
        })
      }
      const entryData = {
        name:
          this.entryType === ENTRY_TYPE_VALUES.MICRONATION
            ? {
                main: this.formPlaceholders.newEntryName,
                title: this.formPlaceholders.newEntryTitle,
                alt: [...(this.formPlaceholders.newEntryAltNames || [])]
              }
            : {
                main: this.formPlaceholders.newEntryName,
                mainAlt: this.formPlaceholders.newEntryNameAlt
              },
        motto: this.formPlaceholders.newEntryMotto,
        languages: [...this.formPlaceholders.newEntryLanguages],
        contactInfo: [...this.formPlaceholders.newEntryEmails],
        websites: [...this.formPlaceholders.newEntryWebsites],
        uncertain: [...this.uncertainFields],
        foundationDate: this.foundationDate
          ? { seconds: Math.floor(new Date(this.foundationDate).getTime() / 1000) }
          : null,
        dissolutionDate: this.dissolutionDate
          ? { seconds: Math.floor(new Date(this.dissolutionDate).getTime() / 1000) }
          : null
      }
      const currentImagePath = String(
        (this.isModerationEditor ? this.editImageValue : this.formPlaceholders.newEntryFlag) || ''
      ).trim() || null
      entryData.historicalLineage = buildHistoricalLineagePayload(this.lineagePayloadContext, currentImagePath)
      delete entryData.periods
      if (this.entryType === ENTRY_TYPE_VALUES.MICRONATION) {
        entryData.type = this.checkTypes
        entryData.capital = this.formPlaceholders.newEntryCapital
        entryData.currency = this.formPlaceholders.newEntryCurrency
        entryData.memberships = [...this.formPlaceholders.newEntryMemberships]
        entryData.constituentOf = serializeConstituentOfList(this.currentStageDraft?.constituentOf)
        entryData.location = this.physicalType
          ? {
              latitude: Number(this.locationPickerMarkerPosition[1]),
              longitude: Number(this.locationPickerMarkerPosition[0])
            }
          : null
      }
      if (this.entryType === ENTRY_TYPE_VALUES.ORGANIZATION) {
        entryData.members = [...this.formPlaceholders.newEntryMembers]
      }
      if (this.userIsModerator) {
        const enhancedField = ENTRY_TYPE_CONFIG_VALUES[this.entryType].imageField === 'flag' ? 'flagEnhanced' : 'logoEnhanced'
        entryData[enhancedField] = this.formPlaceholders.newEntryEnhancedFlag?.trim() || ''
      }
      const project = buildHistoricalProjectPayload(this.lineagePayloadContext, {
        ...entryData,
        id: this.entryId,
        author: this.initialEntry?.author || ''
      }, currentImagePath)
      entryData.historicalLineage = project.entries[0].historicalLineage
      entryData.historicalProject = project.entries.length > 1
        ? { ...project, primaryEntryId: this.entryId }
        : null
      this.$emit('save-corrections', removeProjectedStageFields(entryData))
    },
    async buildSubmissionEntryData() {
      // Prepare entry data
      const entryData = {
        ...(this.directoryEdit ? JSON.parse(JSON.stringify(this.initialEntry || {})) : {}),
        id: this.entryId,
        name:
          this.entryType === ENTRY_TYPE_VALUES.MICRONATION
            ? {
                main: this.formPlaceholders.newEntryName,
                title: this.formPlaceholders.newEntryTitle,
                titleAlt: this.formPlaceholders.newEntryTitleAlt,
                alt: [...(this.formPlaceholders.newEntryAltNames || [])]
              }
            : {
                main: this.formPlaceholders.newEntryName,
                mainAlt: this.formPlaceholders.newEntryNameAlt
              },
        motto: this.formPlaceholders.newEntryMotto,
        languages: this.formPlaceholders.newEntryLanguages,
        contactInfo: this.formPlaceholders.newEntryEmails,
        websites: this.formPlaceholders.newEntryWebsites,
        uncertain: [...this.uncertainFields],
        author: auth.currentUser.uid,
        foundationDate: this.foundationDate,
        dissolutionDate: this.dissolutionDate
          ? { seconds: Math.floor(new Date(this.dissolutionDate).getTime() / 1000) }
          : null
      }

      if (this.entryType === ENTRY_TYPE_VALUES.MICRONATION) {
        entryData.type = this.checkTypes
        entryData.capital = this.formPlaceholders.newEntryCapital
        entryData.currency = this.formPlaceholders.newEntryCurrency
        entryData.memberships = this.formPlaceholders.newEntryMemberships
        entryData.constituentOf = serializeConstituentOfList(this.currentStageDraft?.constituentOf)

        entryData.location = this.physicalType
          ? {
              latitude: this.locationPickerMarkerPosition[1],
              longitude: this.locationPickerMarkerPosition[0]
            }
          : null

      }
      if (this.entryType === ENTRY_TYPE_VALUES.ORGANIZATION) {
        entryData.members = [...this.formPlaceholders.newEntryMembers]
      }
      const imageValue = String(this.formPlaceholders.newEntryFlag || '').trim()
      if (imageValue) {
        entryData[ENTRY_TYPE_CONFIG_VALUES[this.entryType].imageField] = imageValue
      }

      if (this.userIsModerator) {
        const enhancedField = ENTRY_TYPE_CONFIG_VALUES[this.entryType].imageField === 'flag' ? 'flagEnhanced' : 'logoEnhanced'
        entryData[enhancedField] = this.formPlaceholders.newEntryEnhancedFlag?.trim() || ''
      }
      const currentImagePath =
        String(this.formPlaceholders.newEntryFlag || '').trim() || null
      if (this.usesHistoricalLineage) {
        entryData.historicalLineage = buildHistoricalLineagePayload(this.lineagePayloadContext, currentImagePath)
        delete entryData.periods
      }

      await this.attachAiReview(entryData)

      if (this.isProjectEntryMode) {
        const project = buildHistoricalProjectPayload(this.lineagePayloadContext, entryData, currentImagePath)
        entryData.historicalLineage = project.entries[0].historicalLineage
        if (project.entries.length > 1) entryData.historicalProject = project
        else delete entryData.historicalProject
      }

      return removeProjectedStageFields(entryData)
    },
    async attachAiReview(entryData) {
      // Add an optional AI triage note; it never makes the moderation decision.
      // Moderators don't need automated triage on their own submissions.
      if (this.userIsModerator) return
      const reviewEntry = { ...entryData }
      delete reviewEntry.author
      delete reviewEntry.flagFile
      delete reviewEntry.flagEnhancedFile
      delete reviewEntry.logoFile
      try {
        const reviewResponse = await fetch('/api/ai-assistant', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'review',
            entryType: this.entryType,
            entry: reviewEntry
          })
        })
        const reviewPayload = await reviewResponse.json().catch(() => ({}))
        if (!reviewResponse.ok) {
          throw new Error(
            reviewPayload.error ||
              `AI preliminary review failed (HTTP ${reviewResponse.status}).`
          )
        }
        if (!reviewPayload.review || !Array.isArray(reviewPayload.review.checks)) {
          throw new Error('The AI preliminary review returned an invalid response.')
        }
        entryData.aiReview = reviewPayload.review
      } catch (reviewError) {
        console.warn(
          'AI preliminary review was unavailable; submitting without it.',
          reviewError
        )
      }
    },
    searchElement(value) {
      const normalizedName = value.trim().toLocaleLowerCase()
      return this.directoryData.find((entry) => {
        if (this.entryType === ENTRY_TYPE_VALUES.MICRONATION) {
          return micronationNameVariants(entry.name).some((name) =>
            matchWholeNameWords(name, normalizedName)
          )
        }
        return entry.name?.main?.trim().toLocaleLowerCase() === normalizedName
      })
    },
    confirmDuplicateSubmission() {
      return window.confirm(
        `${this.$t('entryForm.messages.duplicateEntry')}\n\n${this.$t('entryForm.messages.submitDuplicateAnyway')}`
      )
    },
    handlePreviewStageSelected(node) {
      if (!this.isProjectEntryMode || !node?.lineageId) return
      const graphNodes = [...(this.historyLineage?.nodes || [])]
      if (!graphNodes.some((item) => String(item.lineageId) === String(this.currentStageId))) {
        graphNodes.push({ ...this.currentStageDraft, lineageId: String(this.currentStageId) })
      }
      const terminalIds = historicalLineageTerminalIds(
        graphNodes,
        this.historyLineage?.links || [],
        this.currentStageId
      )
      const selectedId = String(node.lineageId)
      if (terminalIds.has(selectedId)) {
        const entry = this.projectPreviewEntries.find((candidate) =>
          String(candidate.historicalLineage?.currentId) === selectedId
        )
        this.previewEntryId = entry?.id || (selectedId === String(this.currentStageId) ? String(this.entryId) : selectedId)
        return
      }
      const reachableTerminals = reachableLineageTerminalIds(
        selectedId,
        terminalIds,
        this.historyLineage?.links || [],
        this.currentStageId
      )
      if (reachableTerminals.has(String(this.previewEntryId))) return
      const selectedTerminal = reachableTerminals.has(String(this.currentStageId))
        ? String(this.currentStageId)
        : [...reachableTerminals][0]
      if (selectedTerminal) {
        const entry = this.projectPreviewEntries.find((candidate) =>
          String(candidate.historicalLineage?.currentId) === selectedTerminal
        )
        this.previewEntryId = entry?.id || (selectedTerminal === String(this.currentStageId) ? String(this.entryId) : selectedTerminal)
      }
    },
    projectPreviewEntryLabel(entry, index) {
      const name = typeof entry?.name === 'string'
        ? entry.name.trim()
        : String(entry?.name?.main || entry?.name?.mainAlt || '').trim()
      if (name) return name
      return index === 0
        ? this.$t('entryForm.periods.unnamedEntry')
        : this.$t('entryForm.periods.unnamedEntryNumber', { number: index + 1 })
    },
    async checkRecaptcha(value) {
      this.passedRecaptcha = value
    },
    activateTooltip(tooltipIndex, title, event) {
      this.tooltipDisplay = true
      this.tooltipPosition = calculateTooltipPosition(
        { x: event.clientX, y: event.clientY },
        {
          width: TOOLTIP_WIDTH,
          offsetX: TOOLTIP_MIN_OFFSET,
          offsetY: TOOLTIP_MIN_OFFSET,
          margin: TOOLTIP_MIN_OFFSET,
          rightInset: 0,
          maxTopRatio: TOOLTIP_MAX_TOP_RATIO
        }
      )
      this.tooltipTitle = this.$t(`entryForm.tooltipTitles.${TOOLTIP_TITLE_KEYS[title] || 'name'}`)
      this.activeTooltipText = tooltipIndex
    },
    deactivateTooltip() {
      this.tooltipDisplay = false
      this.tooltipPosition = {
        x: 0,
        y: 0
      }
    },
    successNotification() {
      notify({
        title: this.$t(
          this.directoryEdit
            ? 'entryForm.messages.editSubmitted'
            : 'entryForm.messages.submissionSuccessful'
        ),
        text: this.directoryEdit
          ? this.$t('entryForm.messages.editAwaitingApproval')
          : this.$t('entryForm.messages.entryAwaitingApproval'),
        type: 'success'
      })
    },
    displayImage(value) {
      this.flagPreview = value?.trim() || ''
      this.flagImageLoading = Boolean(this.flagPreview)
      clearTimeout(this.flagImageLoadingTimeout)
      this.flagImageLoadingTimeout = this.flagImageLoading
        ? setTimeout(() => {
            this.flagImageLoading = false
            this.flagImageLoadingTimeout = null
          }, IMAGE_LOADING_TIMEOUT_MS)
        : null
    },
    finishFlagImageLoading() {
      this.flagImageLoading = false
      clearTimeout(this.flagImageLoadingTimeout)
      this.flagImageLoadingTimeout = null
    },
    scheduleImagePreview(value) {
      this.displayImage(value)
    },
    clearEntryImage() {
      this.formPlaceholders.newEntryFlag = ''
      this.flagPreview = ''
      this.finishFlagImageLoading()
    },
    isValidImageUrl(value) {
      const url = value?.trim()
      if (!url || url.startsWith('/')) return true
      try {
        return ['http:', 'https:'].includes(new URL(url).protocol)
      } catch {
        return false
      }
    }
  }
}
</script>

<style scoped src="../../styles/components/NewEntryForm.css"></style>
