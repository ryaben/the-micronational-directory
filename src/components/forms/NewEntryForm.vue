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
  },
  supranationalMicronations: {
    type: Array,
    required: false,
    default: store.getters.micronations.filter((element) => element.supranational)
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
      :class="{ 'new-entry-container--moderation': isModerationEditor, 'new-entry-container--unified': unifiedStageForm }"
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
        <h2 v-if="!isModerationEditor" class="new-entry-form-heading">{{ $t(entryFormTitleKey) }}</h2>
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
              :current-stage="unifiedStageForm ? currentStageDraft : null"
              :inherited-values="inheritedPeriodValues"
              :dark="theme === 'dark'"
              :micronations-directory="micronationsDirectory"
              :organizations-directory="organizationsDirectory"
              :visible-organizations="visibleOrganizations"
              :supranational-micronations="supranationalMicronations"
              :project-preview-micronations-directory="projectPreviewMicronationsDirectory"
              :project-preview-organizations-directory="projectPreviewOrganizationsDirectory"
              :reusable-stages="reusableStageOptions"
              :entry-context="lineageEntryContext"
              @update:history-open="historyOpen = $event"
              @update:preview-entry-id="previewEntryId = $event"
              @update:current-stage="updateCurrentStageDraft"
              @current-image-change="updateModerationCurrentImage"
              @update:current-enhanced-image="updateEnhancedImage"
              @set-current-unified="handleSetCurrent"
              @set-current-edit="setCurrentFromStage"
              @select-stage="handlePreviewStageSelected"
              @activate-tooltip="activateTooltip"
            />

            <FormAlert v-if="integratedDirectoryEntries.length" class="wide-row integrated-entry-warning" variant="warning">
              <template #title>{{ $t('entryForm.periods.integratedEntriesTitle') }}</template>
              <template #description>{{ $t('entryForm.periods.integratedEntriesDescription', { entries: integratedDirectoryEntries.join(', ') }) }}</template>
            </FormAlert>

            <div class="wide-row">
              <FormAlert v-if="usesHistoricalLineage && stageRequiredErrors.length" class="stage-required-error" variant="warning">
                <template #title>{{ $t('entryForm.messages.incompleteStagesTitle') }}</template>
                <template #description>{{ $t('entryForm.messages.incompleteStagesIntro') }}</template>
                <ul>
                  <li v-for="issue in stageRequiredErrors" :key="issue.name">
                    <strong>{{ issue.name }}</strong>: <template v-if="issue.unlinked">{{ $t('entryForm.periods.unlinkedFromLineage') }}<template v-if="issue.fields.length">; </template></template>{{ stageRequiredFieldsText(issue.fields) }}.
                  </li>
                </ul>
              </FormAlert>
              <Recaptcha v-if="!isModerationEditor" @checkbox="checkRecaptcha" />
              <button
                id="addEntryButton"
                type="submit"
                :disabled="
                  isModerationEditor ? saving || imageProcessing || stageRequiredErrors.length > 0 : !passedRecaptcha || isSubmitting || (usesHistoricalLineage && stageRequiredErrors.length > 0)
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
  PERIOD_ADDITIONAL_FIELDS,
  periodToDraft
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
  buildHistoricalProjectPayload,
  draftToPeriodPayload
} from '../../utils/entryLineagePayloads.js'
import { constituentOfDraftList, serializeConstituentOfList } from '../../utils/constituentOf.js'
import { publishedFieldChanged } from '../../utils/publishedFieldChanges.js'
import { buildTooltipTexts } from '../../utils/entryTooltips.js'
import { createGitHubIssue, extractBase64Image } from '../../utils/githubFunctions.js'
import { createFirestoreStyleId } from '../../utils/firestoreStyleId.js'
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

export default {
  name: 'NewEntryForm',
  data() {
    const entry = this.initialEntry || {}
    const location = entry.location || {}
    const foundationDate = entry.foundationDate
    const foundationSeconds = foundationDate?._seconds ?? foundationDate?.seconds
    const dissolutionDate = entry.dissolutionDate
    const dissolutionSeconds = dissolutionDate?._seconds ?? dissolutionDate?.seconds
    const currentStageId = resolveCurrentStageId(entry, this.editTargetId, createFirestoreStyleId())
    const localStageIds = new Set(
      (entry.historicalLineage?.stages || [])
        .map((stage) => String(stage.id || stage.period?.id || stage.period?.ref || ''))
        .filter(Boolean)
    )
    const shouldExpandLineage = Boolean(
      !this.limited &&
      (this.directoryEdit || (this.isModerationEditor && this.publishedEntry))
    )
    const expandedEntry = shouldExpandLineage
      ? expandConnectedHistoricalLineage(entry, {
          micronations: this.micronationsDirectory || [],
          organizations: this.organizationsDirectory || []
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
      foundationDate:
        foundationDate == null
          ? null
          : foundationSeconds != null
          ? new Date(foundationSeconds * 1000)
          : new Date(foundationDate),
      dissolutionDate:
        dissolutionDate == null
          ? null
          : dissolutionSeconds != null
          ? new Date(dissolutionSeconds * 1000)
          : new Date(dissolutionDate),
      flagPreview: entry.flag || entry.logo || '',
      flagImageLoading: false,
      flagImageLoadingTimeout: null,
      limitedTexts: Array.isArray(entry.texts) ? [...entry.texts] : [],
      editImageValue: entry.flag || entry.logo || '',
      passedRecaptcha: false,
      isSubmitting: false,
      locationPickerMarkerPosition: [
        Number(location.longitude ?? 0),
        Number(location.latitude ?? 0)
      ],
      physicalType: (entry.type || []).includes(MICRONATION_ENTRY_TYPES.PHYSICAL),
      uncertainFields: Array.isArray(entry.uncertain) ? [...entry.uncertain] : [],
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
      previewEntryId: currentStageId,
      historyLineage: lineageDraft,
      currentStageDraft: {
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
      handler(directory) {
        if (this.entryType !== ENTRY_TYPE_VALUES.MICRONATION || !directory?.length) return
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
        const memberships = this.formPlaceholders.newEntryMemberships.map(value => {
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
        this.formPlaceholders.newEntryMemberships.splice(0, this.formPlaceholders.newEntryMemberships.length, ...new Set(memberships))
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
      const stages = (this.historyLineage?.nodes || []).map((node) => ({
        period: {
          constituentOf: node.constituentOf,
          foundationDate: node.from ?? node.foundationDate ?? null,
          dissolutionDate: node.to ?? node.dissolutionDate ?? null
        }
      }))
      stages.push({
        current: true,
        period: {
          constituentOf: this.currentStageDraft?.constituentOf,
          foundationDate: this.currentStageDraft?.from ?? this.foundationDate ?? null,
          dissolutionDate: this.currentStageDraft?.to ?? this.dissolutionDate ?? null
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
        id: this.currentStageId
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
      return buildHistoricalProjectPayload(this.lineagePayloadContext, this.primaryEntryPreviewInfo, this.flagPreview).entries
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
      if (currentFields.length) issues.push({ name: currentName || this.$t('entryForm.periods.stageWithoutName'), fields: currentFields })

      const directories = { micronations: this.micronationsDirectory || [], organizations: this.organizationsDirectory || [] }
      const drafts = this.historyLineage?.nodes || []
      let links = (this.historyLineage?.links || []).map((link) => ({
        from: link.from === '$current' || link.from === this.historyLineage?.currentStageId ? this.currentStageId : link.from,
        to: link.to === '$current' || link.to === this.historyLineage?.currentStageId ? this.currentStageId : link.to
      }))
      const terminalIds = new Set([this.currentStageId, ...drafts.filter((draft) => draft.current).map((draft) => draft.lineageId)])
      const connected = new Set(terminalIds)
      let frontier = new Set(terminalIds)
      while (frontier.size) {
        const previous = links.filter((link) => frontier.has(link.to)).map((link) => link.from).filter((id) => !connected.has(id))
        if (!previous.length) break
        previous.forEach((id) => connected.add(id))
        frontier = new Set(previous)
      }

      for (const draft of drafts) {
        const reference = draft.ref ? findPeriodById(draft.ref, null, directories) : null
        const resolvedReference = reference ? resolvePeriod(reference.owner, reference.period, directories) : null
        const option = draft.ref ? this.reusableStageOptions.find((item) => item.value === draft.ref) : null
        const stageName = String(draft.nameMain || resolvedReference?.name?.main || option?.displayName || '').trim()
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
        if (!draft.current && timestampSeconds(draft.to ?? referenceEnd) == null) missing.push('dissolution')
        if (!stageImage || !this.isValidImageUrl(String(stageImage))) missing.push('image')
        if (!Array.isArray(stageLanguages) || !stageLanguages.some((value) => String(value).trim())) missing.push('languages')
        if (!Array.isArray(stageSources) || !stageSources.some((value) => String(value).trim())) missing.push('sources')
        const unlinked = !connected.has(draft.lineageId)
        if (missing.length || unlinked) issues.push({ name: stageName || this.$t('entryForm.periods.stageWithoutName'), fields: missing, unlinked })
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
        constituentOf: this.currentStageDraft?.constituentOf || null,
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
        if (node.ref || node.contextOnly || node.sourceEntryId || node.reusableId) return []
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
          return option?.ownerName || option?.displayName || node.nameMain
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
      return this.stageRequiredErrors.map((issue) => `${issue.name}: ${issue.fields.map((field) => this.stageRequiredFieldLabel(field)).join(', ')}`).join('; ')
    },
    updateEnhancedImage(value) {
      this.formPlaceholders.newEntryEnhancedFlag = String(value || '').trim()
    },
    updateModerationCurrentImage(change) {
      if (!this.isModerationEditor) return
      this.editImageValue = String(change?.url || '').trim()
      this.$emit('edit-image-change', change)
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
    setCurrentFromStage(node) {
      if (!node?.lineageId || !this.historyLineage?.nodes?.some((item) => item.lineageId === node.lineageId)) return
      if (this.isProjectEntryMode && !node.promoteSuccessor) {
        this.historyLineage = {
          ...this.historyLineage,
          nodes: this.historyLineage.nodes.map((item) =>
            item.lineageId === node.lineageId ? { ...item, current: true } : item
          )
        }
        return
      }
      const currentRootIds = new Set([String(this.currentStageId), String(this.historyLineage.currentStageId || this.currentStageId), '$current'])
      const visited = new Set()
      const frontier = [String(node.lineageId)]
      let reachesCurrent = false
      while (frontier.length) {
        const id = frontier.pop()
        if (currentRootIds.has(String(id))) {
          reachesCurrent = true
          break
        }
        if (visited.has(String(id))) continue
        visited.add(String(id))
        for (const link of this.historyLineage.links || []) {
          if (String(link.from) === String(id)) frontier.push(String(link.to))
        }
      }
      if (!reachesCurrent) {
        const forwardFrontier = [String(this.currentStageId)]
        const forwardVisited = new Set()
        while (forwardFrontier.length) {
          const id = forwardFrontier.pop()
          if (id === String(node.lineageId)) {
            reachesCurrent = true
            break
          }
          if (forwardVisited.has(id)) continue
          forwardVisited.add(id)
          for (const link of this.historyLineage.links || []) {
            if (String(link.from) === id) forwardFrontier.push(String(link.to))
          }
        }
      }
      if (!reachesCurrent) {
        const hasSuccessor = (this.historyLineage.links || []).some((link) => String(link.from) === String(node.lineageId))
        if (!node.ref && !hasSuccessor && !this.isModerationEditor && (this.initialEntry || this.directoryEdit)) {
          this.markProjectStageCurrent(node)
        }
        return
      }
      const now = new Date()
      const imageField = ENTRY_TYPE_CONFIG_VALUES[this.entryType].imageField
      const currentImage = String(this.formPlaceholders.newEntryFlag || '').trim()
      const promotedId = String(node.lineageId)
      const archivedId = createFirestoreStyleId()
      const archivedCurrent = {
        ...this.currentStageDraft,
        id: archivedId,
        lineageId: archivedId,
        from: this.foundationDate || this.currentStageDraft.from || null,
        to: this.currentStageDraft.to || this.dissolutionDate || node.from || node.foundationDate || now,
        flagMode: 'url',
        flagUrl: currentImage,
        inheritAdditional: false,
        advanced: true
      }
      let promotedPeriod
      if (node.ref) {
        const directories = { micronations: this.micronationsDirectory || [], organizations: this.organizationsDirectory || [] }
        const found = findPeriodById(node.ref, null, directories)
        if (found) promotedPeriod = resolvePeriod(found.owner, found.period, directories)
      } else {
        promotedPeriod = draftToPeriodPayload({ ...node, id: node.id || node.lineageId }, this.lineagePayloadContext, currentImage)
      }
      if (!promotedPeriod || promotedPeriod.ref) return
      const promoted = periodToDraft(promotedPeriod, this.inheritedPeriodValues)
      promoted.from = node.from || node.foundationDate || now
      promoted.to = null
      promoted.flagMode = 'url'
      promoted.flagUrl = String(promotedPeriod[imageField] || promotedPeriod.flag || promotedPeriod.logo || currentImage).trim()
      promoted.inheritAdditional = false
      promoted.advanced = true

      const currentIds = new Set([
        String(this.currentStageId),
        String(this.historyLineage.currentStageId || this.currentStageId),
        '$current'
      ])
      const links = (this.historyLineage.links || [])
        // The promoted node now supplies the root/current data, so it must no
        // longer also exist as a historical card. Preserve its predecessors by
        // connecting them to the archived former current stage.
        .filter((link) => String(link.from) !== promotedId)
        .map((link) => ({
          ...link,
          // Incoming links to the promoted stage now terminate at the root
          // current stage. Links that previously terminated at the old
          // current stage must instead terminate at its archived card.
          from: currentIds.has(String(link.from)) ? archivedId : link.from,
          to: String(link.to) === promotedId
            ? this.currentStageId
            : currentIds.has(String(link.to))
              ? archivedId
              : link.to
        }))
        .filter((link, index, all) =>
          String(link.from) !== String(link.to) &&
          all.findIndex((candidate) => String(candidate.from) === String(link.from) && String(candidate.to) === String(link.to)) === index
        )
      links.push({ from: archivedId, to: this.currentStageId, relation: 'continuity' })
      this.historyLineage = {
        ...this.historyLineage,
        nodes: [
          ...this.historyLineage.nodes.filter((item) => String(item.lineageId) !== promotedId),
          archivedCurrent
        ],
        links
      }
      this.updateCurrentStageDraft(promoted)
    },
    handleSetCurrent(node) {
      if (node?.promoteSuccessor) this.setCurrentFromStage(node)
      else if (this.isProjectEntryMode) this.markProjectStageCurrent(node)
      else this.setCurrentFromStage(node)
    },
    markProjectStageCurrent(node) {
      if (!node?.lineageId || node.ref) return
      this.historyLineage = {
        ...this.historyLineage,
        nodes: this.historyLineage.nodes.map((item) =>
          item.lineageId === node.lineageId ? { ...item, current: !item.current } : item
        )
      }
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
      if (this.usesHistoricalLineage && this.stageRequiredErrors.length) {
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
      if (this.userIsModerator) {
        const enhancedField = ENTRY_TYPE_CONFIG_VALUES[this.entryType].imageField === 'flag' ? 'flagEnhanced' : 'logoEnhanced'
        entryData[enhancedField] = this.formPlaceholders.newEntryEnhancedFlag?.trim() || ''
      }
      const project = buildHistoricalProjectPayload(this.lineagePayloadContext, {
        ...entryData,
        id: this.currentStageId,
        author: this.initialEntry?.author || ''
      }, currentImagePath)
      entryData.historicalProject = project.entries.length > 1
        ? { ...project, primaryEntryId: this.currentStageId }
        : null
      this.$emit('save-corrections', entryData)
    },
    async buildSubmissionEntryData() {
      // Prepare entry data
      const entryData = {
        ...(this.directoryEdit ? JSON.parse(JSON.stringify(this.initialEntry || {})) : {}),
        id: this.currentStageId,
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
        if (project.entries.length > 1) entryData.historicalProject = project
      }

      return entryData
    },
    async attachAiReview(entryData) {
      // Add an optional AI triage note; it never makes the moderation decision.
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
      const terminalIds = new Set([
        String(this.currentStageId),
        ...(this.historyLineage?.nodes || []).filter((item) => item.current).map((item) => String(item.lineageId))
      ])
      const selectedId = String(node.lineageId)
      if (terminalIds.has(selectedId)) {
        this.previewEntryId = selectedId
        return
      }
      const links = this.historyLineage?.links || []
      const visited = new Set()
      const frontier = [selectedId]
      const reachableTerminals = new Set()
      while (frontier.length) {
        const id = frontier.shift()
        if (visited.has(id)) continue
        visited.add(id)
        if (terminalIds.has(id)) reachableTerminals.add(id)
        for (const link of links) {
          if (String(link.from) === id) {
            const target = String(link.to)
            if (terminalIds.has(target)) reachableTerminals.add(target)
            else frontier.push(target)
          }
        }
      }
      if (reachableTerminals.has(String(this.previewEntryId))) return
      if (reachableTerminals.has(String(this.currentStageId))) this.previewEntryId = String(this.currentStageId)
      else if (reachableTerminals.size) this.previewEntryId = [...reachableTerminals][0]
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
      this.tooltipPosition = {
        x: Math.max(TOOLTIP_MIN_OFFSET, Math.min(event.clientX + TOOLTIP_MIN_OFFSET, window.innerWidth - TOOLTIP_WIDTH)),
        y: Math.max(TOOLTIP_MIN_OFFSET, Math.min(event.clientY + TOOLTIP_MIN_OFFSET, window.innerHeight * TOOLTIP_MAX_TOP_RATIO))
      }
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
