<script setup>
import { defineAsyncComponent } from 'vue'
import { auth } from '../../firebase/auth.js'
import { notify } from '@kyvg/vue3-notification'
import { checkHref, checkIcon, cleanString } from '../../utils/EntrySourceFunctions'
import store from '../../store'
import languages from 'language-list'
import VueDatePicker from '@vuepic/vue-datepicker'
import Recaptcha from './ReCaptcha.vue'
import HelpTooltip from '../shared/HelpTooltip.vue'
import SelectedElement from './SelectedElement.vue'
import LimitedSupportedInfoEditor from './LimitedSupportedInfoEditor.vue'
import NormalEntryIdentityFields from './NormalEntryIdentityFields.vue'
import MultiSelectDropdown from '../settings/MultiSelectDropdown.vue'
import DirectoryEntry from '../directory/DirectoryEntry.vue'
import OrganizationEntry from '../organizations/OrganizationEntry.vue'
import LimitedDirectoryCard from '../directory/LimitedDirectoryCard.vue'
import EntryFormModeSwitch from './EntryFormModeSwitch.vue'
import ModerationImageEditor from '../moderation/ModerationImageEditor.vue'
import UncertaintyToggle from '../settings/UncertaintyToggle.vue'
import { createGitHubIssue, extractBase64Image } from '../../utils/githubFunctions.js'
import { createFirestoreStyleId } from '../../utils/firestoreStyleId.js'
import { buildTooltipTexts } from '../../utils/entryFieldGuidance.js'
import {
  matchesWholeWords as matchWholeNameWords,
  micronationNameVariants
} from '../../utils/nameMatching.mjs'
import LoadingSpinner from '../icons/LoadingSpinner.vue'
import ImageLoadingInput from './ImageLoadingInput.vue'
import NewEntryHistoricalSections from './NewEntryHistoricalSections.vue'
import AiEntryAssistant from './AiEntryAssistant.vue'
import FormAlert from './FormAlert.vue'
import {
  collectReusablePeriods,
  expandConnectedHistoricalLineage,
  findPeriodById,
  normalizeLineageLinks,
  resolveCurrentStageId,
  resolvePeriod,
  timestampSeconds
} from '../../utils/historicalPeriods.js'
import '@vuepic/vue-datepicker/dist/main.css'
import { ENTRY_TYPES, ENTRY_TYPE_CONFIG } from '../../constants/entries.js'

const LocationPicker = defineAsyncComponent(() => import('../maps/LocationPicker.vue'))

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
  initialImageMode: { type: String, default: 'url' },
  saving: { type: Boolean, default: false },
  imageProcessing: { type: Boolean, default: false },
  directoryData: {
    type: Array,
    required: true,
    default: []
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
  'image-error',
  'image-processing',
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
        <AiEntryAssistant
          v-if="!isModerationEditor && !limited && !unifiedStageForm"
          :entry-type="entryType"
          bordered
          @suggestion="applyRootAiSuggestion"
        />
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
            <template v-if="limited">
              <label for="limitedEntryName" class="new-entry-form-text mandatory">
                <span class="new-entry-label-content">{{ $t('entryForm.name') }}</span>
                <img
                  src="/images/info.png"
                  :alt="$t('entryForm.info')"
                  class="tooltip-activator"
                  @click="activeTooltipIndex === 0 ? '' : activateTooltip(0, 'Name', $event)"
                />
              </label>
              <div
                class="uncertainty-field-control"
                :class="{ 'moderation-field-changed': isPublishedFieldChanged('name.main') }"
              >
                <input
                  id="limitedEntryName"
                  v-model="formPlaceholders.newEntryName"
                  required
                  type="text"
                  :placeholder="
                    $t(ENTRY_TYPE_CONFIG[entryType].namePlaceholderTranslationKey)
                  "
                />
              </div>

              <label
                v-if="entryType === ENTRY_TYPES.MICRONATION"
                for="limitedEntryTitle"
                class="new-entry-form-text mandatory"
              >
                <span class="new-entry-label-content">{{ $t('entryForm.title') }}</span>
                <img
                  src="/images/info.png"
                  :alt="$t('entryForm.info')"
                  class="tooltip-activator"
                  @click="activeTooltipIndex === 1 ? '' : activateTooltip(1, 'Title', $event)"
                />
              </label>
              <div
                v-if="entryType === ENTRY_TYPES.MICRONATION"
                class="uncertainty-field-control"
                :class="{ 'moderation-field-changed': isPublishedFieldChanged('name.title') }"
              >
                <input
                  id="limitedEntryTitle"
                  v-model="formPlaceholders.newEntryTitle"
                  type="text"
                  :placeholder="$t('entryForm.titlePlaceholder')"
                />
              </div>

              <label for="limitedEntryImage" class="new-entry-form-text">
                <span class="new-entry-label-content">{{
                  $t(ENTRY_TYPE_CONFIG[entryType].optionalImageTranslationKey)
                }}</span>
                <img
                  src="/images/info.png"
                  :alt="$t('entryForm.info')"
                  class="tooltip-activator"
                  @click="activeTooltipIndex === 14 ? '' : activateTooltip(14, ENTRY_TYPE_CONFIG[entryType].imageTooltipTitle, $event)"
                />
              </label>
              <div
                class="uncertainty-field-control flag-input-control"
                :class="{
                  'moderation-field-changed': isPublishedFieldChanged(
                    ENTRY_TYPE_CONFIG[entryType].imageField
                  )
                }"
              >
                <div class="new-entry-option-container flag-preview-container">
                  <img
                    v-if="(isModerationEditor && editImageValue) || flagPreview"
                    :src="isModerationEditor ? editImageValue : flagPreview"
                    class="moderation-edit-image-preview"
                    @load="finishFlagImageLoading"
                    @error="finishFlagImageLoading"
                    :alt="
                      $t(ENTRY_TYPE_CONFIG[entryType].currentImageTranslationKey)
                    "
                  />
                  <ModerationImageEditor
                    v-if="isModerationEditor"
                    v-model="editImageValue"
                    :asset-type="ENTRY_TYPE_CONFIG[entryType].imageField"
                    @image-change="emit('edit-image-change', $event)"
                  />
                  <template v-else>
                    <ImageLoadingInput
                      id="limitedEntryImage"
                      v-model="formPlaceholders.newEntryFlag"
                      name="flagImage"
                      wrapper-class="image-url-input-wrapper"
                      :loading="flagImageLoading"
                      :placeholder="$t('entryForm.imageUrlPlaceholder')"
                      :required="!limited && !directoryEdit"
                      :clear-label="$t('entryForm.clearImageUrl')"
                      :loading-label="$t('entryForm.processingImage')"
                      @input="scheduleImagePreview"
                      @clear="clearEntryImage"
                    />
                    <label v-if="!limited"
                      >({{ $t('entryForm.imageUnavailable') }}:
                      <a href="/images/missing-flag.png" target="_blank">{{
                        $t('entryForm.templateLink')
                      }}</a
                      >)
                    </label>
                  </template>
                </div>
              </div>

              <label for="limitedEntryContent" class="new-entry-form-text mandatory">
                <span class="new-entry-label-content">{{
                  $t('newEntry.limitedEntryForm.supportedInformation')
                }}</span>
                <img
                  src="/images/info.png"
                  :alt="$t('entryForm.info')"
                  class="tooltip-activator"
                  @click="activateTooltip(15, 'Info sources', $event)"
                />
              </label>
              <LimitedSupportedInfoEditor v-model="limitedTexts" />
            </template>
            <template v-else-if="!unifiedStageForm">
              <NormalEntryIdentityFields
                :entry-type="entryType"
                :form-placeholders="formPlaceholders"
                :current-alt-name-main="currentAltNameMain"
                :current-alt-name-title="currentAltNameTitle"
                :is-uncertain="isUncertain"
                :is-published-field-changed="isPublishedFieldChanged"
                @toggle-uncertain="toggleUncertain"
                @activate-tooltip="activateTooltip"
                @update:current-alt-name-main="currentAltNameMain = $event"
                @update:current-alt-name-title="currentAltNameTitle = $event"
                @add-alternative-name="addAlternativeName"
                @remove-alternative-name="removeAlternativeName"
              />

              <label v-if="entryType === ENTRY_TYPES.MICRONATION" class="new-entry-form-text mandatory">
                <span class="new-entry-label-content">{{ $t('entryForm.type') }}</span>
                <img
                  src="/images/info.png"
                  :alt="$t('entryForm.info')"
                  class="tooltip-activator"
                  @click="activateTooltip(5, 'Type', $event)"
                />
              </label>
              <div
                v-if="entryType === ENTRY_TYPES.MICRONATION"
                class="uncertainty-field-control"
                :class="{ 'moderation-field-changed': isPublishedFieldChanged('type') }"
              >
                <UncertaintyToggle
                  :active="isUncertain('type')"
                  @toggle="toggleUncertain('type')"
                />
                <div class="new-entry-type">
                  <input
                    id="typePhysical"
                    v-model="formPlaceholders.newEntryTypePhysical"
                    type="checkbox"
                    name="new-entry-type"
                    value="physical"
                    @change="updatePhysicalType"
                    @click="renderedMapboxNewEntry = true"
                  />
                  <label for="typePhysical">{{ $t('entryForm.physical') }}</label>
                  <input
                    id="typeDigital"
                    v-model="formPlaceholders.newEntryTypeDigital"
                    type="checkbox"
                    name="new-entry-type"
                    value="digital"
                  />
                  <label for="typeDigital">{{ $t('entryForm.digital') }}</label>
                  <input
                    id="typeFictional"
                    v-model="formPlaceholders.newEntryTypeFictional"
                    type="checkbox"
                    name="new-entry-type"
                    value="fictional"
                  />
                  <label for="typeFictional">{{ $t('entryForm.fictional') }}</label>
                </div>
              </div>

              <label for="newEntryLanguages" class="new-entry-form-text mandatory"
                ><span class="new-entry-label-content"> {{ $t('entryForm.languages') }}</span>
                <img
                  src="/images/info.png"
                  :alt="$t('entryForm.info')"
                  class="tooltip-activator"
                  @click="
                    activeTooltipIndex === 6 ? '' : activateTooltip(6, 'Official languages', $event)
                  "
                />
              </label>
              <div
                class="uncertainty-field-control"
                :class="{ 'moderation-field-changed': isPublishedFieldChanged('languages') }"
              >
                <UncertaintyToggle
                  :active="isUncertain('languages')"
                  @toggle="toggleUncertain('languages')"
                />
                <div class="new-entry-option-container">
                  <div class="new-entry-select-controls">
                    <select
                      name="newEntryLanguages"
                      class="new-entry-option-select"
                      @change="addLanguage"
                    >
                      <option value="" disabled selected>
                        {{ $t('entryForm.selectLanguage') }}
                      </option>
                      <optgroup>
                        <option
                          v-for="(language, i) in listLanguages"
                          :key="i"
                          :value="language.name"
                        >
                          {{ language.name }}
                        </option>
                      </optgroup>
                    </select>
                    <input
                      type="text"
                      :placeholder="$t('entryForm.customLanguage')"
                      v-model="customLanguage"
                    />
                    <button
                      type="button"
                      class="login-button squared-button color-transition new-entry-option-button"
                      @click="addCustomLanguage"
                    >
                      {{ $t('entryForm.add') }}
                    </button>
                  </div>
                  <div class="selected-elements-container">
                    <SelectedElement
                      class="selection margin-top"
                      v-for="(language, i) in formPlaceholders.newEntryLanguages"
                      :key="i"
                      :element-text="language"
                      @remove-element="removeLanguage"
                    />
                  </div>
                </div>
              </div>

              <label
                v-if="entryType === ENTRY_TYPES.MICRONATION"
                for="newEntryCapital"
                class="new-entry-form-text"
                ><span class="new-entry-label-content"> {{ $t('entryForm.capital') }}</span>
                <img
                  src="/images/info.png"
                  :alt="$t('entryForm.info')"
                  class="tooltip-activator"
                  @click="activeTooltipIndex === 7 ? '' : activateTooltip(7, 'Capital', $event)"
                />
              </label>
              <div
                v-if="entryType === ENTRY_TYPES.MICRONATION"
                class="uncertainty-field-control"
                :class="{ 'moderation-field-changed': isPublishedFieldChanged('capital') }"
              >
                <UncertaintyToggle
                  :active="isUncertain('capital')"
                  @toggle="toggleUncertain('capital')"
                />
                <input
                  type="text"
                  id="newEntryCapital"
                  v-model="formPlaceholders.newEntryCapital"
                  :placeholder="$t('entryForm.capitalPlaceholder')"
                />
              </div>

              <label
                v-if="entryType === ENTRY_TYPES.MICRONATION"
                for="newEntryCurrency"
                class="new-entry-form-text"
                ><span class="new-entry-label-content"> {{ $t('entryForm.currency') }}</span>
                <img
                  src="/images/info.png"
                  :alt="$t('entryForm.info')"
                  class="tooltip-activator"
                  @click="activeTooltipIndex === 8 ? '' : activateTooltip(8, 'Currency', $event)"
                />
              </label>
              <div
                v-if="entryType === ENTRY_TYPES.MICRONATION"
                class="uncertainty-field-control"
                :class="{ 'moderation-field-changed': isPublishedFieldChanged('currency') }"
              >
                <UncertaintyToggle
                  :active="isUncertain('currency')"
                  @toggle="toggleUncertain('currency')"
                />
                <input
                  type="text"
                  id="newEntryCurrency"
                  v-model="formPlaceholders.newEntryCurrency"
                  :placeholder="$t('entryForm.currencyPlaceholder')"
                />
              </div>

              <label for="newEntryFoundation" class="new-entry-form-text mandatory"
                ><span class="new-entry-label-content"> {{ $t('entryForm.foundation') }}</span>
                <img
                  src="/images/info.png"
                  :alt="$t('entryForm.info')"
                  class="tooltip-activator"
                  @click="activeTooltipIndex === 9 ? '' : activateTooltip(9, 'Foundation', $event)"
                />
              </label>
              <div
                class="uncertainty-field-control"
                :class="{ 'moderation-field-changed': isPublishedFieldChanged('foundationDate') }"
              >
                <UncertaintyToggle
                  :active="isUncertain('foundationDate')"
                  @toggle="toggleUncertain('foundationDate')"
                />
                <VueDatePicker
                  v-model="foundationDate"
                  :locale="language === 'es' ? 'es-419' : 'en-US'"
                  :cancel-text="$t('common.cancel')"
                  :select-text="$t('common.select')"
                  :enable-time-picker="false"
                  :dark="theme === 'dark'"
                  month-name-format="long"
                  :flow="['year', 'month', 'calendar']"
                  :utc="'preserve'"
                  :timezone="'UTC'"
                  :now-button-label="$t('common.today')"
                  :required="true"
                  :max-date="new Date()"
                />
              </div>

              <label class="new-entry-form-text"
                ><span class="new-entry-label-content"> {{ $t('entryForm.dissolution') }}</span>
                <img
                  src="/images/info.png"
                  :alt="$t('entryForm.info')"
                  class="tooltip-activator"
                  @click="activeTooltipIndex === 17 ? '' : activateTooltip(17, 'Dissolution', $event)"
                />
              </label>
              <div
                class="uncertainty-field-control"
                :class="{ 'moderation-field-changed': isPublishedFieldChanged('dissolutionDate') }"
              >
                <UncertaintyToggle
                  :active="isUncertain('dissolutionDate')"
                  @toggle="toggleUncertain('dissolutionDate')"
                />
                <VueDatePicker
                  v-model="dissolutionDate"
                  :locale="language === 'es' ? 'es-419' : 'en-US'"
                  :cancel-text="$t('common.cancel')"
                  :select-text="$t('common.select')"
                  :enable-time-picker="false"
                  :dark="theme === 'dark'"
                  month-name-format="long"
                  :flow="['year', 'month', 'calendar']"
                  :utc="'preserve'"
                  :timezone="'UTC'"
                  :now-button-label="$t('common.today')"
                  :max-date="new Date()"
                />
              </div>

              <label
                v-if="entryType === ENTRY_TYPES.MICRONATION"
                v-show="physicalType"
                class="new-entry-form-text mandatory"
                ><span class="new-entry-label-content"> {{ $t('entryForm.location') }}</span>
                <img
                  src="/images/info.png"
                  :alt="$t('entryForm.info')"
                  class="tooltip-activator"
                  @click="activeTooltipIndex === 10 ? '' : activateTooltip(10, 'Location', $event)"
                />
              </label>
              <div
                v-if="entryType === ENTRY_TYPES.MICRONATION"
                v-show="physicalType"
                class="uncertainty-field-control"
                :class="{ 'moderation-field-changed': isPublishedFieldChanged('location') }"
              >
                <UncertaintyToggle
                  :active="isUncertain('location')"
                  @toggle="toggleUncertain('location')"
                />
                <div class="new-entry-option-container">
                  <p class="new-entry-location-note">
                    {{ $t('entryForm.locationNote') }}
                  </p>
                  <LocationPicker
                    v-if="renderedMapboxNewEntry"
                    :visible="!physicalType"
                    ref="locationPicker"
                    mode="picker"
                    width="100%"
                    height="300px"
                    :initial-position="locationPickerMarkerPosition"
                    @dragged-marker="draggedMarker"
                  />
                </div>
              </div>

              <label
                v-if="entryType === ENTRY_TYPES.MICRONATION"
                for="newEntryMemberships"
                class="new-entry-form-text"
                ><span class="new-entry-label-content"> {{ $t('entryForm.memberships') }}</span>
                <img
                  src="/images/info.png"
                  :alt="$t('entryForm.info')"
                  class="tooltip-activator"
                  @click="
                    activeTooltipIndex === 11 ? '' : activateTooltip(11, 'Memberships', $event)
                  "
                />
              </label>
              <div
                v-if="entryType === ENTRY_TYPES.MICRONATION"
                class="uncertainty-field-control"
                :class="{ 'moderation-field-changed': isPublishedFieldChanged('memberships') }"
              >
                <UncertaintyToggle
                  :active="isUncertain('memberships')"
                  @toggle="toggleUncertain('memberships')"
                />
                <div class="new-entry-option-container">
                  <div class="membership-options">
                    <div class="membership-option">
                      <span class="membership-option__label">{{
                        $t('entryForm.organizationMembership')
                      }}</span>
                      <MultiSelectDropdown
                        :options="membershipOptions(organizationsDirectory, 'logo')"
                        :model-value="selectedMembershipNames(organizationsDirectory)"
                        :placeholder="$t('entryForm.selectOrganization')"
                        :searchable="true"
                        :search-placeholder="$t('entryForm.selectOrganization')"
                        :selected-count-label="$t('entryForm.selectedCount')"
                        :no-options-label="$t('entryForm.noResults')"
                        @update:model-value="
                          setDirectoryMemberships(organizationsDirectory, $event)
                        "
                      />
                    </div>
                    <div class="membership-option">
                      <span class="membership-option__label">{{
                        $t('entryForm.constituentMembership')
                      }}</span>
                      <MultiSelectDropdown
                        :options="membershipOptions(micronationsDirectory, 'flag')"
                        :model-value="selectedMembershipNames(micronationsDirectory)"
                        :placeholder="$t('entryForm.selectMicronations')"
                        :searchable="true"
                        :search-placeholder="$t('entryForm.selectMicronations')"
                        :selected-count-label="$t('entryForm.selectedCount')"
                        :no-options-label="$t('entryForm.noResults')"
                        @update:model-value="setDirectoryMemberships(micronationsDirectory, $event)"
                      />
                    </div>
                  </div>
                  <div class="selected-elements-container">
                    <SelectedElement
                      class="selection margin-top"
                      v-for="(membership, i) in formPlaceholders.newEntryMemberships"
                      :key="i"
                      :element-text="membershipLabel(membership)"
                      :value="membership"
                      @remove-element="removeMembership"
                    />
                  </div>
                </div>
              </div>

              <label for="newEntryEmails" class="new-entry-form-text mandatory"
                ><span class="new-entry-label-content"> {{ $t('entryForm.contact') }}</span>
                <img
                  src="/images/info.png"
                  :alt="$t('entryForm.info')"
                  class="tooltip-activator"
                  @click="
                    activeTooltipIndex === 12 ? '' : activateTooltip(12, 'Contact media', $event)
                  "
                />
              </label>
              <div
                class="uncertainty-field-control"
                :class="{ 'moderation-field-changed': isPublishedFieldChanged('contactInfo') }"
              >
                <UncertaintyToggle
                  :active="isUncertain('contactInfo')"
                  @toggle="toggleUncertain('contactInfo')"
                />
                <div class="new-entry-option-container">
                  <div style="display: flex">
                    <input
                      type="text"
                      id="newEntryEmail"
                      class="new-entry-option-select"
                      v-model="currentEmail"
                      :placeholder="$t('entryForm.contactPlaceholder')"
                    />
                    <button
                      @click="addEmail(currentEmail)"
                      type="button"
                      class="login-button squared-button color-transition new-entry-option-button"
                    >
                      {{ $t('entryForm.add') }}
                    </button>
                  </div>
                  <div class="selected-elements-container">
                    <SelectedElement
                      class="selection margin-top"
                      v-for="(contact, i) in formPlaceholders.newEntryEmails"
                      :key="i"
                      :element-text="contact"
                      :icon="checkIcon(contact)"
                      @remove-element="removeEmail"
                    />
                  </div>
                </div>
              </div>

              <label for="newEntryWebsites" class="new-entry-form-text mandatory"
                ><span class="new-entry-label-content"> {{ $t('entryForm.sources') }}</span>
                <img
                  src="/images/info.png"
                  :alt="$t('entryForm.info')"
                  class="tooltip-activator"
                  @click="
                    activeTooltipIndex === 13 ? '' : activateTooltip(13, 'Info sources', $event)
                  "
                />
              </label>
              <div
                class="uncertainty-field-control"
                :class="{ 'moderation-field-changed': isPublishedFieldChanged('websites') }"
              >
                <UncertaintyToggle
                  :active="isUncertain('websites')"
                  @toggle="toggleUncertain('websites')"
                />
                <div class="new-entry-option-container">
                  <div style="display: flex">
                    <input
                      type="text"
                      id="newEntryWebsite"
                      class="new-entry-option-select"
                      v-model="currentWebsite"
                      :placeholder="$t('entryForm.sourcePlaceholder')"
                    />
                    <button
                      @click="addWebsite(currentWebsite)"
                      type="button"
                      class="login-button squared-button color-transition new-entry-option-button"
                    >
                      {{ $t('entryForm.add') }}
                    </button>
                  </div>
                  <div class="selected-elements-container">
                    <SelectedElement
                      class="selection margin-top"
                      v-for="(website, i) in formPlaceholders.newEntryWebsites"
                      :key="i"
                      :element-text="website"
                      :icon="checkIcon(website)"
                      @remove-element="removeWebsite"
                    />
                  </div>
                </div>
              </div>

              <label for="newEntryFlag" class="new-entry-form-text mandatory"
                ><span class="new-entry-label-content">
                  {{ $t(ENTRY_TYPE_CONFIG[entryType].imageTranslationKey) }}</span
                >
                <img
                  src="/images/info.png"
                  :alt="$t('entryForm.info')"
                  class="tooltip-activator"
                  @click="activeTooltipIndex === 14 ? '' : activateTooltip(14, ENTRY_TYPE_CONFIG[entryType].imageTooltipTitle, $event)"
                />
              </label>
              <div
                class="uncertainty-field-control flag-input-control"
                :class="{
                  'moderation-field-changed': isPublishedFieldChanged(
                    ENTRY_TYPE_CONFIG[entryType].imageField
                  )
                }"
              >
                <UncertaintyToggle
                  :active="isUncertain(ENTRY_TYPE_CONFIG[entryType].imageField)"
                  @toggle="toggleUncertain(ENTRY_TYPE_CONFIG[entryType].imageField)"
                />
                <div class="new-entry-option-container flag-preview-container">
                  <img
                    v-if="isModerationEditor && editImageValue"
                    :src="editImageValue"
                    class="moderation-edit-image-preview"
                    :alt="
                      $t(ENTRY_TYPE_CONFIG[entryType].currentImageTranslationKey)
                    "
                  />
                  <ModerationImageEditor
                    v-if="isModerationEditor"
                    v-model="editImageValue"
                    :asset-type="ENTRY_TYPE_CONFIG[entryType].imageField"
                    @image-change="emit('edit-image-change', $event)"
                  />
                  <template v-else>
                    <ImageLoadingInput
                      v-model="formPlaceholders.newEntryFlag"
                      name="flagImage"
                      wrapper-class="image-url-input-wrapper"
                      :loading="flagImageLoading"
                      :placeholder="$t('entryForm.imageUrlPlaceholder')"
                      :required="!directoryEdit"
                      :clear-label="$t('entryForm.clearImageUrl')"
                      :loading-label="$t('entryForm.processingImage')"
                      @input="scheduleImagePreview"
                      @clear="clearEntryImage"
                    />
                    <label for=""
                      >({{ $t('entryForm.imageUnavailable') }}:
                      <a href="/images/missing-flag.png" target="_blank">{{
                        $t('entryForm.templateLink')
                      }}</a
                      >)
                    </label>
                  </template>
                </div>
              </div>


            </template>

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

      <div v-if="!isModerationEditor && !unifiedStageForm" class="new-entry-preview">
        <h3 id="previewTitle">{{ $t('entryForm.preview') }}</h3>

        <LimitedDirectoryCard
          v-if="limited"
          :entry="limitedPreviewEntry"
          :entry-type="entryType"
          :width="180"
          :logo-height="180 * 0.6"
          :show-profile-button="true"
        />
        <DirectoryEntry
          v-else-if="entryType === ENTRY_TYPES.MICRONATION"
          :always-expanded="true"
          :width="180"
          :flag-height="180 * 0.6"
          view-mode="micronations"
          :micronations-directory="micronationsDirectory"
          :organizations-directory="organizationsDirectory"
          :visible-organizations="visibleOrganizations"
          :supranational-micronations="supranationalMicronations"
          :disable-full-profile-button="true"
          :info="{
            name: {
              main: formPlaceholders.newEntryName,
              alt: formPlaceholders.newEntryAltNames,
              title: formPlaceholders.newEntryTitle,
              titleAlt: formPlaceholders.newEntryTitleAlt
            },
            [ENTRY_TYPE_CONFIG[entryType].imageField]: flagPreview,
            motto: formPlaceholders.newEntryMotto,
            type: checkTypes,
            languages: formPlaceholders.newEntryLanguages,
            capital: formPlaceholders.newEntryCapital,
            currency: formPlaceholders.newEntryCurrency,
            foundationDate: { seconds: Math.floor(new Date(foundationDate).getTime() / 1000) },
            memberships: formPlaceholders.newEntryMemberships,
            contactInfo: formPlaceholders.newEntryEmails,
            websites: formPlaceholders.newEntryWebsites,
          }"
        />
        <OrganizationEntry
          v-else-if="entryType === ENTRY_TYPES.ORGANIZATION"
          :always-expanded="true"
          :width="180"
          :flag-height="180 * 0.6"
          view-mode="micronations"
          :micronations-directory="micronationsDirectory"
          :info="{
            name: {
              main: formPlaceholders.newEntryName,
              mainAlt: formPlaceholders.newEntryNameAlt
            },
            [ENTRY_TYPE_CONFIG[entryType].imageField]: flagPreview,
            motto: formPlaceholders.newEntryMotto,
            languages: formPlaceholders.newEntryLanguages,
            foundationDate: { seconds: Math.floor(new Date(foundationDate).getTime() / 1000) },
            contactInfo: formPlaceholders.newEntryEmails,
            websites: formPlaceholders.newEntryWebsites,
          }"
        />
      </div>
    </div>
  </Transition>
</template>

<script>
import { ENTRY_TYPES as ENTRY_TYPE_VALUES, ENTRY_TYPE_CONFIG as ENTRY_TYPE_CONFIG_VALUES } from '../../constants/entries.js'
import { blankPeriodDraft, csvToArray, historicalLineageDraftFromEntry, inheritedPeriodFields, PERIOD_ADDITIONAL_FIELDS, periodToDraft } from '../../utils/historicalPeriodDrafts.js'
import { dateToTimestamp } from '../../utils/historicalPeriods.js'

export default {
  name: 'NewEntryForm',
  components: {
    VueDatePicker,
    Recaptcha,
    SelectedElement,
    MultiSelectDropdown,
    DirectoryEntry,
    OrganizationEntry,
    HelpTooltip,
    AiEntryAssistant,
    FormAlert,
  },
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
      enhancedFlagImageLoading: false,
      limitedTexts: Array.isArray(entry.texts) ? [...entry.texts] : [],
      editImageValue: entry.flag || entry.logo || '',
      enhancedFlagPreview: entry.flagEnhanced || '',
      passedRecaptcha: false,
      isSubmitting: false,
      customLanguage: '',
      customMembership: '',
      currentAltNameMain: '',
      currentAltNameTitle: '',
      currentEmail: '',
      currentWebsite: '',
      locationPickerMarkerPosition: [
        Number(location.longitude ?? 0),
        Number(location.latitude ?? 0)
      ],
      renderedMapboxNewEntry: (entry.type || []).includes('Physical'),
      physicalType: (entry.type || []).includes('Physical'),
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
        info.historicalLineage = this.buildHistoricalLineagePayload(this.flagPreview)
      }
      return info
    },
    projectPreviewEntries() {
      if (!this.isProjectEntryMode) return []
      return this.buildHistoricalProjectPayload(this.primaryEntryPreviewInfo, this.flagPreview).entries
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
                  ...(draft.typePhysical ? ['Physical'] : []),
                  ...(draft.typeDigital ? ['Digital'] : []),
                  ...(draft.typeFictional ? ['Fictional'] : [])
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
    listLanguages() {
      let languagesArray = []
      const sortedLanguageCodes = languages().getLanguageCodes().sort()

      sortedLanguageCodes.forEach(function (element) {
        languagesArray.push({
          code: element,
          name: languages().getLanguageName(element)
        })
      })

      return languagesArray
    },
    checkTypes() {
      let typesArray = []
      if (this.formPlaceholders.newEntryTypePhysical) {
        typesArray.push('Physical')
      }
      if (this.formPlaceholders.newEntryTypeDigital) {
        typesArray.push('Digital')
      }
      if (this.formPlaceholders.newEntryTypeFictional) {
        typesArray.push('Fictional')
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
            this.matchesWholeWords(name, enteredName)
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
        if (node.ref || node.contextOnly) return []
        const name = String(node.nameMain || '').trim()
        const options = optionsByName.get(normalize(name)) || []
        return options.length ? [{ lineageId: node.lineageId, name, options }] : []
      })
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
          label: option.displayName,
          image: option.image
        }))
    }
  },
  methods: {
    stageRequiredFieldsText(fields) {
      return (fields || []).map((field) => this.stageRequiredFieldLabel(field)).join(', ')
    },
    stageRequiredFieldLabel(field) {
      const labels = { name: this.$t('entryForm.name'), foundation: this.$t('entryForm.foundation'), dissolution: `${this.$t('entryForm.dissolution')}*`, type: this.$t('entryForm.type'), image: this.$t(ENTRY_TYPE_CONFIG_VALUES[this.entryType].imageTranslationKey), languages: this.$t('entryForm.languages'), sources: this.$t('entryForm.sources') }
      return labels[field] || field
    },
    requiredStageErrorText() {
      const labels = {
        name: this.$t('entryForm.name'),
        foundation: this.$t('entryForm.foundation'),
        dissolution: `${this.$t('entryForm.dissolution')}*`,
        type: this.$t('entryForm.type'),
        image: this.$t(ENTRY_TYPE_CONFIG_VALUES[this.entryType].imageTranslationKey),
        languages: this.$t('entryForm.languages'),
        sources: this.$t('entryForm.sources')
      }
      return this.stageRequiredErrors.map((issue) => `${issue.name}: ${issue.fields.map((field) => labels[field]).join(', ')}`).join('; ')
    },
    updateEnhancedImage(value) {
      this.formPlaceholders.newEntryEnhancedFlag = String(value || '').trim()
      this.enhancedFlagPreview = this.formPlaceholders.newEntryEnhancedFlag
    },
    updateModerationCurrentImage(change) {
      if (!this.isModerationEditor) return
      this.editImageValue = String(change?.url || '').trim()
      this.$emit('edit-image-change', change)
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
      if (this.physicalType) this.renderedMapboxNewEntry = true
      this.foundationDate = value.from || null
      this.dissolutionDate = value.to || null
      this.uncertainFields = [...(value.uncertain || [])]
      if (value.location) this.locationPickerMarkerPosition = [Number(value.location.longitude || 0), Number(value.location.latitude || 0)]
      if (value.flagMode === 'url') this.displayImage(value.flagUrl || '')
      else this.displayImage('')
    },
    setCurrentFromStage(node) {
      if (!node?.lineageId || !this.historyLineage?.nodes?.some((item) => item.lineageId === node.lineageId)) return
      if (this.isProjectEntryMode) {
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
        to: now,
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
        promotedPeriod = this.draftToPeriodPayload({ ...node, id: node.id || node.lineageId }, currentImage)
      }
      if (!promotedPeriod || promotedPeriod.ref) return
      const promoted = periodToDraft(promotedPeriod, this.inheritedPeriodValues)
      promoted.from = now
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
      if (this.isProjectEntryMode) this.markProjectStageCurrent(node)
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
      if (!this.isModerationEditor || !this.publishedEntry) return false
      const read = (entry) => {
        if (field === 'name.alt') return entry.name?.alt || []
        if (field.startsWith('name.'))
          return field
            .split('.')
            .slice(1)
            .reduce((value, key) => value?.[key], entry)
        return entry[field]
      }
      const normalize = (value) => {
        if (Array.isArray(value)) return JSON.stringify(value.map(normalize))
        if (value && typeof value === 'object') {
          if ('_seconds' in value || 'seconds' in value)
            return String(value._seconds ?? value.seconds)
          return JSON.stringify(
            Object.fromEntries(
              Object.keys(value)
                .sort()
                .map((key) => [key, normalize(value[key])])
            )
          )
        }
        return String(value ?? '').trim()
      }
      // Compare the raw issue payload when available. convertIssueToEntry adds
      // fallbacks (including the issue creation date) that are not submitted edits.
      const submittedEntry = this.submittedEntry || this.initialEntry || {}
      return normalize(read(submittedEntry)) !== normalize(read(this.publishedEntry))
    },
    isUncertain(field) {
      return this.uncertainFields.includes(field)
    },
    toggleUncertain(field) {
      this.uncertainFields = this.isUncertain(field)
        ? this.uncertainFields.filter((item) => item !== field)
        : [...this.uncertainFields, field]
    },
    async addEntry() {
      const that = this

      if (!this.isModerationEditor && !this.passedRecaptcha) return
      if (this.usesHistoricalLineage && this.stageRequiredErrors.length) {
        return notify({
          title: this.$t(this.isModerationEditor ? 'entryForm.messages.cannotSave' : 'entryForm.messages.submitError'),
          text: this.$t('entryForm.messages.incompleteStages', { details: this.requiredStageErrorText() }),
          type: 'error'
        })
      }

      if (this.isModerationEditor) {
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
        entryData.historicalLineage = this.buildHistoricalLineagePayload(currentImagePath)
        delete entryData.periods
        if (this.entryType === ENTRY_TYPE_VALUES.MICRONATION) {
          entryData.type = this.checkTypes
          entryData.capital = this.formPlaceholders.newEntryCapital
          entryData.currency = this.formPlaceholders.newEntryCurrency
          entryData.memberships = [...this.formPlaceholders.newEntryMemberships]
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
        const project = this.buildHistoricalProjectPayload({
          ...entryData,
          id: this.currentStageId,
          author: this.initialEntry?.author || ''
        }, currentImagePath)
        entryData.historicalProject = project.entries.length > 1
          ? { ...project, primaryEntryId: this.currentStageId }
          : null
        this.$emit('save-corrections', entryData)
        return
      }

      if (this.limited) {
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
        return
      }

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
      if (!duplicateEntry || this.confirmDuplicateSubmission()) {
        this.isSubmitting = true
        try {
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
            entryData.historicalLineage = this.buildHistoricalLineagePayload(currentImagePath)
            delete entryData.periods
          }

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

          if (this.isProjectEntryMode) {
            const project = this.buildHistoricalProjectPayload(entryData, currentImagePath)
            if (project.entries.length > 1) entryData.historicalProject = project
          }

          // Create GitHub issue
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
      }
    },
    applyRootAiSuggestion(entry) {
      let populatedFields = 0
      const name = typeof entry.name === 'string' ? { main: entry.name } : entry.name || {}
      if (typeof name.main === 'string' && name.main.trim()) {
        this.formPlaceholders.newEntryName = name.main.trim()
        populatedFields++
      }
      if (this.entryType === ENTRY_TYPE_VALUES.MICRONATION) {
        if (typeof name.title === 'string' && name.title.trim()) {
          this.formPlaceholders.newEntryTitle = name.title.trim()
          populatedFields++
        }
        if (Array.isArray(name.alt)) {
          const altNames = name.alt
            .map((item) => typeof item === 'string' ? { main: item, title: '' } : item)
            .filter((item) => item && typeof item.main === 'string' && item.main.trim())
          if (altNames.length) {
            this.formPlaceholders.newEntryAltNames = altNames
            populatedFields++
          }
        }
        for (const [field, target] of [['capital', 'newEntryCapital'], ['currency', 'newEntryCurrency']]) {
          if (typeof entry[field] === 'string' && entry[field].trim()) {
            this.formPlaceholders[target] = entry[field].trim()
            populatedFields++
          }
        }
        if (Array.isArray(entry.memberships)) {
          const memberships = entry.memberships.filter((item) => typeof item === 'string' && item.trim())
          if (memberships.length) {
            this.formPlaceholders.newEntryMemberships = memberships
            populatedFields++
          }
        }
        if (Array.isArray(entry.type)) {
          const types = entry.type.filter((type) => ['Physical', 'Digital', 'Fictional'].includes(type))
          if (types.length) {
            this.formPlaceholders.newEntryTypePhysical = types.includes('Physical')
            this.formPlaceholders.newEntryTypeDigital = types.includes('Digital')
            this.formPlaceholders.newEntryTypeFictional = types.includes('Fictional')
            this.physicalType = this.formPlaceholders.newEntryTypePhysical
            if (this.physicalType) this.renderedMapboxNewEntry = true
            populatedFields++
          }
        }
      } else if (typeof name.mainAlt === 'string' && name.mainAlt.trim()) {
        this.formPlaceholders.newEntryNameAlt = name.mainAlt.trim()
        populatedFields++
      }
      if (typeof entry.motto === 'string' && entry.motto.trim()) {
        this.formPlaceholders.newEntryMotto = entry.motto.trim()
        populatedFields++
      }
      for (const [field, target] of [['languages', 'newEntryLanguages'], ['contactInfo', 'newEntryEmails'], ['websites', 'newEntryWebsites']]) {
        if (Array.isArray(entry[field])) {
          const values = entry[field].filter((item) => typeof item === 'string' && item.trim())
          if (values.length) {
            this.formPlaceholders[target] = values
            populatedFields++
          }
        }
      }
      if (entry.foundationDate) {
        const date = entry.foundationDate?._seconds != null
          ? new Date(Number(entry.foundationDate._seconds) * 1000)
          : entry.foundationDate?.seconds != null
          ? new Date(Number(entry.foundationDate.seconds) * 1000)
          : new Date(entry.foundationDate)
        if (!Number.isNaN(date.getTime())) {
          this.foundationDate = date
          populatedFields++
        }
      }
      const imageUrl = entry[ENTRY_TYPE_CONFIG_VALUES[this.entryType].imageField]
      if (typeof imageUrl === 'string' && imageUrl.trim()) {
        this.formPlaceholders.newEntryFlag = imageUrl.trim()
        this.displayImage(imageUrl.trim())
        populatedFields++
      }
      if (!populatedFields) {
        notify({ title: this.$t('entryForm.messages.aiAssistant'), text: this.$t('entryForm.messages.invalidAiFields'), type: 'error' })
        return
      }
      this.uncertainFields = [...new Set([...this.uncertainFields, ...(Array.isArray(entry.uncertain) ? entry.uncertain : [])])]
      notify({ title: this.$t('entryForm.messages.suggestionsReady'), text: this.$t('entryForm.messages.reviewSuggestions'), type: 'success' })
    },
    searchElement(value) {
      const normalizedName = value.trim().toLocaleLowerCase()
      return this.directoryData.find((entry) => {
        if (this.entryType === ENTRY_TYPE_VALUES.MICRONATION) {
          return micronationNameVariants(entry.name).some((name) =>
            this.matchesWholeWords(name, normalizedName)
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
    matchesWholeWords(existingName, query) {
      return matchWholeNameWords(existingName, query)
    },
    draftToPeriodPayload(draft, currentImagePath = null) {
      if (!draft) return null
      if (draft.ref) {
        const reference = { ref: draft.ref }
        const dissolutionSeconds = timestampSeconds(draft.to)
        if (dissolutionSeconds != null) reference.dissolutionDate = { _seconds: dissolutionSeconds }
        if (draft.uncertain?.includes('dissolutionDate')) reference.uncertain = ['dissolutionDate']
        return reference
      }
      const period = { id: draft.id || createFirestoreStyleId() }
      const inheritedAdditional = draft.inheritAdditional ? this.inheritedPeriodValues : null
      const uncertain = (Array.isArray(draft.uncertain) ? draft.uncertain : []).filter(
        (field) => !PERIOD_ADDITIONAL_FIELDS.includes(field)
      )
      uncertain.push(
        ...(inheritedAdditional
          ? inheritedAdditional.uncertain
          : (draft.uncertain || []).filter((field) => PERIOD_ADDITIONAL_FIELDS.includes(field)))
      )
      period.uncertain = [...new Set(uncertain)]
      const name = {}
      if (draft.nameMain?.trim()) name.main = draft.nameMain.trim()
      if (this.entryType === ENTRY_TYPE_VALUES.MICRONATION) {
        if (draft.nameTitle?.trim()) name.title = draft.nameTitle.trim()
      } else if (draft.nameAlt?.trim()) {
        name.mainAlt = draft.nameAlt.trim()
      }
      if (Object.keys(name).length) period.name = name
      if (this.entryType === ENTRY_TYPE_VALUES.MICRONATION) {
        const altNames = (Array.isArray(draft.altNames) ? draft.altNames : [])
          .map((item) => ({ main: String(item?.main || '').trim(), title: String(item?.title || '').trim() }))
          .filter((item) => item.main)
        if (altNames.length) {
          period.name = { ...(period.name || {}), alt: altNames }
        }
      }
      const fromSeconds = timestampSeconds(draft.from)
      const toSeconds = timestampSeconds(draft.to)
      if (fromSeconds != null) period.foundationDate = { _seconds: fromSeconds }
      if (toSeconds != null) period.dissolutionDate = { _seconds: toSeconds }
      const imageField = ENTRY_TYPE_CONFIG_VALUES[this.entryType].imageField
      if (draft.flagMode === 'url' && draft.flagUrl?.trim()) {
        period[imageField] = draft.flagUrl.trim()
      } else if (draft.flagMode === 'inherit' && currentImagePath) {
        // Snapshot the current image path: flag uploads always create a new
        // timestamped file, so the period keeps pointing at its own copy.
        period[imageField] = currentImagePath
      }
      if (draft.advanced || draft.inheritAdditional) {
        const additional = inheritedAdditional || draft
        period.motto = String(additional.motto || '').trim()
        if (this.entryType === ENTRY_TYPE_VALUES.MICRONATION) {
          period.capital = String(additional.capital || '').trim()
          period.currency = String(additional.currency || '').trim()
          period.location = {
            latitude: Number(additional.location?.latitude ?? 0),
            longitude: Number(additional.location?.longitude ?? 0)
          }
          period.type = Array.isArray(additional.type)
            ? [...additional.type]
            : [
                ...(additional.typePhysical ? ['Physical'] : []),
                ...(additional.typeDigital ? ['Digital'] : []),
                ...(additional.typeFictional ? ['Fictional'] : [])
              ]
        }
        period.languages = csvToArray(additional.languages)
        if (this.entryType === ENTRY_TYPE_VALUES.MICRONATION) {
          period.memberships = csvToArray(additional.memberships)
        }
        period.contactInfo = csvToArray(additional.contactInfo)
        period.websites = csvToArray(additional.websites)

      }
      return period
    },
    historicalAncestors(terminalId) {
      const links = this.historyLineage?.links || []
      const ancestors = new Set()
      let frontier = new Set([terminalId])
      while (frontier.size) {
        const previous = links.filter((link) => frontier.has(link.to)).map((link) => link.from).filter((id) => !ancestors.has(id))
        if (!previous.length) break
        previous.forEach((id) => ancestors.add(id))
        frontier = new Set(previous)
      }
      return ancestors
    },
    buildHistoricalLineagePayload(currentImagePath = null, terminalId = this.currentStageId, sharedStageIds = new Set()) {
      const ancestorIds = this.isProjectEntryMode ? this.historicalAncestors(terminalId) : null
      const stageDrafts = (this.historyLineage?.nodes || []).filter((draft) =>
        draft.lineageId !== terminalId &&
        (!ancestorIds || ancestorIds.has(draft.lineageId) || draft.contextOnly)
      )
      const stages = stageDrafts.map((draft) => {
        if (draft.contextOnly || sharedStageIds.has(draft.lineageId)) {
          const period = { ref: draft.ref || draft.lineageId }
          const to = draft.to ?? draft.dissolutionDate
          if (to != null) period.dissolutionDate = dateToTimestamp(to)
          return { id: draft.lineageId, period }
        }
        const period = this.draftToPeriodPayload(
          { ...draft, id: draft.id || draft.lineageId },
          currentImagePath
        )
        return { id: draft.lineageId, period }
      })
      const stageIds = new Set(stages.map((stage) => String(stage.id)))
      let links = (this.historyLineage?.links || [])
        .filter((link) => {
          const from = String(link.from ?? '')
          const to = String(link.to ?? '')
          const targetIsInSubgraph = ancestorIds
            ? (ancestorIds.has(to) || stageIds.has(to) || to === terminalId)
            : stageIds.has(to) || to === this.currentStageId || to === '$current'
          const sourceIsInSubgraph = !ancestorIds || ancestorIds.has(from) ||
            this.historyLineage.nodes.some((node) => node.lineageId === from && node.contextOnly)
          return stageIds.has(from) && targetIsInSubgraph && from !== to && sourceIsInSubgraph
        })
        .map((link) => {
          const from = String(link.from)
          const to = String(link.to)
          return {
            from,
            // Persist links to the root entry with '$current' so ID changes across
            // submission, moderation, and approval never orphan the current stage.
            to: to === terminalId || (!ancestorIds && (to === this.currentStageId || to === '$current')) ? '$current' : to,
            linkType: link.relation || 'continuity'
          }
        })
        .filter((link, index, list) => list.findIndex((item) => item.from === link.from && item.to === link.to) === index)

      return { version: 2, stages, links }
    },
    buildHistoricalProjectPayload(primaryEntry, currentImagePath) {
      const currentNodes = (this.historyLineage?.nodes || []).filter((node) => node.current && !node.contextOnly)
      const primaryAncestors = this.historicalAncestors(this.currentStageId)
      const primaryEntryId = primaryEntry.id || this.currentStageId
      const entries = [{
        ...primaryEntry,
        id: primaryEntryId,
        historicalLineage: this.buildHistoricalLineagePayload(currentImagePath, this.currentStageId)
      }]
      const ownedStageIds = new Set(primaryAncestors)
      for (const currentNode of currentNodes) {
        const period = this.draftToPeriodPayload({ ...currentNode, id: currentNode.lineageId }, currentImagePath)
        const name = period?.name || { main: currentNode.nameMain || '' }
        const imageField = ENTRY_TYPE_CONFIG_VALUES[this.entryType].imageField
        const entry = {
          id: currentNode.lineageId,
          name,
          author: primaryEntry.author,
          motto: period?.motto || '',
          languages: period?.languages || currentNode.languages || [],
          contactInfo: period?.contactInfo || currentNode.contactInfo || [],
          websites: period?.websites || currentNode.websites || [],
          uncertain: period?.uncertain || [],
          foundationDate: period?.foundationDate || currentNode.from,
          // A current node's explicit image is its own entry image. Keep it
          // ahead of the serialized period fallback so previews and generated
          // entries do not inherit the primary entry's flag accidentally.
          [imageField]: currentNode.flagUrl || period?.[imageField] || primaryEntry[imageField] || ''
        }
        if (this.entryType === ENTRY_TYPE_VALUES.MICRONATION) {
          entry.type = period?.type || []
          entry.capital = period?.capital || ''
          entry.currency = period?.currency || ''
          entry.memberships = period?.memberships || []
          entry.location = period?.location || { latitude: 0, longitude: 0 }
        }
        const ancestors = this.historicalAncestors(currentNode.lineageId)
        const shared = new Set([...ancestors].filter((id) => ownedStageIds.has(id)))
        entry.historicalLineage = this.buildHistoricalLineagePayload(currentImagePath, currentNode.lineageId, shared)
        entries.push(entry)
        ancestors.forEach((id) => ownedStageIds.add(id))
      }
      return { version: 1, primaryEntryId, entries }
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
    addLanguage(event) {
      const lang = event.target.value
      if (lang === 'custom') this.addCustomLanguage()
      else if (lang && !this.formPlaceholders.newEntryLanguages.includes(lang))
        this.formPlaceholders.newEntryLanguages.push(lang)
      event.target.value = ''
    },
    addAlternativeName() {
      const main = this.currentAltNameMain.trim()
      if (!main) return
      if (!Array.isArray(this.formPlaceholders.newEntryAltNames)) {
        this.formPlaceholders.newEntryAltNames = []
      }
      this.formPlaceholders.newEntryAltNames.push({ main, title: this.currentAltNameTitle.trim() })
      this.currentAltNameMain = ''
      this.currentAltNameTitle = ''
    },
    removeAlternativeName(index) {
      this.formPlaceholders.newEntryAltNames.splice(index, 1)
    },
    addMembership(event) {
      const membership = event.target.value
      if (membership === 'custom') this.addCustomMembership()
      else if (membership && !this.formPlaceholders.newEntryMemberships.includes(membership))
        this.formPlaceholders.newEntryMemberships.push(membership)
      event.target.value = ''
    },
    selectedMembershipNames(directory) {
      const isOrganizations = directory === this.organizationsDirectory
      const values = new Set((directory || []).map((entry) => isOrganizations ? entry?.id : entry?.name?.main).filter(Boolean))
      return this.formPlaceholders.newEntryMemberships.filter((value) => values.has(value))
    },
    membershipOptions(directory, imageField) {
      const isOrganizations = directory === this.organizationsDirectory
      return (directory || [])
        .filter((entry) => entry?.name?.main && (!isOrganizations || entry.id))
        .map((entry, index) => ({
          key: `${entry.directoryId || entry.id || index}:${entry.name.main}`,
          value: isOrganizations ? entry.id : entry.name.main,
          label: entry.name.mainAlt
            ? `${entry.name.main} (${entry.name.mainAlt})`
            : entry.name.main,
          image: entry[imageField] || ''
        }))
        .sort((a, b) => a.label.localeCompare(b.label, undefined, { sensitivity: 'base' }))
    },
    setDirectoryMemberships(directory, selected) {
      const isOrganizations = directory === this.organizationsDirectory
      const names = new Set((directory || []).map((entry) => isOrganizations ? entry?.id : entry?.name?.main).filter(Boolean))
      const memberships = this.formPlaceholders.newEntryMemberships.filter(
        (name) => !names.has(name)
      )
      this.formPlaceholders.newEntryMemberships.splice(
        0,
        this.formPlaceholders.newEntryMemberships.length,
        ...memberships,
        ...selected
      )
    },
    membershipLabel(value) {
      const organization = (this.organizationsDirectory || []).find((entry) => entry.id === value)
      return organization?.name?.main
        ? organization.name.mainAlt ? `${organization.name.main} (${organization.name.mainAlt})` : organization.name.main
        : value
    },
    addCustomLanguage() {
      const language = this.customLanguage.trim()
      if (language && !this.formPlaceholders.newEntryLanguages.includes(language)) {
        this.formPlaceholders.newEntryLanguages.push(language)
      }
      this.customLanguage = ''
    },
    addCustomMembership() {
      const membership = this.customMembership.trim()
      if (membership && !this.formPlaceholders.newEntryMemberships.includes(membership)) {
        this.formPlaceholders.newEntryMemberships.push(membership)
      }
      this.customMembership = ''
    },
    activateTooltip(tooltipIndex, title, event) {
      this.tooltipDisplay = true
      this.tooltipPosition = {
        x: Math.max(12, Math.min(event.clientX + 12, window.innerWidth - 352)),
        y: Math.max(12, Math.min(event.clientY + 12, window.innerHeight * 0.3))
      }
      const titleKeys = {
        Name: 'name',
        Title: 'title',
        'Alternative name': 'alternativeName',
        'Other names': 'otherNames',
        Motto: 'motto',
        Type: 'type',
        'Official languages': 'languages',
        Capital: 'capital',
        Currency: 'currency',
        Foundation: 'foundation',
        Dissolution: 'dissolution',
        Location: 'location',
        Memberships: 'memberships',
        'Contact media': 'contact',
        'Info sources': 'sources',
        Flag: 'flag',
        'Entry mode': 'mode'
      }
      this.tooltipTitle = this.$t(`entryForm.tooltipTitles.${titleKeys[title] || 'name'}`)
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
    removeLanguage(value) {
      this.formPlaceholders.newEntryLanguages.splice(
        this.formPlaceholders.newEntryLanguages.indexOf(value),
        1
      )
    },
    removeMembership(value) {
      this.formPlaceholders.newEntryMemberships.splice(
        this.formPlaceholders.newEntryMemberships.indexOf(value),
        1
      )
    },
    removeEmail(value) {
      this.formPlaceholders.newEntryEmails.splice(
        this.formPlaceholders.newEntryEmails.indexOf(value),
        1
      )
    },
    removeWebsite(value) {
      this.formPlaceholders.newEntryWebsites.splice(
        this.formPlaceholders.newEntryWebsites.indexOf(value),
        1
      )
    },
    addEmail(value) {
      this.formPlaceholders.newEntryEmails.push(value)
      this.currentEmail = ''
    },
    addWebsite(value) {
      this.formPlaceholders.newEntryWebsites.push(value)
      this.currentWebsite = ''
    },
    draggedMarker(newPosition) {
      this.locationPickerMarkerPosition = newPosition
    },
    updatePhysicalType() {
      this.physicalType = !this.physicalType
    },
    displayImage(value) {
      this.flagPreview = value?.trim() || ''
      this.flagImageLoading = Boolean(this.flagPreview)
      clearTimeout(this.flagImageLoadingTimeout)
      this.flagImageLoadingTimeout = this.flagImageLoading
        ? setTimeout(() => {
            this.flagImageLoading = false
            this.flagImageLoadingTimeout = null
          }, 10000)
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
    scheduleEnhancedFlagPreview(value) {
      this.enhancedFlagPreview = value?.trim() || ''
      this.enhancedFlagImageLoading = Boolean(this.enhancedFlagPreview)
    },
    clearEntryImage() {
      this.formPlaceholders.newEntryFlag = ''
      this.flagPreview = ''
      this.finishFlagImageLoading()
    },
    clearEnhancedFlagImage() {
      this.formPlaceholders.newEntryEnhancedFlag = ''
      this.enhancedFlagPreview = ''
      this.enhancedFlagImageLoading = false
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
