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
import ChevronDownIcon from '../icons/ChevronDownIcon.vue'
import LoadingSpinner from '../icons/LoadingSpinner.vue'
import ImageLoadingInput from './ImageLoadingInput.vue'
import HistoricalLineageCanvas from './HistoricalLineageCanvas.vue'
import AiEntryAssistant from './AiEntryAssistant.vue'
import FormAlert from './FormAlert.vue'
import {
  collectReusablePeriods,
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

            <section v-if="unifiedStageForm" class="history-periods history-periods--unified">
              <HistoricalLineageCanvas
                v-model="historyLineage"
                  :current-stage-id="currentStageId"
                :current-name="formPlaceholders.newEntryName || $t('entryForm.periods.stageWithoutName')"
                :current-title="formPlaceholders.newEntryTitle"
                :current-date="foundationDate"
                :current-image="isModerationEditor ? editImageValue : formPlaceholders.newEntryFlag"
                :current-enhanced-image="formPlaceholders.newEntryEnhancedFlag || ''"
                :show-enhanced-image="userIsModerator"
                :moderation-editor="isModerationEditor"
                :current-stage="currentStageDraft"
                ref="historicalLineageCanvas"
                :entry-type="entryType"
                :inherited-values="inheritedPeriodValues"
                :dark="theme === 'dark'"
                :micronations-directory="micronationsDirectory"
                :organizations-directory="organizationsDirectory"
                :reusable-stages="reusableStageOptions"
                @update:current-stage="updateCurrentStageDraft"
                @current-image-change="updateModerationCurrentImage"
                @update:current-enhanced-image="updateEnhancedImage"
                @set-current="setCurrentFromStage"
                @activate-tooltip="activateTooltip"
              >
                <template #preview>
                  <aside class="new-entry-preview new-entry-preview--inline">
                    <h3>{{ $t('entryForm.preview') }}</h3>
                    <DirectoryEntry
                      v-if="entryType === ENTRY_TYPES.MICRONATION"
                      :always-expanded="true" :width="180" :flag-height="108"
                      :preserve-stage-selection="true"
                      view-mode="micronations" :micronations-directory="micronationsDirectory"
                      :organizations-directory="organizationsDirectory" :visible-organizations="visibleOrganizations"
                      :supranational-micronations="supranationalMicronations" :disable-full-profile-button="true"
                      :info="entryPreviewInfo"
                    />
                    <OrganizationEntry
                      v-else :always-expanded="true" :width="180" :flag-height="108"
                      :preserve-stage-selection="true"
                      view-mode="micronations" :micronations-directory="micronationsDirectory"
                      :info="entryPreviewInfo"
                    />
                  </aside>
                </template>
              </HistoricalLineageCanvas>
            </section>
            <section
              v-else-if="!limited"
              class="history-periods"
              :class="{ 'is-open': historyOpen }"
            >
              <button
                type="button"
                class="history-periods-toggle"
                :aria-expanded="historyOpen"
                @click="historyOpen = !historyOpen"
              >
                <span>{{ $t('entryForm.periods.title') }}</span>
                <ChevronDownIcon
                  class="history-periods-chevron"
                  :class="{ 'is-open': historyOpen }"
                  aria-hidden="true"
                />
              </button>
              <div
                class="history-periods-body"
                :class="{ 'is-open': historyOpen }"
                :aria-hidden="!historyOpen"
                :inert="!historyOpen"
              >
                <div class="history-periods-inner">
                  <HistoricalLineageCanvas
                    v-model="historyLineage"
                    :current-stage-id="currentStageId"
                    :current-name="formPlaceholders.newEntryName || initialEntry?.name?.main || ''"
                    :current-title="formPlaceholders.newEntryTitle || initialEntry?.name?.title || ''"
                    :current-date="foundationDate"
                    :current-image="isModerationEditor ? editImageValue : formPlaceholders.newEntryFlag"
                    :current-enhanced-image="formPlaceholders.newEntryEnhancedFlag || ''"
                    :show-enhanced-image="userIsModerator"
                    ref="historicalLineageCanvas"
                    :entry-type="entryType"
                    :inherited-values="inheritedPeriodValues"
                    :dark="theme === 'dark'"
                    :micronations-directory="micronationsDirectory"
                    :organizations-directory="organizationsDirectory"
                    :reusable-stages="reusableStageOptions"
                    @set-current="setCurrentFromStage"
                    @update:current-enhanced-image="updateEnhancedImage"
                    @activate-tooltip="activateTooltip"
                  >
                  </HistoricalLineageCanvas>
                </div>
              </div>
            </section>

            <div class="wide-row">
              <FormAlert v-if="!limited && stageRequiredErrors.length" class="stage-required-error" variant="warning">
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
                  isModerationEditor ? saving || imageProcessing || stageRequiredErrors.length > 0 : !passedRecaptcha || isSubmitting || (!limited && stageRequiredErrors.length > 0)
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

let periodDraftKey = 0

function nextPeriodDraftKey() {
  return ++periodDraftKey
}

function secondsToDate(seconds) {
  return seconds == null ? null : new Date(seconds * 1000)
}

function csvToArray(value) {
  const items = Array.isArray(value) ? value : String(value || '').split(',')
  return items.map((item) => String(item).trim()).filter(Boolean)
}

function periodHasAdvancedData(period) {
  return Boolean(
    period?.motto ||
      period?.capital ||
      period?.currency ||
      period?.type?.length ||
      period?.languages?.length ||
      period?.memberships?.length ||
      period?.contactInfo?.length ||
      period?.websites?.length
  )
}

const PERIOD_ADDITIONAL_FIELDS = [
  'motto',
  'capital',
  'currency',
  'type',
  'location',
  'languages',
  'memberships',
  'contactInfo',
  'websites'
]

function inheritedPeriodFields(entry) {
  return {
    motto: entry?.motto || '',
    capital: entry?.capital || '',
    currency: entry?.currency || '',
    location: {
      latitude: Number(entry?.location?.latitude ?? 0),
      longitude: Number(entry?.location?.longitude ?? 0)
    },
    type: Array.isArray(entry?.type) ? [...entry.type] : [],
    languages: Array.isArray(entry?.languages) ? [...entry.languages] : [],
    memberships: Array.isArray(entry?.memberships) ? [...entry.memberships] : [],
    contactInfo: Array.isArray(entry?.contactInfo) ? [...entry.contactInfo] : [],
    websites: Array.isArray(entry?.websites) ? [...entry.websites] : [],
    uncertain: Array.isArray(entry?.uncertain) ? [...entry.uncertain] : []
  }
}

function samePeriodValue(first, second) {
  return JSON.stringify(first) === JSON.stringify(second)
}

function periodToDraft(period, inherited = {}) {
  if (!period || typeof period !== 'object' || Array.isArray(period)) return null
  const base = {
    _key: nextPeriodDraftKey(),
    id: '',
    ref: '',
    uncertain: [],
    inheritAdditional: true,
    nameMain: '',
    nameTitle: '',
    nameAlt: '',
    from: null,
    to: null,
    flagMode: 'inherit',
    flagUrl: '',
    advanced: false,
    motto: '',
    capital: '',
    currency: '',
    location: { ...(inherited.location || { latitude: 0, longitude: 0 }) },
    languages: [],
    memberships: [],
    contactInfo: [],
    websites: [],
    typePhysical: false,
    typeDigital: false,
    typeFictional: false
  }
  if (period.ref) {
    return {
      ...base,
      ref: period.ref,
      to: secondsToDate(timestampSeconds(period.dissolutionDate ?? period.defunctionDate ?? period.to)),
      uncertain: Array.isArray(period.uncertain) ? [...period.uncertain] : []
    }
  }
  const name =
    period.name && typeof period.name === 'object'
      ? period.name
      : typeof period.name === 'string'
      ? { main: period.name }
      : {}
  const image = period.flag || period.logo || ''
  const advancedValues = Object.fromEntries(
    PERIOD_ADDITIONAL_FIELDS.map((field) => [field, period[field] ?? inherited[field] ?? (field === 'location' ? { latitude: 0, longitude: 0 } : ['type', 'languages', 'memberships', 'contactInfo', 'websites'].includes(field) ? [] : '')])
  )
  const hasDifferentAdditionalValues = PERIOD_ADDITIONAL_FIELDS.some(
    (field) => period[field] !== undefined && !samePeriodValue(period[field], inherited[field])
  )
  const inheritedAdvancedUncertainty = (inherited.uncertain || []).filter((field) =>
    PERIOD_ADDITIONAL_FIELDS.includes(field)
  )
  const periodUncertainty = Array.isArray(period.uncertain) ? period.uncertain : []
  const hasDifferentAdvancedUncertainty =
    period.uncertain !== undefined &&
    !samePeriodValue(
      periodUncertainty.filter((field) => PERIOD_ADDITIONAL_FIELDS.includes(field)).sort(),
      [...inheritedAdvancedUncertainty].sort()
    )
  const uncertain =
    period.uncertain === undefined ? [...(inherited.uncertain || [])] : [...periodUncertainty]
  return {
    ...base,
    id: period.id || '',
    uncertain,
    inheritAdditional: !hasDifferentAdditionalValues && !hasDifferentAdvancedUncertainty,
    nameMain: name.main || '',
    nameTitle: name.title || '',
    nameAlt: name.mainAlt || '',
    altNames: Array.isArray(name.alt)
      ? name.alt.map((item) => ({ main: item?.main || '', title: item?.title || '' }))
      : [],
    from: secondsToDate(timestampSeconds(period.foundationDate ?? period.from)),
    to: secondsToDate(timestampSeconds(period.dissolutionDate ?? period.defunctionDate ?? period.to)),
    flagMode: image ? 'url' : 'inherit',
    flagUrl: image,
    advanced:
      periodHasAdvancedData(period) ||
      hasDifferentAdditionalValues ||
      hasDifferentAdvancedUncertainty,
    motto: advancedValues.motto,
    capital: advancedValues.capital,
    currency: advancedValues.currency,
    location: {
      latitude: Number(advancedValues.location?.latitude ?? 0),
      longitude: Number(advancedValues.location?.longitude ?? 0)
    },
    languages: [...advancedValues.languages],
    memberships: [...advancedValues.memberships],
    contactInfo: [...advancedValues.contactInfo],
    websites: [...advancedValues.websites],
    typePhysical: advancedValues.type.includes('Physical'),
    typeDigital: advancedValues.type.includes('Digital'),
    typeFictional: advancedValues.type.includes('Fictional')
  }
}

function blankPeriodDraft(inherited = {}) {
  return {
    _key: nextPeriodDraftKey(),
    id: '',
    ref: '',
    uncertain: [...(inherited.uncertain || [])],
    inheritAdditional: true,
    nameMain: '',
    nameTitle: '',
    nameAlt: '',
    from: null,
    to: null,
    flagMode: 'inherit',
    flagUrl: '',
    advanced: false,
    motto: inherited.motto || '',
    capital: inherited.capital || '',
    currency: inherited.currency || '',
    location: { ...(inherited.location || { latitude: 0, longitude: 0 }) },
    languages: [...(inherited.languages || [])],
    memberships: [...(inherited.memberships || [])],
    contactInfo: [...(inherited.contactInfo || [])],
    websites: [...(inherited.websites || [])],
    typePhysical: (inherited.type || []).includes('Physical'),
    typeDigital: (inherited.type || []).includes('Digital'),
    typeFictional: (inherited.type || []).includes('Fictional')
  }
}

function historicalLineageDraftFromEntry(entry, inherited = {}, currentStageId = resolveCurrentStageId(entry, '', createFirestoreStyleId())) {
  const lineage = entry?.historicalLineage
  if (lineage?.version === 2 && Array.isArray(lineage.stages)) {
    const nodes = lineage.stages.map((stage) => ({
      ...periodToDraft(stage.period || {}, inherited),
      lineageId: String(stage.id || stage.period?.id || createFirestoreStyleId())
    }))
    return {
      nodes,
      links: normalizeLineageLinks(
        lineage,
        entry,
        nodes.map((node) => node.lineageId),
        currentStageId
      )
    }
  }

  const stageGroups = (Array.isArray(entry?.periods) ? entry.periods : [])
    .map((item) => (Array.isArray(item) ? item : [item]))
    .map((group) => group.map((period) => {
      const draft = periodToDraft(period, inherited)
      if (draft) draft.lineageId = String(period.id || createFirestoreStyleId())
      return draft
    }).filter(Boolean))
    .filter((group) => group.length)
  const links = []
  for (let index = 0; index < stageGroups.length; index++) {
    const next = stageGroups[index + 1]
    const targetIds = next ? next.map((draft) => draft.lineageId) : [currentStageId]
    for (const draft of stageGroups[index]) {
      for (const to of targetIds) links.push({ from: draft.lineageId, to })
    }
  }
  return { nodes: stageGroups.flat(), links }
}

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
    HistoricalLineageCanvas,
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
      historyLineage: historicalLineageDraftFromEntry(entry, inheritedPeriodFields(entry), currentStageId),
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
      return !this.limited && (!this.initialEntry || this.directoryEdit || this.isModerationEditor)
    },
    entryFormTitleKey() {
      const mode = this.limited ? 'limited' : 'normal'
      const kind = this.entryType === ENTRY_TYPE_VALUES.MICRONATION ? 'Micronation' : 'Organization'
      return this.directoryEdit ? `editEntry.titles.${mode}${kind}` : `newEntry.titles.${mode}${kind}`
    },
    entryPreviewInfo() {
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
    stageRequiredErrors() {
      if (this.limited) return []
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
      const connected = new Set([this.currentStageId])
      let frontier = new Set([this.currentStageId])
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
        if (timestampSeconds(draft.to ?? referenceEnd) == null) missing.push('dissolution')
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
        if (node.ref) return []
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
      return collectReusablePeriods(directories)
        .filter((option) => !this.editTargetId || option.ownerId !== this.editTargetId)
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
      if (!this.limited && this.stageRequiredErrors.length) {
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

      if (!this.$refs.historicalLineageCanvas?.validateGraph()) {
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
          entryData.historicalLineage = this.buildHistoricalLineagePayload(currentImagePath)
          delete entryData.periods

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
    buildHistoricalLineagePayload(currentImagePath = null) {
      const stages = (this.historyLineage?.nodes || []).map((draft) => {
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
          return stageIds.has(from) && (stageIds.has(to) || to === this.currentStageId || to === '$current') && from !== to
        })
        .map((link) => {
          const from = String(link.from)
          const to = String(link.to)
          return {
            from,
            // Persist links to the root entry with '$current' so ID changes across
            // submission, moderation, and approval never orphan the current stage.
            to: to === this.currentStageId || to === '$current' ? '$current' : to,
            linkType: link.relation || 'continuity'
          }
        })
        .filter((link, index, list) => list.findIndex((item) => item.from === link.from && item.to === link.to) === index)

      return { version: 2, stages, links }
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

<style scoped>
.new-entry-container {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(240px, 320px);
  align-items: start;
  gap: clamp(20px, 2vw, 40px);
  margin-top: 18px;
  padding: clamp(18px, 3vw, 32px);
  color: var(--color-text);
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-2xl);
  box-shadow: var(--shadow-soft);
}

.new-entry-container--unified {
  width: 100%;
  max-width: none;
  grid-template-columns: minmax(0, 1fr);
}
.new-entry-container--unified .new-entry-content,
.new-entry-container--unified .wide-row {
  width: 100%;
  min-width: 0;
  grid-column: 1;
}
.new-entry-container--unified .listing-new-entry,
.new-entry-container--unified .new-entry-form {
  width: 100%;
  min-width: 0;
  grid-template-columns: minmax(0, 1fr);
  align-items: stretch;
}
.new-entry-container--unified .history-periods--unified,
.new-entry-container--unified .history-periods--unified .lineage-workspace {
  width: 100%;
  max-width: none;
  min-width: 0;
}
.new-entry-preview--inline {
  width: 100%;
  min-width: 0;
  margin: 0;
  padding: 14px;
  position: sticky;
  top: 18px;
  align-self: start;
  box-sizing: border-box;
  border-left: 1px solid var(--color-border);
}
.new-entry-preview--inline h3 { margin: 0 0 14px; }

.entry-mode-switch-row {
  display: flex;
  grid-column: 1 / -1;
  align-items: center;
  gap: 5px;
}
.entry-mode-switch-row .entry-mode-switch {
  margin: 0;
}
.entry-mode-info {
  display: grid;
  width: 18px;
  height: 18px;
  flex: 0 0 18px;
  place-items: center;
  padding: 0;
  border: 0;
  background: transparent;
  cursor: pointer;
}
.entry-mode-info img {
  display: block;
  width: 18px;
  height: 18px;
}
.entry-mode-info:focus-visible {
  outline: 2px solid var(--color-accent);
  outline-offset: 2px;
}

.new-entry-container--moderation {
  display: block;
  margin: 0;
  padding: 0;
  border: 0;
  border-radius: 0;
  background: transparent;
  box-shadow: none;
}

.new-entry-container--moderation .new-entry-form {
  margin-bottom: 0;
}

.new-entry-container--moderation .wide-row {
  grid-column: 1 / -1;
}

.moderation-edit-image-preview {
  display: block;
  width: 100%;
  max-height: 260px;
  margin-bottom: 12px;
  object-fit: contain;
  border-radius: var(--radius-md);
  background: var(--color-background-soft);
}

.new-entry-content {
  display: flex;
  min-width: 0;
  flex-direction: column;
}

.new-entry-intro {
  margin: 0 0 10px;
  padding: 14px 16px;
  color: var(--color-muted);
  background: var(--color-background-soft);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
}

.forgot-guidelines-link {
  display: block;
  margin: 8px 0 0;
  padding: 0;
  border: 0;
  color: var(--color-accent);
  background: transparent;
  font: inherit;
  text-align: left;
  text-decoration: underline;
  text-underline-offset: 3px;
  cursor: pointer;
}

.ai-assistant {
  display: grid;
  gap: 0;
  margin: 0 0 14px;
  padding: 14px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  background: var(--color-background-soft);
}

.ai-assistant p {
  margin: 0;
}
.ai-assistant-title {
  display: flex;
  width: 100%;
  align-items: center;
  gap: 8px;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--color-heading);
  font-size: 1.17em;
  font-weight: 700;
  text-align: left;
  cursor: pointer;
}
.ai-assistant-title > span:first-child {
  font-size: 1.1em;
}
.ai-assistant-title:focus-visible {
  outline: 2px solid var(--color-border-hover);
  outline-offset: 4px;
  border-radius: 2px;
}
.ai-assistant-chevron {
  width: 20px;
  height: 20px;
  margin-left: auto;
  color: var(--color-muted);
  transition: transform 220ms ease;
}
.ai-assistant-chevron.is-open {
  transform: rotate(180deg);
}
.ai-assistant-collapse {
  display: grid;
  grid-template-rows: 0fr;
  margin-top: 0;
  opacity: 0;
  transition:
    grid-template-rows 260ms cubic-bezier(0.2, 0.7, 0.2, 1),
    margin-top 220ms ease,
    opacity 180ms ease;
}
.ai-assistant-collapse.is-open {
  grid-template-rows: 1fr;
  margin-top: 8px;
  opacity: 1;
}
.ai-assistant-content {
  display: grid;
  min-height: 0;
  gap: 8px;
  overflow: hidden;
}
.ai-assistant-inputs {
  display: grid;
  grid-template-columns: minmax(0, 1.5fr) minmax(220px, 1fr);
  align-items: start;
  gap: 10px;
}
.ai-assistant textarea {
  width: 100%;
  min-height: 112px;
  box-sizing: border-box;
  resize: vertical;
}
.ai-assistant-inputs input[type='file'] {
  width: 100%;
  height: auto;
  min-height: 0;
  align-self: start;
  box-sizing: border-box;
  padding: 12px;
  border: 1px dashed var(--color-border-hover);
  border-radius: var(--radius-md);
  background: var(--color-surface);
}
.ai-action-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
}
.ai-review {
  line-height: 1.5;
}

.entry-name-duplicate-alert { margin-bottom: 6px; }

.duplicate-entry-link {
  color: #2459b8;
  text-decoration: underline;
  text-underline-offset: 2px;
}

.duplicate-entry-link:hover {
  color: #163d86;
}

.duplicate-alert-enter-active,
.duplicate-alert-leave-active {
  overflow: hidden;
  transition:
    opacity 180ms ease,
    transform 180ms ease,
    margin 180ms ease,
    padding 180ms ease;
}

.duplicate-alert-enter-from,
.duplicate-alert-leave-to {
  margin-top: 0;
  margin-bottom: 0;
  padding-top: 0;
  padding-bottom: 0;
  opacity: 0;
  transform: translateY(-6px);
}

@media (prefers-reduced-motion: reduce) {
  .duplicate-alert-enter-active,
  .duplicate-alert-leave-active {
    transition-duration: 1ms;
  }
}

.listing-new-entry {
  display: flex;
  flex-direction: column;
}

#newEntryOpener {
  margin-right: 10px;
  margin-top: 15px;
}

.new-entry-form {
  display: grid;
  grid-template-columns: minmax(150px, 0.32fr) minmax(0, 1fr);
  align-items: center;
  column-gap: clamp(14px, 2vw, 26px);
  row-gap: 12px;
  margin: 0px 0 15px;
}

.new-entry-form.mode-transitioning {
  animation: entry-form-mode-in 260ms ease both;
}

@keyframes entry-form-mode-in {
  from {
    opacity: 0.68;
    transform: translateY(7px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@media (prefers-reduced-motion: reduce) {
  .new-entry-form.mode-transitioning {
    animation: none;
  }
}

.new-entry-option-container {
  display: flex;
  flex-direction: column;
  min-width: 0;
  margin-bottom: 0;
  padding: 8px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  background: var(--color-background-soft);
}

.alternative-name-fields {
  min-width: 0;
}

.alternative-name-inputs {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) auto;
  align-items: center;
  gap: 8px;
}

.alternative-name-inputs > input {
  box-sizing: border-box;
  width: 100%;
  min-width: 0;
  min-height: 44px;
}

.new-entry-option-select {
  width: 100%;
  min-width: 0;
  margin-right: 6px;
}

.new-entry-select-controls {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) auto;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.new-entry-select-controls > * {
  box-sizing: border-box;
  min-width: 0;
  width: 100%;
  margin: 0;
}

.membership-options {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
  align-items: start;
}

.membership-option {
  min-width: 0;
}
.membership-option__label {
  display: block;
  margin: 0 0 6px;
  font-size: 13px;
}

.new-entry-option-button {
  width: auto;
  min-width: 76px;
  min-height: 42px;
}

.selected-elements-container {
  display: flex;
  flex-wrap: wrap;
}

.selected-elements-container:not(:empty) {
  gap: 6px;
  margin-top: 8px;
}

.new-entry-form-text {
  display: flex;
  width: fit-content;
  max-width: 100%;
  align-items: center;
  gap: 4px;
  font-size: 14px;
  font-weight: 700;
  color: var(--color-heading);
}

.new-entry-label-content {
  flex: 0 1 auto;
  min-width: 0;
}

.uncertainty-field-control {
  display: flex;
  align-items: center;
  gap: 7px;
  width: 100%;
  min-width: 0;
}
.new-entry-container--moderation
  .new-entry-form-text:has(+ .uncertainty-field-control.moderation-field-changed) {
  padding: 2px 6px;
  border: 1px solid rgb(245 200 74 / 35%);
  border-radius: 4px;
  background: rgb(245 200 74 / 14%);
  color: var(--color-heading);
}
.new-entry-container--moderation
  .new-entry-form
  :deep(
    .normal-entry-identity-fields
      .new-entry-form-text:has(+ .uncertainty-field-control.moderation-field-changed)
  ) {
  padding: 2px 6px;
  border: 1px solid rgb(245 200 74 / 35%);
  border-radius: 4px;
  background: rgb(245 200 74 / 14%);
  color: var(--color-heading);
}

.uncertainty-field-control > input,
.uncertainty-field-control > .new-entry-option-container,
.uncertainty-field-control > .new-entry-type,
.uncertainty-field-control > .vue-datepicker,
.uncertainty-field-control > div {
  flex: 1;
  min-width: 0;
}

.uncertainty-field-control :deep(.uncertainty-toggle) {
  margin-left: 0;
  margin-right: 0;
}

.new-entry-location-note {
  margin: 0 0 8px;
  color: var(--color-muted);
  font-size: 12px;
}

div.new-entry-type {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  column-gap: 0;
  row-gap: 8px;
  padding: 8px 0;
}

.new-entry-type label,
.flag-radio {
  cursor: pointer;
}

.image-url-input-wrapper {
  position: relative;
  width: 100%;
}

.new-entry-type input[type='checkbox'] {
  margin-right: 5px;
}

.new-entry-type label {
  margin-right: 14px;
}

.new-entry-form > input[type='text'],
.new-entry-form > input[type='url'],
.new-entry-form > input[type='email'],
.new-entry-form > input[type='date'] {
  width: 100%;
  min-height: 44px;
}

.new-entry-form :deep(.dp__main) {
  width: 100%;
}

.new-entry-form :deep(.dp__input) {
  min-height: 44px;
  border-radius: var(--radius-md);
}

.flag-preview {
  max-width: 100%;
  max-height: 200px;
}

.wide-row {
  display: flex;
  flex-direction: column;
  align-items: center;
  grid-column: span 2;
  margin-top: 10px;
  padding-top: 20px;
  border-top: 1px solid var(--color-border);
}
.stage-required-error {
  width: min(100%, 900px);
  margin: 0 0 12px;
  text-align: left;
}

#addEntryButton {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  margin-top: 16px;
  min-height: 48px;
  box-shadow: var(--shadow-soft);
}

#addEntryButton:disabled {
  cursor: wait;
  opacity: 0.78;
}

#previewTitle {
  text-align: center;
  margin: 0 0 20px 0;
}

.submit-spinner {
  vertical-align: middle;
}

.new-entry-preview {
  display: flex;
  flex-direction: column;
  align-items: center;
  position: sticky;
  top: 18px;
  width: 100%;
  min-width: 0;
  padding: 18px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-xl);
  background: var(--color-background-soft);
}

.new-entry-preview :deep(.simple-directory-entry) {
  align-self: center;
}

.new-entry-preview p {
  text-align: center;
}

.tooltip-activator {
  display: inline-block;
  flex: 0 0 16px;
  margin-left: 0;
  width: 16px;
  cursor: pointer;
  vertical-align: middle;
}

.flag-preview-container {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 7px;
  min-width: 0;
}

.flag-preview-container input[type='file'] {
  width: 100%;
  padding: 10px;
  border: 1px dashed var(--color-border-hover);
  border-radius: var(--radius-md);
  background: var(--color-background-soft);
}

.flag-preview-container > label {
  color: var(--color-muted);
  font-size: 13px;
}

.flag-radio {
  display: flex;
  align-items: center;
  margin-right: 10px;
}

@media (max-width: 900px) {
  .new-entry-container {
    grid-template-columns: minmax(0, 1fr);
  }

  .new-entry-preview:not(.new-entry-preview--inline) {
    position: static;
    align-items: flex-start;
  }
}

@media (max-width: 720px) {
  .new-entry-preview--inline {
    position: static;
  }
}

@media (max-width: 600px) {
  .ai-assistant-inputs {
    grid-template-columns: minmax(0, 1fr);
  }

  .new-entry-container {
    gap: 18px;
    padding: 14px;
    border-radius: var(--radius-xl);
  }

  .new-entry-form {
    grid-template-columns: minmax(0, 1fr);
    row-gap: 6px;
  }

  .new-entry-form-text {
    margin-top: 8px;
  }

  .new-entry-form > input,
  .new-entry-form > :deep(.dp__main),
  .new-entry-form > .new-entry-option-container,
  .new-entry-form > .new-entry-type,
  .new-entry-form > div,
  .wide-row {
    grid-column: 1;
  }

  .new-entry-option-container > div:first-child {
    flex-wrap: wrap;
    gap: 6px;
  }

  .alternative-name-inputs {
    grid-template-columns: minmax(0, 1fr);
  }

  .alternative-name-inputs .new-entry-option-button {
    width: 100%;
  }

  .new-entry-select-controls {
    grid-template-columns: minmax(0, 1fr) auto;
  }

  .membership-options {
    grid-template-columns: minmax(0, 1fr);
  }

  .new-entry-select-controls select {
    grid-column: 1 / -1;
  }

  .new-entry-option-container > div:first-child > * {
    flex: 1 1 100%;
    margin: 0;
  }

  .new-entry-option-button {
    width: 100%;
  }
}

.history-periods {
  grid-column: 1 / -1;
  margin: 4px 0 8px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  background: var(--color-background-soft);
}
.history-periods--unified {
  grid-column: 1 / -1;
  width: 100%;
  min-width: 0;
  margin: 0;
  border: 0;
  border-radius: 0;
  background: transparent;
}
.history-periods-toggle {
  display: flex;
  width: 100%;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 12px 16px;
  border: 0;
  background: transparent;
  color: var(--color-heading);
  font: inherit;
  font-size: 1em;
  font-weight: 700;
  text-align: left;
  cursor: pointer;
}

.history-periods-chevron {
  width: 20px;
  height: 20px;
  color: var(--color-muted);
  transition: transform 220ms ease;
}

.history-periods-chevron.is-open {
  transform: rotate(180deg);
}

.history-periods-body {
  display: grid;
  grid-template-rows: 0fr;
  margin: 0;
  opacity: 0;
  transition:
    grid-template-rows 260ms cubic-bezier(0.2, 0.7, 0.2, 1),
    opacity 180ms ease;
}

.history-periods-body.is-open {
  grid-template-rows: 1fr;
  opacity: 1;
}

.history-periods-body > * {
  min-height: 0;
}

.history-periods-inner {
  padding: 0 16px 14px;
}

.new-entry-form-heading {
  margin: 0 0 18px;
  color: var(--color-heading);
  font-size: clamp(1.25rem, 2vw, 1.6rem);
  line-height: 1.25;
}

</style>
