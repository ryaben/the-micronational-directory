<script setup>
import { defineAsyncComponent } from 'vue'
import { language } from '../../composables/userSettings.js'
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
import { createGitHubIssue } from '../../utils/githubFunctions.js'
import { createFirestoreStyleId } from '../../utils/firestoreStyleId.js'
import { buildTooltipTexts } from '../../utils/entryFieldGuidance.js'
import {
  matchesWholeWords as matchWholeNameWords,
  micronationNameVariants
} from '../../utils/nameMatching.mjs'
import ChevronDownIcon from '../icons/ChevronDownIcon.vue'
import HistoricalPeriodEditor from './HistoricalPeriodEditor.vue'
import {
  collectReusablePeriods,
  snapshotHistoricalStage,
  timestampSeconds
} from '../../utils/historicalPeriods.js'
import '@vuepic/vue-datepicker/dist/main.css'

const LocationPicker = defineAsyncComponent(() => import('../maps/LocationPicker.vue'))

defineProps({
  theme: {
    type: String,
    default: 'dark'
  },
  entryType: {
    type: String,
    required: false,
    default: 'micronation'
  },
  limited: { type: Boolean, default: false },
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
      (element) => element.approved && element.searchDisplay && element.filterDisplay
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
  'update:limited'
])
</script>

<template>
  <Transition name="opacity">
    <div
      class="new-entry-container"
      :class="{ 'new-entry-container--moderation': isModerationEditor }"
    >
      <div v-if="!isModerationEditor && !directoryEdit" class="entry-mode-switch-row">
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
        <p v-if="!isModerationEditor" class="new-entry-intro">
          {{ $t('entryForm.readInstructionsBeforeUncertainty') }}
          <UncertaintyToggle :active="true" disabled style="margin: 0 4px" />
          <span v-html="$t('entryForm.readInstructionsAfterUncertainty')"></span>
        </p>
        <section v-if="!isModerationEditor && !limited" class="ai-assistant">
          <button
            type="button"
            class="ai-assistant-title"
            :aria-expanded="aiPanelOpen"
            aria-controls="ai-assistant-panel"
            @click="aiPanelOpen = !aiPanelOpen"
          >
            <span aria-hidden="true">✨</span>
            <span>{{ $t('entryForm.aiTitle') }}</span>
            <ChevronDownIcon
              class="ai-assistant-chevron"
              :class="{ 'is-open': aiPanelOpen }"
              aria-hidden="true"
            />
          </button>
          <div
            id="ai-assistant-panel"
            class="ai-assistant-collapse"
            :class="{ 'is-open': aiPanelOpen }"
            :aria-hidden="!aiPanelOpen"
            :inert="!aiPanelOpen"
          >
            <div class="ai-assistant-content">
              <p>
                {{ $t('entryForm.aiDescription') }}
              </p>
              <div class="ai-assistant-inputs">
                <textarea
                  v-model="aiSourceText"
                  rows="4"
                  maxlength="12000"
                  :placeholder="$t('entryForm.aiPlaceholder')"
                ></textarea>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,.pdf"
                  @change="onAiFileChange"
                />
              </div>
              <button
                type="button"
                class="login-button short color-transition ai-action-button"
                :disabled="aiBusy || (!aiSourceText.trim() && !aiSourceFile)"
                @click="extractEntryWithAI"
              >
                <span v-if="aiBusy" class="loading-spinner submit-spinner" aria-hidden="true"></span>
                <span :role="aiBusy ? 'status' : null">{{
                  $t(aiBusy ? 'entryForm.analyzing' : 'entryForm.suggestValues')
                }}</span>
              </button>
            </div>
          </div>
        </section>
        <Transition name="duplicate-alert">
          <div
            v-if="!isModerationEditor && duplicateMicronation"
            class="entry-name-duplicate-alert"
            role="alert"
          >
            <strong>
              {{ $t('entryForm.duplicateStart') }}
              <router-link
                class="duplicate-entry-link"
                :to="`/directory/${duplicateMicronation.name.main}`"
              >
                {{ duplicateMicronation.name.main }}
              </router-link>
              {{ $t('entryForm.duplicateEnd') }}
            </strong>
            <span>{{ $t('entryForm.checkExisting') }}</span>
          </div>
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
                    $t(
                      entryType === 'micronation'
                        ? 'entryForm.micronationNamePlaceholder'
                        : 'entryForm.organizationNamePlaceholder'
                    )
                  "
                />
              </div>

              <label
                v-if="entryType === 'micronation'"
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
                v-if="entryType === 'micronation'"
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
                  $t(
                    entryType === 'micronation'
                      ? 'entryForm.flagOptional'
                      : 'entryForm.logoOptional'
                  )
                }}</span>
                <img
                  src="/images/info.png"
                  :alt="$t('entryForm.info')"
                  class="tooltip-activator"
                  @click="activeTooltipIndex === 14 ? '' : activateTooltip(14, 'Flag', $event)"
                />
              </label>
              <div
                class="uncertainty-field-control flag-input-control"
                :class="{
                  'moderation-field-changed': isPublishedFieldChanged(
                    entryType === 'micronation' ? 'flag' : 'logo'
                  )
                }"
              >
                <div class="new-entry-option-container flag-preview-container">
                  <img
                    v-if="(isModerationEditor && editImageValue) || flagPreview"
                    :src="isModerationEditor ? editImageValue : flagPreview"
                    class="moderation-edit-image-preview"
                    @load="flagImageLoading = false"
                    @error="flagImageLoading = false"
                    :alt="
                      $t(
                        entryType === 'micronation'
                          ? 'entryForm.currentFlag'
                          : 'entryForm.currentLogo'
                      )
                    "
                  />
                  <ModerationImageEditor
                    v-if="isModerationEditor"
                    v-model="editImageValue"
                    :asset-type="entryType === 'micronation' ? 'flag' : 'logo'"
                    @image-change="emit('edit-image-change', $event)"
                  />
                  <template v-else>
                    <div class="image-url-input-wrapper">
                      <input id="limitedEntryImage" v-model="formPlaceholders.newEntryFlag" name="flagImage" type="text" ref="flagURLInput" @input="scheduleImagePreview($event.target.value)" :placeholder="$t('entryForm.imageUrlPlaceholder')" :required="!limited && !directoryEdit" />
                      <span v-if="flagImageLoading" class="image-loading-indicator" aria-label="Loading image"></span>
                      <button v-if="formPlaceholders.newEntryFlag" type="button" class="clear-image-button" aria-label="Clear image" @click="clearEntryImage">×</button>
                    </div>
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
            <template v-else>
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

              <label v-if="entryType === 'micronation'" class="new-entry-form-text mandatory">
                <span class="new-entry-label-content">{{ $t('entryForm.type') }}</span>
                <img
                  src="/images/info.png"
                  :alt="$t('entryForm.info')"
                  class="tooltip-activator"
                  @click="activateTooltip(5, 'Type', $event)"
                />
              </label>
              <div
                v-if="entryType === 'micronation'"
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
                v-if="entryType === 'micronation'"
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
                v-if="entryType === 'micronation'"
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
                v-if="entryType === 'micronation'"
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
                v-if="entryType === 'micronation'"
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
                v-if="entryType === 'micronation'"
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
                v-if="entryType === 'micronation'"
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
                v-if="entryType === 'micronation'"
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
                v-if="entryType === 'micronation'"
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
                  {{ $t(entryType === 'micronation' ? 'entryForm.flag' : 'entryForm.logo') }}</span
                >
                <img
                  src="/images/info.png"
                  :alt="$t('entryForm.info')"
                  class="tooltip-activator"
                  @click="activeTooltipIndex === 14 ? '' : activateTooltip(14, 'Flag', $event)"
                />
              </label>
              <div
                class="uncertainty-field-control flag-input-control"
                :class="{
                  'moderation-field-changed': isPublishedFieldChanged(
                    entryType === 'micronation' ? 'flag' : 'logo'
                  )
                }"
              >
                <UncertaintyToggle
                  :active="isUncertain(entryType === 'micronation' ? 'flag' : 'logo')"
                  @toggle="toggleUncertain(entryType === 'micronation' ? 'flag' : 'logo')"
                />
                <div class="new-entry-option-container flag-preview-container">
                  <img
                    v-if="isModerationEditor && editImageValue"
                    :src="editImageValue"
                    class="moderation-edit-image-preview"
                    :alt="
                      $t(
                        entryType === 'micronation'
                          ? 'entryForm.currentFlag'
                          : 'entryForm.currentLogo'
                      )
                    "
                  />
                  <ModerationImageEditor
                    v-if="isModerationEditor"
                    v-model="editImageValue"
                    :asset-type="entryType === 'micronation' ? 'flag' : 'logo'"
                    @image-change="emit('edit-image-change', $event)"
                  />
                  <template v-else>
                    <div class="image-url-input-wrapper">
                      <input v-model="formPlaceholders.newEntryFlag" name="flagImage" type="text" ref="flagURLInput" @input="scheduleImagePreview($event.target.value)" :placeholder="$t('entryForm.imageUrlPlaceholder')" :required="!directoryEdit" />
                      <span v-if="flagImageLoading" class="image-loading-indicator" aria-label="Loading image"></span>
                      <button v-if="formPlaceholders.newEntryFlag" type="button" class="clear-image-button" aria-label="Clear image" @click="clearEntryImage">×</button>
                    </div>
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

              <template v-if="entryType === 'micronation' && userIsModerator">
                <label for="newEntryEnhancedFlag" class="new-entry-form-text">
                  <span class="new-entry-label-content">
                    <span>{{ $t('entryForm.flagEnhanced') }}</span>
                    <br />
                    <span
                      >(<router-link :to="{ name: 'FlagRevival' }">{{
                        $t('flagRevival.title')
                      }}</router-link
                      >)
                    </span>
                  </span>
                </label>
                <div class="uncertainty-field-control flag-input-control">
                  <UncertaintyToggle :active="false" disabled />
                  <div class="new-entry-option-container flag-preview-container">
                    <img
                      v-if="enhancedFlagPreview"
                      :src="enhancedFlagPreview"
                      class="moderation-edit-image-preview"
                      alt="Enhanced flag preview"
                      @load="enhancedFlagImageLoading = false"
                      @error="enhancedFlagImageLoading = false"
                    />
                    <div class="image-url-input-wrapper">
                      <input id="newEntryEnhancedFlag" v-model="formPlaceholders.newEntryEnhancedFlag" type="text" @input="scheduleEnhancedFlagPreview($event.target.value)" :placeholder="$t('entryForm.imageUrlPlaceholder')" />
                      <span v-if="enhancedFlagImageLoading" class="image-loading-indicator" aria-label="Loading image"></span>
                      <button v-if="formPlaceholders.newEntryEnhancedFlag" type="button" class="clear-image-button" aria-label="Clear image" @click="clearEnhancedFlagImage">×</button>
                    </div>
                  </div>
                </div>
              </template>
            </template>

            <section
              v-if="!limited"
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
                <p class="history-periods-desc">{{ $t('entryForm.periods.description') }}</p>

                <label v-if="directoryEdit" class="history-new-stage-toggle">
                  <input v-model="newStageEdit" type="checkbox" />
                  <span>{{ $t('entryForm.periods.editAsNewStage') }}</span>
                </label>
                <p v-if="directoryEdit && newStageEdit" class="history-new-stage-hint">
                  {{ $t('entryForm.periods.editAsNewStageHint') }}
                </p>

                <p v-if="!historyPeriods.length" class="history-periods-empty">
                  {{ $t('entryForm.periods.empty') }}
                </p>

                <TransitionGroup tag="div" name="history-stage" class="history-periods-list">
                  <template v-for="(item, index) in historyPeriods" :key="item._key || index">
                    <div v-if="Array.isArray(item)" class="history-parallel-group">
                      <div class="history-parallel-group-head">
                        <span class="history-parallel-label">{{
                          $t('entryForm.periods.parallel')
                        }}</span>
                        <div class="history-parallel-group-controls">
                          <button
                            v-if="index > 0"
                            type="button"
                            class="icon-action-button color-transition"
                            :title="$t('entryForm.periods.moveUp')"
                            :aria-label="$t('entryForm.periods.moveUp')"
                            @click="moveHistoryItem(index, -1)"
                          >
                            ↑
                          </button>
                          <button
                            v-if="index < historyPeriods.length - 1"
                            type="button"
                            class="icon-action-button color-transition"
                            :title="$t('entryForm.periods.moveDown')"
                            :aria-label="$t('entryForm.periods.moveDown')"
                            @click="moveHistoryItem(index, 1)"
                          >
                            ↓
                          </button>
                          <button
                            type="button"
                            class="icon-action-button icon-action-button--danger color-transition"
                            :title="$t('entryForm.periods.removeGroup')"
                            :aria-label="$t('entryForm.periods.removeGroup')"
                            @click="removeHistoryGroup(index)"
                          >
                            ×
                          </button>
                        </div>
                      </div>
                      <TransitionGroup tag="div" name="history-stage" class="history-parallel-stages">
                        <HistoricalPeriodEditor
                          v-for="(draft, draftIndex) in item"
                          :key="draft._key"
                          v-model="item[draftIndex]"
                          :entry-type="entryType"
                          :inherited-values="inheritedPeriodValues"
                          :stage-number="stageNumbers.get(draft._key) || 0"
                          :dark="theme === 'dark'"
                          :micronations-directory="micronationsDirectory"
                          :organizations-directory="organizationsDirectory"
                          :can-move-up="draftIndex > 0"
                          :can-move-down="draftIndex < item.length - 1"
                          @move-up="moveGroupPeriod(item, draftIndex, -1)"
                          @move-down="moveGroupPeriod(item, draftIndex, 1)"
                          @activate-tooltip="activateTooltip"
                          @remove="removeGroupPeriod(item, draftIndex)"
                        />
                      </TransitionGroup>
                      <div class="history-group-actions">
                        <button
                          type="button"
                          class="history-group-add"
                          @click="addGroupPeriod(item)"
                        >
                          {{ $t('entryForm.periods.addGroupStage') }}
                        </button>
                        <MultiSelectDropdown
                          v-if="stageOptionsForGroup(item).length"
                          :options="stageOptionsForGroup(item)"
                          :model-value="groupStageRefs(item)"
                          :placeholder="$t('entryForm.periods.importExisting')"
                          :searchable="true"
                          :search-placeholder="$t('entryForm.periods.importExisting')"
                          :selected-count-label="$t('entryForm.selectedCount')"
                          :no-options-label="$t('entryForm.noResults')"
                          :aria-label="$t('entryForm.periods.importExisting')"
                          class="history-group-import"
                          @update:model-value="onGroupStageImportChange(item, $event)"
                        />
                      </div>
                    </div>
                    <HistoricalPeriodEditor
                      v-else
                      v-model="historyPeriods[index]"
                      :entry-type="entryType"
                      :inherited-values="inheritedPeriodValues"
                      :stage-number="stageNumbers.get(item._key) || 0"
                      :dark="theme === 'dark'"
                      :micronations-directory="micronationsDirectory"
                      :organizations-directory="organizationsDirectory"
                      :can-move-up="index > 0"
                      :can-move-down="index < historyPeriods.length - 1"
                      @move-up="moveHistoryItem(index, -1)"
                      @move-down="moveHistoryItem(index, 1)"
                      @activate-tooltip="activateTooltip"
                      @remove="removeHistoryPeriod(index)"
                    />
                  </template>
                </TransitionGroup>

                <div class="history-periods-actions">
                  <button
                    type="button"
                    class="login-button short color-transition"
                    @click="addHistoryPeriod"
                  >
                    {{ $t('entryForm.periods.add') }}
                  </button>
                  <button
                    type="button"
                    class="login-button short color-transition"
                    @click="addHistoryParallelGroup"
                  >
                    {{ $t('entryForm.periods.addParallel') }}
                  </button>
                  <MultiSelectDropdown
                    v-if="reusableStageOptions.length"
                    :options="reusableStageOptions"
                    :model-value="importedStageRefs"
                    :placeholder="$t('entryForm.periods.importExisting')"
                    :searchable="true"
                    :search-placeholder="$t('entryForm.periods.importExisting')"
                    :selected-count-label="$t('entryForm.selectedCount')"
                    :no-options-label="$t('entryForm.noResults')"
                    :aria-label="$t('entryForm.periods.importExisting')"
                    class="history-existing-select"
                    @update:model-value="onStageImportChange"
                  />
                </div>
                </div>
              </div>
            </section>

            <div class="wide-row">
              <Recaptcha v-if="!isModerationEditor" @checkbox="checkRecaptcha" />
              <button
                id="addEntryButton"
                type="submit"
                :disabled="
                  isModerationEditor ? saving || imageProcessing : !passedRecaptcha || isSubmitting
                "
                :aria-busy="isModerationEditor ? saving : isSubmitting"
                class="login-button short color-transition"
              >
                <span
                  v-if="isSubmitting || (isModerationEditor && saving)"
                  class="loading-spinner submit-spinner"
                  aria-hidden="true"
                ></span>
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

      <div v-if="!isModerationEditor" class="new-entry-preview">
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
          v-else-if="entryType === 'micronation'"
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
            flag: flagPreview,
            motto: formPlaceholders.newEntryMotto,
            type: checkTypes,
            languages: formPlaceholders.newEntryLanguages,
            capital: formPlaceholders.newEntryCapital,
            currency: formPlaceholders.newEntryCurrency,
            foundationDate: { seconds: Math.floor(new Date(foundationDate).getTime() / 1000) },
            memberships: formPlaceholders.newEntryMemberships,
            contactInfo: formPlaceholders.newEntryEmails,
            websites: formPlaceholders.newEntryWebsites,
            approved: true
          }"
        />
        <OrganizationEntry
          v-else-if="entryType === 'organization'"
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
            logo: flagPreview,
            motto: formPlaceholders.newEntryMotto,
            languages: formPlaceholders.newEntryLanguages,
            foundationDate: { seconds: Math.floor(new Date(foundationDate).getTime() / 1000) },
            contactInfo: formPlaceholders.newEntryEmails,
            websites: formPlaceholders.newEntryWebsites,
            approved: true
          }"
        />
      </div>
    </div>
  </Transition>
</template>

<script>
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
    return { ...base, ref: period.ref }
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

function withPeriodGroupKey(group) {
  if (!group._key) group._key = nextPeriodDraftKey()
  return group
}

function periodDraftsFromPeriods(periods, inherited = {}) {
  return (Array.isArray(periods) ? periods : [])
    .map((item) =>
      Array.isArray(item)
        ? withPeriodGroupKey(item.map((period) => periodToDraft(period, inherited)).filter(Boolean))
        : periodToDraft(item, inherited)
    )
    .filter((item) => (Array.isArray(item) ? item.length > 0 : item))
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
    HelpTooltip
  },
  data() {
    const entry = this.initialEntry || {}
    const location = entry.location || {}
    const foundationDate = entry.foundationDate
    const foundationSeconds = foundationDate?._seconds ?? foundationDate?.seconds
    const dissolutionDate = entry.dissolutionDate
    const dissolutionSeconds = dissolutionDate?._seconds ?? dissolutionDate?.seconds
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
      enhancedFlagImageLoading: false,
      limitedTexts: Array.isArray(entry.texts) ? [...entry.texts] : [],
      editImageValue: entry.flag || entry.logo || '',
      enhancedFlagPreview: entry.flagEnhanced || '',
      passedRecaptcha: false,
      isSubmitting: false,
      aiPanelOpen: false,
      aiSourceText: '',
      aiSourceFile: null,
      aiBusy: false,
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
      historyOpen: false,
      newStageEdit: false,
      historyPeriods: periodDraftsFromPeriods(entry.periods, inheritedPeriodFields(entry))
    }
  },
  watch: {
    organizationsDirectory: {
      immediate: true,
      handler(directory) {
        if (this.entryType !== 'micronation' || !directory?.length) return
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
    userIsModerator() {
      return store.getters.moderators.some(
        (email) => email.toLowerCase() === auth.currentUser?.email?.toLowerCase()
      )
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
          ...(this.entryType === 'micronation'
            ? { title: this.formPlaceholders.newEntryTitle }
            : {})
        },
        ...(this.entryType === 'micronation'
          ? { flag: this.flagPreview }
          : { logo: this.flagPreview }),
        texts: this.limitedTexts
      }
    },
    duplicateMicronation() {
      const enteredName = this.formPlaceholders.newEntryName.trim()
      if (this.entryType !== 'micronation' || !enteredName) return null
      return (
        this.directoryData.find((entry) =>
          micronationNameVariants(entry.name).some((name) =>
            this.matchesWholeWords(name, enteredName)
          )
        ) || null
      )
    },
    stageNumbers() {
      const numbers = new Map()
      let count = 0
      for (const item of this.historyPeriods) {
        if (Array.isArray(item)) {
          for (const draft of item) numbers.set(draft._key, ++count)
        } else {
          numbers.set(item._key, ++count)
        }
      }
      return numbers
    },
    importedStageRefs() {
      const refs = []
      const seen = new Set()
      const add = (ref) => {
        if (ref && !seen.has(ref)) {
          seen.add(ref)
          refs.push(ref)
        }
      }
      for (const item of this.historyPeriods) {
        if (Array.isArray(item)) {
          for (const draft of item) add(draft?.ref)
        } else {
          add(item?.ref)
        }
      }
      return refs
    },
    reusableStageOptions() {
      const extra = Array.isArray(this.directoryData) ? this.directoryData : []
      const micronations =
        this.entryType === 'micronation'
          ? [...(this.micronationsDirectory || []), ...extra]
          : this.micronationsDirectory || []
      const organizations =
        this.entryType === 'organization'
          ? [...(this.organizationsDirectory || []), ...extra]
          : this.organizationsDirectory || []
      return collectReusablePeriods({ micronations, organizations })
        .filter((option) => !this.editTargetId || option.ownerId !== this.editTargetId)
        .map((option) => ({
          key: option.id,
          value: option.id,
          label: option.displayName,
          image: option.image
        }))
    }
  },
  methods: {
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
              this.entryType === 'micronation'
                ? {
                    ...(this.initialEntry?.name || {}),
                    main: this.formPlaceholders.newEntryName,
                    title: this.formPlaceholders.newEntryTitle
                  }
                : { ...(this.initialEntry?.name || {}), main: this.formPlaceholders.newEntryName },
            texts: [...this.limitedTexts],
            limited: true,
            uncertain: [],
            [this.entryType === 'micronation' ? 'flag' : 'logo']:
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
        const entryData = {
          name:
            this.entryType === 'micronation'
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
        entryData.periods = this.buildPeriodsPayload(currentImagePath)
        if (this.entryType === 'micronation') {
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
              this.entryType === 'micronation'
                ? { main: cleanName, title: this.formPlaceholders.newEntryTitle.trim() }
                : { main: cleanName },
            texts: [...this.limitedTexts],
            limited: true,
            uncertain: [],
            author: {
              name: auth.currentUser?.displayName || '',
              email: auth.currentUser?.email || '',
              language: language.value
            }
          }
          const imageField = this.entryType === 'micronation' ? 'flag' : 'logo'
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
            id: this.directoryEdit ? this.editTargetId : createFirestoreStyleId(),
            name:
              this.entryType === 'micronation'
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
            author: {
              name: auth.currentUser.displayName,
              email: auth.currentUser.email,
              language: language.value
            },
            foundationDate: this.foundationDate,
            dissolutionDate: this.dissolutionDate
              ? { seconds: Math.floor(new Date(this.dissolutionDate).getTime() / 1000) }
              : null
          }

          if (this.entryType === 'micronation') {
            entryData.type = this.checkTypes
            entryData.capital = this.formPlaceholders.newEntryCapital
            entryData.currency = this.formPlaceholders.newEntryCurrency
            entryData.memberships = this.formPlaceholders.newEntryMemberships
            if (this.userIsModerator) {
              entryData.flagEnhanced = this.formPlaceholders.newEntryEnhancedFlag?.trim() || ''
            }

            entryData.location = this.physicalType
              ? {
                  latitude: this.locationPickerMarkerPosition[1],
                  longitude: this.locationPickerMarkerPosition[0]
                }
              : null

            const flagValue = String(this.formPlaceholders.newEntryFlag || '').trim()
            if (flagValue) entryData.flag = flagValue
          } else if (this.entryType === 'organization') {
            const logoValue = String(this.formPlaceholders.newEntryFlag || '').trim()
            if (logoValue) entryData.logo = logoValue
          }

          const currentImagePath =
            String(this.formPlaceholders.newEntryFlag || '').trim() || null
          const periodsPayload = this.buildPeriodsPayload(currentImagePath)
          if (
            periodsPayload.length ||
            (this.directoryEdit && this.initialEntry?.periods !== undefined)
          ) {
            entryData.periods = periodsPayload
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
    async fileToBase64(file) {
      return new Promise((resolve, reject) => {
        const reader = new FileReader()
        reader.readAsDataURL(file)
        reader.onload = () => resolve(reader.result)
        reader.onerror = (error) => reject(error)
      })
    },
    onAiFileChange(event) {
      const file = event.target.files?.[0] || null
      if (file && file.size > 3 * 1024 * 1024) {
        event.target.value = ''
        this.aiSourceFile = null
        return notify({
          title: this.$t('entryForm.messages.aiAssistant'),
          text: this.$t('entryForm.messages.imageTooLarge'),
          type: 'error'
        })
      }
      this.aiSourceFile = file
    },
    async extractEntryWithAI() {
      if (this.limited || this.isModerationEditor || this.aiBusy) return
      this.aiBusy = true
      try {
        let file
        if (this.aiSourceFile) {
          file = {
            name: this.aiSourceFile.name,
            mimeType: this.aiSourceFile.type || 'application/octet-stream',
            data: await this.fileToBase64(this.aiSourceFile)
          }
        }
        const response = await fetch('/api/ai-assistant', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'extract',
            entryType: this.entryType,
            text: this.aiSourceText,
            file
          })
        })
        const payload = await response.json()
        if (!response.ok) throw new Error(payload.error || 'AI extraction failed.')

        const entry =
          payload.entry && typeof payload.entry === 'object' && !Array.isArray(payload.entry)
            ? payload.entry
            : {}
        let populatedFields = 0
        const name = typeof entry.name === 'string' ? { main: entry.name } : entry.name || {}
        if (typeof name.main === 'string' && name.main.trim()) {
          this.formPlaceholders.newEntryName = name.main.trim()
          populatedFields++
        }
        if (this.entryType === 'micronation') {
          if (typeof name.title === 'string' && name.title.trim()) {
            this.formPlaceholders.newEntryTitle = name.title.trim()
            populatedFields++
          }
          if (Array.isArray(name.alt)) {
            const altNames = name.alt
              .map((item) => (typeof item === 'string' ? { main: item, title: '' } : item))
              .filter((item) => item && typeof item.main === 'string' && item.main.trim())
            if (altNames.length) {
              this.formPlaceholders.newEntryAltNames = altNames
              populatedFields++
            }
          }
          if (typeof entry.capital === 'string' && entry.capital.trim()) {
            this.formPlaceholders.newEntryCapital = entry.capital.trim()
            populatedFields++
          }
          if (typeof entry.currency === 'string' && entry.currency.trim()) {
            this.formPlaceholders.newEntryCurrency = entry.currency.trim()
            populatedFields++
          }
          if (Array.isArray(entry.memberships)) {
            const memberships = entry.memberships.filter(
              (item) => typeof item === 'string' && item.trim()
            )
            if (memberships.length) {
              this.formPlaceholders.newEntryMemberships = memberships
              populatedFields++
            }
          }
          if (Array.isArray(entry.type)) {
            const types = entry.type.filter((type) =>
              ['Physical', 'Digital', 'Fictional'].includes(type)
            )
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
        if (Array.isArray(entry.languages)) {
          const languages = entry.languages.filter(
            (item) => typeof item === 'string' && item.trim()
          )
          if (languages.length) {
            this.formPlaceholders.newEntryLanguages = languages
            populatedFields++
          }
        }
        if (Array.isArray(entry.contactInfo)) {
          const contacts = entry.contactInfo.filter(
            (item) => typeof item === 'string' && item.trim()
          )
          if (contacts.length) {
            this.formPlaceholders.newEntryEmails = contacts
            populatedFields++
          }
        }
        if (Array.isArray(entry.websites)) {
          const websites = entry.websites.filter((item) => typeof item === 'string' && item.trim())
          if (websites.length) {
            this.formPlaceholders.newEntryWebsites = websites
            populatedFields++
          }
        }
        if (entry.foundationDate) {
          const date = new Date(entry.foundationDate)
          if (!Number.isNaN(date.getTime())) {
            this.foundationDate = date
            populatedFields++
          }
        }

        const imageUrl = this.entryType === 'micronation' ? entry.flag : entry.logo
        if (typeof imageUrl === 'string' && imageUrl.trim()) {
          this.formPlaceholders.newEntryFlag = imageUrl.trim()
          this.displayImage(imageUrl.trim())
          populatedFields++
        }

        if (!populatedFields) {
          notify({
            title: this.$t('entryForm.messages.aiAssistant'),
            text: this.$t('entryForm.messages.invalidAiFields'),
            type: 'error'
          })
          return
        }

        this.uncertainFields = [
          ...new Set([
            ...this.uncertainFields,
            ...(Array.isArray(entry.uncertain) ? entry.uncertain : [])
          ])
        ]
        notify({
          title: this.$t('entryForm.messages.suggestionsReady'),
          text: this.$t('entryForm.messages.reviewSuggestions'),
          type: 'success'
        })
      } catch (error) {
        notify({
          title: this.$t('entryForm.messages.aiAssistant'),
          text: error.message || this.$t('entryForm.messages.couldNotAnalyze'),
          type: 'error'
        })
      } finally {
        this.aiBusy = false
      }
    },
    searchElement(value) {
      const normalizedName = value.trim().toLocaleLowerCase()
      return this.directoryData.find((entry) => {
        if (this.entryType === 'micronation') {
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
    addHistoryPeriod() {
      this.historyPeriods.push(blankPeriodDraft(this.inheritedPeriodValues))
    },
    addHistoryParallelGroup() {
      this.historyPeriods.push(
        withPeriodGroupKey([
          blankPeriodDraft(this.inheritedPeriodValues),
          blankPeriodDraft(this.inheritedPeriodValues)
        ])
      )
    },
    moveHistoryItem(index, direction) {
      const target = index + direction
      if (target < 0 || target >= this.historyPeriods.length) return
      const [item] = this.historyPeriods.splice(index, 1)
      this.historyPeriods.splice(target, 0, item)
    },
    moveGroupPeriod(group, index, direction) {
      const target = index + direction
      if (target < 0 || target >= group.length) return
      const [draft] = group.splice(index, 1)
      group.splice(target, 0, draft)
    },
    removeHistoryGroup(index) {
      if (!window.confirm(this.$t('entryForm.periods.removeGroupConfirm'))) return
      this.historyPeriods.splice(index, 1)
    },
    addGroupPeriod(group) {
      group.push(blankPeriodDraft(this.inheritedPeriodValues))
    },
    removeHistoryPeriod(index) {
      this.historyPeriods.splice(index, 1)
    },
    removeGroupPeriod(group, groupIndex) {
      group.splice(groupIndex, 1)
      const listIndex = this.historyPeriods.indexOf(group)
      if (listIndex > -1 && group.length === 1) {
        this.historyPeriods.splice(listIndex, 1, group[0])
      } else if (listIndex > -1 && group.length === 0) {
        this.historyPeriods.splice(listIndex, 1)
      }
    },
    onStageImportChange(values) {
      const next = values || []
      const previous = this.importedStageRefs
      for (const id of next.filter((ref) => !previous.includes(ref))) {
        this.historyPeriods.push({
          ...blankPeriodDraft(),
          ref: id
        })
      }
      for (const ref of previous.filter((id) => !next.includes(id))) {
        this.removeStageRefs(ref)
      }
    },
    groupStageRefs(group) {
      return group.map((draft) => draft?.ref).filter(Boolean)
    },
    stageOptionsForGroup(group) {
      const memberRefs = new Set(this.groupStageRefs(group))
      const elsewhere = new Set(
        this.importedStageRefs.filter((ref) => !memberRefs.has(ref))
      )
      return this.reusableStageOptions.filter((option) => !elsewhere.has(option.value))
    },
    onGroupStageImportChange(group, values) {
      const next = values || []
      const previous = this.groupStageRefs(group)
      for (const id of next.filter((ref) => !previous.includes(ref))) {
        group.push({
          ...blankPeriodDraft(),
          ref: id
        })
      }
      const removed = previous.filter((ref) => !next.includes(ref))
      if (!removed.length) return
      for (const ref of removed) {
        for (let i = group.length - 1; i >= 0; i--) {
          if (group[i]?.ref === ref) group.splice(i, 1)
        }
      }
      const listIndex = this.historyPeriods.indexOf(group)
      if (listIndex > -1) {
        if (!group.length) this.historyPeriods.splice(listIndex, 1)
        else if (group.length === 1) this.historyPeriods.splice(listIndex, 1, group[0])
      }
    },
    removeStageRefs(refId) {
      for (let i = this.historyPeriods.length - 1; i >= 0; i--) {
        const item = this.historyPeriods[i]
        if (Array.isArray(item)) {
          const indexes = item
            .map((draft, index) => (draft?.ref === refId ? index : -1))
            .filter((index) => index > -1)
          for (const index of indexes.reverse()) item.splice(index, 1)
          if (!item.length) this.historyPeriods.splice(i, 1)
          else if (item.length === 1) this.historyPeriods.splice(i, 1, item[0])
        } else if (item?.ref === refId) {
          this.historyPeriods.splice(i, 1)
        }
      }
    },
    draftToPeriodPayload(draft, currentImagePath = null) {
      if (!draft) return null
      if (draft.ref) return { ref: draft.ref }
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
      if (this.entryType === 'micronation') {
        if (draft.nameTitle?.trim()) name.title = draft.nameTitle.trim()
      } else if (draft.nameAlt?.trim()) {
        name.mainAlt = draft.nameAlt.trim()
      }
      if (Object.keys(name).length) period.name = name
      if (this.entryType === 'micronation') {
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
      const imageField = this.entryType === 'micronation' ? 'flag' : 'logo'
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
        if (this.entryType === 'micronation') {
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
        if (this.entryType === 'micronation') {
          period.memberships = csvToArray(additional.memberships)
        }
        period.contactInfo = csvToArray(additional.contactInfo)
        period.websites = csvToArray(additional.websites)

      }
      return period
    },
    buildPeriodsPayload(currentImagePath = null) {
      const payload = []
      for (const item of this.historyPeriods) {
        if (Array.isArray(item)) {
          const group = item.map((draft) => this.draftToPeriodPayload(draft, currentImagePath)).filter(Boolean)
          if (group.length > 1) payload.push(group)
          else if (group.length === 1) payload.push(group[0])
        } else {
          const period = this.draftToPeriodPayload(item, currentImagePath)
          if (period) payload.push(period)
        }
      }
      if (this.directoryEdit && this.newStageEdit && this.initialEntry) {
        const closingSeconds =
          timestampSeconds(this.foundationDate) ?? Math.floor(Date.now() / 1000)
        const snapshot = snapshotHistoricalStage(this.initialEntry, closingSeconds)
        if (snapshot) payload.push(snapshot)
      }
      return payload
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
      this.flagImageLoading = false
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

.entry-name-duplicate-alert {
  display: grid;
  gap: 3px;
  margin: 0 0 12px;
  padding: 12px 14px;
  border: 1px solid #f3b2b2;
  border-left: 4px solid #d94b4b;
  border-radius: var(--radius-md);
  color: #8f2929;
  background: #fff0f0;
  font-size: 13px;
  line-height: 1.4;
}

.entry-name-duplicate-alert strong {
  font-weight: 750;
}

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
  margin: 8px 0 15px;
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

.image-url-input-wrapper > input {
  box-sizing: border-box;
  padding-right: 38px;
  width: 100%;
}

.image-loading-indicator {
  position: absolute;
  top: 50%;
  right: 12px;
  width: 16px;
  height: 16px;
  border: 2px solid currentColor;
  border-right-color: transparent;
  border-radius: 50%;
  color: var(--color-primary, #555);
  animation: image-loading-spin 0.7s linear infinite;
  pointer-events: none;
  transform: translateY(-50%);
}

@keyframes image-loading-spin {
  to { transform: translateY(-50%) rotate(360deg); }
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
  display: inline-block;
  width: 17px;
  height: 17px;
  flex: 0 0 17px;
  border: 2px solid currentColor;
}

@media (prefers-reduced-motion: reduce) {
  .submit-spinner {
    animation-duration: 1.8s;
  }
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

.clear-image-button {
  position: absolute;
  top: 10px;
  right: 10px;
  z-index: 1;
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  padding: 0;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-full);
  background: var(--color-surface);
  color: var(--color-heading);
  font: inherit;
  font-size: 12px;
  font-weight: 650;
  line-height: 1;
  cursor: pointer;
  animation: clear-image-appear 180ms ease-out both;
  transition:
    background-color var(--transition-base) ease,
    border-color var(--transition-base) ease,
    color var(--transition-base) ease,
    transform var(--transition-base) ease;
}

.clear-image-button:hover {
  border-color: var(--color-accent);
  background: var(--navbar-tab-background-color-hover);
  color: var(--color-accent);
  transform: translateY(-1px);
}

.clear-image-button:active {
  transform: translateY(0);
}

.clear-image-button:focus-visible {
  outline: 3px solid color-mix(in srgb, var(--color-accent) 45%, transparent);
  outline-offset: 2px;
}

@keyframes clear-image-appear {
  from {
    opacity: 0;
    transform: scale(0.8) translateY(-3px);
  }
  to {
    opacity: 1;
    transform: scale(1) translateY(0);
  }
}

@media (prefers-reduced-motion: reduce) {
  .clear-image-button {
    animation: none;
    transition: none;
  }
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

  .new-entry-preview {
    position: static;
    align-items: flex-start;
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

.history-periods-desc,
.history-new-stage-hint,
.history-periods-empty {
  margin: 0;
  color: var(--color-muted);
  font-size: 13px;
  line-height: 1.5;
}

.history-periods-inner > .history-periods-desc,
.history-periods-inner > .history-new-stage-hint,
.history-periods-inner > .history-periods-empty {
  margin-bottom: 10px;
}

.history-new-stage-toggle {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 6px;
  color: var(--color-text);
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
}

.history-periods-list {
  position: relative;
  display: grid;
  gap: 10px;
  margin: 10px 0;
}

.history-stage-enter-active,
.history-stage-leave-active,
.history-stage-move {
  transition:
    opacity 0.25s ease,
    transform 0.25s ease;
}
.history-stage-enter-from,
.history-stage-leave-to {
  opacity: 0;
  transform: translateY(-8px);
}
.history-stage-leave-active {
  position: absolute;
  width: 100%;
}

.history-parallel-group {
  display: grid;
  gap: 10px;
  padding: 10px;
  border: 1px dashed var(--color-border-hover, var(--color-border));
  border-radius: var(--radius-md);
}
.history-parallel-group-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.history-parallel-group-controls {
  display: flex;
  align-items: center;
  gap: 6px;
}
.history-period-move {
  width: 26px;
  height: 26px;
  padding: 0;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-full);
  background: transparent;
  color: var(--color-muted);
  font: inherit;
  font-size: 14px;
  line-height: 1;
  cursor: pointer;
}
.history-period-move:hover {
  color: var(--color-accent);
  border-color: var(--color-accent);
}
.history-period-remove {
  padding: 2px 10px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-full);
  background: transparent;
  color: var(--color-muted);
  font: inherit;
  font-size: 12px;
  cursor: pointer;
}
.history-period-remove:hover {
  color: #b3261e;
  border-color: #b3261e;
}
.history-parallel-stages {
  position: relative;
  display: grid;
  gap: 10px;
}

.history-parallel-label {
  color: var(--color-muted);
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.history-group-add {
  justify-self: start;
  padding: 4px 12px;
  border: 1px dashed var(--color-border);
  border-radius: var(--radius-full);
  background: transparent;
  color: var(--color-muted);
  font: inherit;
  font-size: 12px;
  cursor: pointer;
}
.history-group-add:hover {
  color: var(--color-accent);
  border-color: var(--color-accent);
}

.history-group-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.history-group-import {
  flex: 1 1 200px;
  min-width: 180px;
}

.history-periods-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.history-existing-select {
  min-width: 220px;
  flex: 1 1 220px;
}
</style>
