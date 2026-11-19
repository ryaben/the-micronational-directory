<script setup>
import { computed, defineAsyncComponent, ref } from 'vue'
import languages from 'language-list'
import VueDatePicker from '@vuepic/vue-datepicker'
import '@vuepic/vue-datepicker/dist/main.css'
import SelectedElement from './SelectedElement.vue'
import MultiSelectDropdown from '../settings/MultiSelectDropdown.vue'
import UncertaintyToggle from '../settings/UncertaintyToggle.vue'
import { checkIcon } from '../../utils/EntrySourceFunctions'
import { findPeriodById, periodDisplayName } from '../../utils/historicalPeriods.js'
import { language } from '../../composables/userSettings.js'

const LocationPicker = defineAsyncComponent(() => import('../maps/LocationPicker.vue'))

const props = defineProps({
  modelValue: { type: Object, required: true },
  entryType: { type: String, default: 'micronation' },
  removable: { type: Boolean, default: true },
  stageNumber: { type: Number, default: 0 },
  canMoveUp: { type: Boolean, default: false },
  canMoveDown: { type: Boolean, default: false },
  dark: { type: Boolean, default: true },
  micronationsDirectory: { type: Array, default: () => [] },
  organizationsDirectory: { type: Array, default: () => [] },
  inheritedValues: { type: Object, default: () => ({}) }
})
const emit = defineEmits([
  'update:modelValue',
  'remove',
  'activate-tooltip',
  'move-up',
  'move-down'
])

const customLanguage = ref('')
const currentAltNameMain = ref('')
const currentAltNameTitle = ref('')
const currentContact = ref('')
const currentWebsite = ref('')
const flagImageLoading = ref(false)
const inheritedFieldKeys = computed(() =>
  props.entryType === 'micronation'
    ? ['motto', 'capital', 'currency', 'type', 'location', 'languages', 'memberships', 'contact', 'sources']
    : ['motto', 'languages', 'contact', 'sources']
)

function update(field, value) {
  emit('update:modelValue', { ...props.modelValue, [field]: value })
}

function updateFlagUrl(value) {
  flagImageLoading.value = Boolean(value.trim())
  update('flagUrl', value)
}

function clearFlagUrl() {
  flagImageLoading.value = false
  update('flagUrl', '')
}

function addAlternativeName() {
  const main = currentAltNameMain.value.trim()
  if (!main) return
  const names = Array.isArray(props.modelValue.altNames) ? props.modelValue.altNames : []
  update('altNames', [...names, { main, title: currentAltNameTitle.value.trim() }])
  currentAltNameMain.value = ''
  currentAltNameTitle.value = ''
}

function removeAlternativeName(index) {
  const names = Array.isArray(props.modelValue.altNames) ? props.modelValue.altNames : []
  update('altNames', names.filter((_, nameIndex) => nameIndex !== index))
}

function updateLocation(position) {
  if (!Array.isArray(position) || position.length < 2) return
  update('location', { longitude: Number(position[0]), latitude: Number(position[1]) })
}

const additionalFields = [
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

function isUncertain(field) {
  if (props.modelValue.inheritAdditional && additionalFields.includes(field)) {
    return (props.inheritedValues.uncertain || []).includes(field)
  }
  return Array.isArray(props.modelValue.uncertain) && props.modelValue.uncertain.includes(field)
}

function toggleUncertain(field) {
  const uncertain = Array.isArray(props.modelValue.uncertain) ? props.modelValue.uncertain : []
  update(
    'uncertain',
    uncertain.includes(field) ? uncertain.filter((item) => item !== field) : [...uncertain, field]
  )
}

function listOf(field) {
  const value = fieldValue(field)
  return Array.isArray(value) ? value : []
}

function fieldValue(field) {
  return props.modelValue.inheritAdditional
    ? props.inheritedValues[field] ?? props.modelValue[field]
    : props.modelValue[field]
}

function typeIsChecked(type) {
  return props.modelValue.inheritAdditional
    ? (props.inheritedValues.type || []).includes(type)
    : Boolean(props.modelValue[`type${type}`])
}

function toggleAdditionalInheritance(event) {
  if (event.target.checked) {
    emit('update:modelValue', {
      ...props.modelValue,
      inheritAdditional: true,
      advanced: false,
      motto: props.inheritedValues.motto || '',
      capital: props.inheritedValues.capital || '',
      currency: props.inheritedValues.currency || '',
      location: { ...(props.inheritedValues.location || { latitude: 0, longitude: 0 }) },
      typePhysical: (props.inheritedValues.type || []).includes('Physical'),
      typeDigital: (props.inheritedValues.type || []).includes('Digital'),
      typeFictional: (props.inheritedValues.type || []).includes('Fictional'),
      languages: [...(props.inheritedValues.languages || [])],
      memberships: [...(props.inheritedValues.memberships || [])],
      contactInfo: [...(props.inheritedValues.contactInfo || [])],
      websites: [...(props.inheritedValues.websites || [])]
    })
    return
  }

  const type = props.inheritedValues.type || []
  const uncertain = (props.modelValue.uncertain || []).filter(
    (field) => !additionalFields.includes(field)
  )
  uncertain.push(
    ...(props.inheritedValues.uncertain || []).filter((field) => additionalFields.includes(field))
  )
  emit('update:modelValue', {
    ...props.modelValue,
    inheritAdditional: false,
    advanced: true,
    motto: props.inheritedValues.motto || '',
    capital: props.inheritedValues.capital || '',
    currency: props.inheritedValues.currency || '',
    location: { ...(props.inheritedValues.location || { latitude: 0, longitude: 0 }) },
    typePhysical: type.includes('Physical'),
    typeDigital: type.includes('Digital'),
    typeFictional: type.includes('Fictional'),
    languages: [...(props.inheritedValues.languages || [])],
    memberships: [...(props.inheritedValues.memberships || [])],
    contactInfo: [...(props.inheritedValues.contactInfo || [])],
    websites: [...(props.inheritedValues.websites || [])],
    uncertain: [...new Set(uncertain)]
  })
}

function setList(field, values) {
  update(
    field,
    values.filter((item) => typeof item === 'string' && item.trim())
  )
}

function activateTooltip(index, title, event) {
  emit('activate-tooltip', index, title, event)
}

const listLanguages = computed(() =>
  languages()
    .getLanguageCodes()
    .sort()
    .map((code) => ({ code, name: languages().getLanguageName(code) }))
)

function addLanguage(event) {
  const lang = event.target.value
  if (lang === 'custom') {
    addCustomLanguage()
  } else if (lang && !listOf('languages').includes(lang)) {
    setList('languages', [...listOf('languages'), lang])
  }
  event.target.value = ''
}

function addCustomLanguage() {
  const language = customLanguage.value.trim()
  if (language && !listOf('languages').includes(language)) {
    setList('languages', [...listOf('languages'), language])
  }
  customLanguage.value = ''
}

function removeLanguage(value) {
  setList(
    'languages',
    listOf('languages').filter((item) => item !== value)
  )
}

function membershipValues(directory) {
  const isOrganizations = directory === props.organizationsDirectory
  const known = new Set(
    (directory || [])
      .map((entry) => (isOrganizations ? entry?.id : entry?.name?.main))
      .filter(Boolean)
  )
  return listOf('memberships').filter((value) => known.has(value))
}

function membershipOptions(directory, imageField) {
  const isOrganizations = directory === props.organizationsDirectory
  return (directory || [])
    .filter((entry) => entry?.name?.main && (!isOrganizations || entry.id))
    .map((entry, index) => ({
      key: `${entry.directoryId || entry.id || index}:${entry.name.main}`,
      value: isOrganizations ? entry.id : entry.name.main,
      label: entry.name.mainAlt ? `${entry.name.main} (${entry.name.mainAlt})` : entry.name.main,
      image: entry[imageField] || ''
    }))
    .sort((a, b) => a.label.localeCompare(b.label, undefined, { sensitivity: 'base' }))
}

function setDirectoryMemberships(directory, selected) {
  const isOrganizations = directory === props.organizationsDirectory
  const known = new Set(
    (directory || [])
      .map((entry) => (isOrganizations ? entry?.id : entry?.name?.main))
      .filter(Boolean)
  )
  const kept = listOf('memberships').filter((value) => !known.has(value))
  setList('memberships', [...kept, ...selected])
}

function membershipLabel(value) {
  const organization = (props.organizationsDirectory || []).find((entry) => entry.id === value)
  if (organization?.name?.main) {
    return organization.name.mainAlt
      ? `${organization.name.main} (${organization.name.mainAlt})`
      : organization.name.main
  }
  return value
}

function removeMembership(value) {
  setList(
    'memberships',
    listOf('memberships').filter((item) => item !== value)
  )
}

function addContact() {
  const value = currentContact.value.trim()
  if (value && !listOf('contactInfo').includes(value)) {
    setList('contactInfo', [...listOf('contactInfo'), value])
  }
  currentContact.value = ''
}

function removeContact(value) {
  setList(
    'contactInfo',
    listOf('contactInfo').filter((item) => item !== value)
  )
}

function addWebsite() {
  const value = currentWebsite.value.trim()
  if (value && !listOf('websites').includes(value)) {
    setList('websites', [...listOf('websites'), value])
  }
  currentWebsite.value = ''
}

function removeWebsite(value) {
  setList(
    'websites',
    listOf('websites').filter((item) => item !== value)
  )
}

const refLabel = computed(() => {
  if (!props.modelValue.ref) return ''
  const directories = {
    micronations: props.micronationsDirectory || [],
    organizations: props.organizationsDirectory || []
  }
  const found = findPeriodById(props.modelValue.ref, null, directories)
  return found ? periodDisplayName(found.period) : props.modelValue.ref
})
</script>

<template>
  <div class="history-period-card">
    <div class="history-period-card-head">
      <span class="history-period-card-title"
        >{{ $t('entryForm.periods.stage') }}{{ stageNumber ? ' ' + stageNumber : '' }}</span
      >
      <div class="history-period-card-actions">
        <button
          v-if="canMoveUp"
          type="button"
          class="icon-action-button color-transition"
          :title="$t('entryForm.periods.moveUp')"
          :aria-label="$t('entryForm.periods.moveUp')"
          @click="emit('move-up')"
        >
          ↑
        </button>
        <button
          v-if="canMoveDown"
          type="button"
          class="icon-action-button color-transition"
          :title="$t('entryForm.periods.moveDown')"
          :aria-label="$t('entryForm.periods.moveDown')"
          @click="emit('move-down')"
        >
          ↓
        </button>
        <button
          v-if="removable"
          type="button"
          class="icon-action-button icon-action-button--danger color-transition"
          :title="$t('entryForm.periods.remove')"
          :aria-label="$t('entryForm.periods.remove')"
          @click="emit('remove')"
        >
          ×
        </button>
      </div>
    </div>

    <p v-if="modelValue.ref" class="history-period-ref">
      {{ $t('entryForm.periods.sharedStage') }}: <strong>{{ refLabel }}</strong>
    </p>

    <div v-else class="history-period-fields">
      <div class="history-field-pair">
        <div class="history-field">
          <label for="periodNameMain" class="new-entry-form-text">
            <span class="new-entry-label-content">{{ $t('entryForm.name') }}</span>
            <img
              src="/images/info.png"
              :alt="$t('entryForm.info')"
              class="tooltip-activator"
              @click="activateTooltip(0, 'Name', $event)"
            />
          </label>
          <div class="uncertainty-field-control">
            <UncertaintyToggle :active="isUncertain('name.main')" @toggle="toggleUncertain('name.main')" />
            <input
              :id="'periodNameMain-' + modelValue._key"
              type="text"
              :value="modelValue.nameMain"
              :placeholder="
                $t(
                  entryType === 'micronation'
                    ? 'entryForm.micronationNamePlaceholder'
                    : 'entryForm.organizationNamePlaceholder'
                )
              "
              @input="update('nameMain', $event.target.value)"
            />
          </div>
        </div>
        <div v-if="entryType === 'micronation'" class="history-field">
          <label :for="'periodNameTitle-' + modelValue._key" class="new-entry-form-text">
            <span class="new-entry-label-content">{{ $t('entryForm.title') }}</span>
            <img
              src="/images/info.png"
              :alt="$t('entryForm.info')"
              class="tooltip-activator"
              @click="activateTooltip(1, 'Title', $event)"
            />
          </label>
          <div class="uncertainty-field-control">
            <UncertaintyToggle :active="isUncertain(entryType === 'micronation' ? 'name.title' : 'name.mainAlt')" @toggle="toggleUncertain(entryType === 'micronation' ? 'name.title' : 'name.mainAlt')" />
            <input
              :id="'periodNameTitle-' + modelValue._key"
              type="text"
              :value="modelValue.nameTitle"
              :placeholder="$t('entryForm.titlePlaceholder')"
              @input="update('nameTitle', $event.target.value)"
            />
          </div>
        </div>
        <div v-else class="history-field">
          <label :for="'periodNameAlt-' + modelValue._key" class="new-entry-form-text">
            <span class="new-entry-label-content">{{ $t('entryForm.acronym') }}</span>
            <img
              src="/images/info.png"
              :alt="$t('entryForm.info')"
              class="tooltip-activator"
              @click="activateTooltip(2, 'Alternative name', $event)"
            />
          </label>
          <div class="uncertainty-field-control">
            <input
              :id="'periodNameAlt-' + modelValue._key"
              type="text"
              :value="modelValue.nameAlt"
              :placeholder="$t('entryForm.acronymPlaceholder')"
              @input="update('nameAlt', $event.target.value)"
            />
          </div>
        </div>
      </div>

      <div v-if="entryType === 'micronation'" class="history-field">
        <label :for="'periodAltNameMain-' + modelValue._key" class="new-entry-form-text">
          <span class="new-entry-label-content">{{ $t('entryForm.otherNames') }}</span>
          <img
            src="/images/info.png"
            :alt="$t('entryForm.info')"
            class="tooltip-activator"
            @click="activateTooltip(2, 'Other names', $event)"
          />
        </label>
        <div class="uncertainty-field-control">
          <UncertaintyToggle :active="isUncertain('name.alt')" @toggle="toggleUncertain('name.alt')" />
          <div class="new-entry-option-container history-alternative-name-fields">
            <div class="history-alternative-name-inputs">
              <input
                :id="'periodAltNameMain-' + modelValue._key"
                type="text"
                :value="currentAltNameMain"
                :placeholder="$t('entryForm.alternativeNameInputPlaceholder')"
                @input="currentAltNameMain = $event.target.value"
              />
              <input
                type="text"
                :value="currentAltNameTitle"
                :placeholder="$t('entryForm.alternativeTitlePlaceholder')"
                @input="currentAltNameTitle = $event.target.value"
              />
              <button
                type="button"
                class="login-button squared-button color-transition new-entry-option-button"
                @click="addAlternativeName"
              >
                {{ $t('entryForm.add') }}
              </button>
            </div>
            <div class="selected-elements-container">
              <SelectedElement
                v-for="(name, index) in modelValue.altNames || []"
                :key="index"
                :element-text="name.title ? `${name.main}, ${name.title}` : name.main"
                @remove-element="removeAlternativeName(index)"
              />
            </div>
          </div>
        </div>
      </div>

      <div class="history-field-pair">
        <div class="history-field">
          <label :for="'periodFrom-' + modelValue._key" class="new-entry-form-text">
            <span class="new-entry-label-content">{{ $t('entryForm.foundation') }}</span>
            <img
              src="/images/info.png"
              :alt="$t('entryForm.info')"
              class="tooltip-activator"
              @click="activateTooltip(9, 'Foundation', $event)"
            />
          </label>
          <div class="uncertainty-field-control">
            <UncertaintyToggle :active="isUncertain('foundationDate')" @toggle="toggleUncertain('foundationDate')" />
            <VueDatePicker
              :model-value="modelValue.from"
              :locale="language === 'es' ? 'es-419' : 'en-US'"
              :cancel-text="$t('common.cancel')"
              :select-text="$t('common.select')"
              :enable-time-picker="false"
              :dark="dark"
              month-name-format="long"
              :flow="['year', 'month', 'calendar']"
              :utc="'preserve'"
              :timezone="'UTC'"
              :now-button-label="$t('common.today')"
              :max-date="new Date()"
              @update:model-value="update('from', $event)"
            />
          </div>
        </div>
        <div class="history-field">
          <label :for="'periodTo-' + modelValue._key" class="new-entry-form-text">
            <span class="new-entry-label-content">{{ $t('entryForm.dissolution') }}</span>
            <img
              src="/images/info.png"
              :alt="$t('entryForm.info')"
              class="tooltip-activator"
              @click="activateTooltip(17, 'Dissolution', $event)"
            />
          </label>
          <div class="uncertainty-field-control">
            <UncertaintyToggle :active="isUncertain('dissolutionDate')" @toggle="toggleUncertain('dissolutionDate')" />
            <VueDatePicker
              :model-value="modelValue.to"
              :locale="language === 'es' ? 'es-419' : 'en-US'"
              :cancel-text="$t('common.cancel')"
              :select-text="$t('common.select')"
              :enable-time-picker="false"
              :dark="dark"
              month-name-format="long"
              :flow="['year', 'month', 'calendar']"
              :utc="'preserve'"
              :timezone="'UTC'"
              :now-button-label="$t('common.today')"
              :max-date="new Date()"
              @update:model-value="update('to', $event)"
            />
          </div>
        </div>
      </div>

      <div class="history-field">
        <label class="new-entry-form-text">
          <span class="new-entry-label-content">{{
            $t(entryType === 'micronation' ? 'entryForm.flag' : 'entryForm.logo')
          }}</span>
          <img
            src="/images/info.png"
            :alt="$t('entryForm.info')"
            class="tooltip-activator"
            @click="activateTooltip(14, 'Flag', $event)"
          />
        </label>
        <div class="uncertainty-field-control">
          <UncertaintyToggle :active="isUncertain(entryType === 'micronation' ? 'flag' : 'logo')" @toggle="toggleUncertain(entryType === 'micronation' ? 'flag' : 'logo')" />
          <div class="new-entry-option-container">
            <div class="history-flag-modes">
              <label class="flag-radio">
                <input
                  type="radio"
                  :name="'periodFlagMode-' + modelValue._key"
                  :checked="modelValue.flagMode === 'inherit'"
                  @change="update('flagMode', 'inherit')"
                />
                <span>{{ $t('entryForm.periods.sameImage') }}</span>
              </label>
              <label class="flag-radio">
                <input
                  type="radio"
                  :name="'periodFlagMode-' + modelValue._key"
                  :checked="modelValue.flagMode === 'url'"
                  @change="update('flagMode', 'url')"
                />
                <span>{{ $t('entryForm.periods.otherImage') }}</span>
              </label>
            </div>
            <input
              v-if="modelValue.flagMode === 'url'"
              class="history-flag-url-input"
              type="text"
              inputmode="url"
              :value="modelValue.flagUrl"
              :placeholder="$t('entryForm.imageUrlPlaceholder')"
              @input="updateFlagUrl($event.target.value)"
            />
            <span v-if="flagImageLoading" class="history-image-loading-indicator" aria-label="Loading image"></span>
            <button v-if="modelValue.flagMode === 'url' && modelValue.flagUrl" type="button" class="history-clear-image-button" aria-label="Clear image" @click="clearFlagUrl">×</button>
            <img
              v-if="modelValue.flagMode === 'url' && modelValue.flagUrl"
              class="history-flag-preview"
              :src="modelValue.flagUrl"
              :alt="$t(entryType === 'micronation' ? 'entryForm.currentFlag' : 'entryForm.currentLogo')"
              @load="flagImageLoading = false"
              @error="flagImageLoading = false"
            />
          </div>
        </div>
      </div>

      <label class="history-inherit-toggle">
        <input
          type="checkbox"
          :checked="modelValue.inheritAdditional"
          @change="toggleAdditionalInheritance"
        />
        <span>
          {{ $t('entryForm.periods.inheritValues') }}:
          {{ inheritedFieldKeys.map((field) => $t(`entryForm.${field}`)).join(', ') }}
        </span>
      </label>
      <Transition name="grid-expand">
        <div v-if="!modelValue.inheritAdditional" class="grid-expand-transition">
          <div class="history-advanced-fields">
        <fieldset :disabled="modelValue.inheritAdditional">
        <div class="history-field">
          <label class="new-entry-form-text">
            <span class="new-entry-label-content">{{ $t('entryForm.motto') }}</span>
            <img
              src="/images/info.png"
              :alt="$t('entryForm.info')"
              class="tooltip-activator"
              @click="activateTooltip(4, 'Motto', $event)"
            />
          </label>
          <div class="uncertainty-field-control">
            <UncertaintyToggle :active="isUncertain('motto')" @toggle="toggleUncertain('motto')" />
            <input
              type="text"
              :value="fieldValue('motto')"
              :placeholder="$t('entryForm.mottoPlaceholder')"
              @input="update('motto', $event.target.value)"
            />
          </div>
        </div>

        <div v-if="entryType === 'micronation'" class="history-field-pair">
          <div class="history-field">
            <label class="new-entry-form-text">
              <span class="new-entry-label-content">{{ $t('entryForm.capital') }}</span>
              <img
                src="/images/info.png"
                :alt="$t('entryForm.info')"
                class="tooltip-activator"
                @click="activateTooltip(7, 'Capital', $event)"
              />
            </label>
            <div class="uncertainty-field-control">
              <UncertaintyToggle :active="isUncertain('capital')" @toggle="toggleUncertain('capital')" />
              <input
                type="text"
                :value="fieldValue('capital')"
                :placeholder="$t('entryForm.capitalPlaceholder')"
                @input="update('capital', $event.target.value)"
              />
            </div>
          </div>
          <div class="history-field">
            <label class="new-entry-form-text">
              <span class="new-entry-label-content">{{ $t('entryForm.currency') }}</span>
              <img
                src="/images/info.png"
                :alt="$t('entryForm.info')"
                class="tooltip-activator"
                @click="activateTooltip(8, 'Currency', $event)"
              />
            </label>
            <div class="uncertainty-field-control">
              <UncertaintyToggle :active="isUncertain('currency')" @toggle="toggleUncertain('currency')" />
              <input
                type="text"
                :value="fieldValue('currency')"
                @input="update('currency', $event.target.value)"
              />
            </div>
          </div>
        </div>

        <div v-if="entryType === 'micronation'" class="history-field">
          <label class="new-entry-form-text">
            <span class="new-entry-label-content">{{ $t('entryForm.type') }}</span>
            <img
              src="/images/info.png"
              :alt="$t('entryForm.info')"
              class="tooltip-activator"
              @click="activateTooltip(5, 'Type', $event)"
            />
          </label>
          <div class="uncertainty-field-control">
            <UncertaintyToggle :active="isUncertain('type')" @toggle="toggleUncertain('type')" />
            <div class="new-entry-type">
              <input
                :id="'periodTypePhysical-' + modelValue._key"
                type="checkbox"
                :checked="typeIsChecked('Physical')"
                @change="update('typePhysical', $event.target.checked)"
              />
              <label :for="'periodTypePhysical-' + modelValue._key">{{
                $t('entryForm.physical')
              }}</label>
              <input
                :id="'periodTypeDigital-' + modelValue._key"
                type="checkbox"
                :checked="typeIsChecked('Digital')"
                @change="update('typeDigital', $event.target.checked)"
              />
              <label :for="'periodTypeDigital-' + modelValue._key">{{
                $t('entryForm.digital')
              }}</label>
              <input
                :id="'periodTypeFictional-' + modelValue._key"
                type="checkbox"
                :checked="typeIsChecked('Fictional')"
                @change="update('typeFictional', $event.target.checked)"
              />
              <label :for="'periodTypeFictional-' + modelValue._key">{{
                $t('entryForm.fictional')
              }}</label>
            </div>
          </div>
        </div>

        <div v-if="entryType === 'micronation' && typeIsChecked('Physical')" class="history-field">
          <label class="new-entry-form-text">
            <span class="new-entry-label-content">{{ $t('entryForm.location') }}</span>
          </label>
          <div class="uncertainty-field-control">
            <UncertaintyToggle :active="isUncertain('location')" @toggle="toggleUncertain('location')" />
            <div class="new-entry-option-container">
              <p class="new-entry-location-note">{{ $t('entryForm.locationNote') }}</p>
              <LocationPicker
                mode="picker"
                width="100%"
                height="300px"
                :initial-position="[
                  Number(fieldValue('location')?.longitude ?? 0),
                  Number(fieldValue('location')?.latitude ?? 0)
                ]"
                @dragged-marker="updateLocation"
              />
            </div>
          </div>
        </div>

        <div class="history-field">
          <label class="new-entry-form-text">
            <span class="new-entry-label-content">{{ $t('entryForm.languages') }}</span>
            <img
              src="/images/info.png"
              :alt="$t('entryForm.info')"
              class="tooltip-activator"
              @click="activateTooltip(6, 'Official languages', $event)"
            />
          </label>
          <div class="uncertainty-field-control">
            <UncertaintyToggle :active="isUncertain('languages')" @toggle="toggleUncertain('languages')" />
            <div class="new-entry-option-container">
              <div class="new-entry-select-controls">
                <select class="new-entry-option-select" @change="addLanguage">
                  <option value="" disabled selected>{{ $t('entryForm.selectLanguage') }}</option>
                  <optgroup>
                    <option v-for="(language, i) in listLanguages" :key="i" :value="language.name">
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
                  v-for="(language, i) in listOf('languages')"
                  :key="i"
                  :element-text="language"
                  @remove-element="removeLanguage"
                />
              </div>
            </div>
          </div>
        </div>

        <div v-if="entryType === 'micronation'" class="history-field">
          <label class="new-entry-form-text">
            <span class="new-entry-label-content">{{ $t('entryForm.memberships') }}</span>
            <img
              src="/images/info.png"
              :alt="$t('entryForm.info')"
              class="tooltip-activator"
              @click="activateTooltip(11, 'Memberships', $event)"
            />
          </label>
          <div class="uncertainty-field-control">
            <UncertaintyToggle :active="isUncertain('memberships')" @toggle="toggleUncertain('memberships')" />
            <div class="new-entry-option-container">
              <div class="membership-options">
                <div class="membership-option">
                  <span class="membership-option__label">{{
                    $t('entryForm.organizationMembership')
                  }}</span>
                  <MultiSelectDropdown
                    :options="membershipOptions(organizationsDirectory, 'logo')"
                    :model-value="membershipValues(organizationsDirectory)"
                    :placeholder="$t('entryForm.selectOrganization')"
                    :searchable="true"
                    :search-placeholder="$t('entryForm.selectOrganization')"
                    :selected-count-label="$t('entryForm.selectedCount')"
                    :no-options-label="$t('entryForm.noResults')"
                    @update:model-value="setDirectoryMemberships(organizationsDirectory, $event)"
                  />
                </div>
                <div class="membership-option">
                  <span class="membership-option__label">{{
                    $t('entryForm.constituentMembership')
                  }}</span>
                  <MultiSelectDropdown
                    :options="membershipOptions(micronationsDirectory, 'flag')"
                    :model-value="membershipValues(micronationsDirectory)"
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
                  v-for="(membership, i) in listOf('memberships')"
                  :key="i"
                  :element-text="membershipLabel(membership)"
                  :value="membership"
                  @remove-element="removeMembership"
                />
              </div>
            </div>
          </div>
        </div>

        <div class="history-field">
          <label class="new-entry-form-text">
            <span class="new-entry-label-content">{{ $t('entryForm.contact') }}</span>
            <img
              src="/images/info.png"
              :alt="$t('entryForm.info')"
              class="tooltip-activator"
              @click="activateTooltip(12, 'Contact media', $event)"
            />
          </label>
          <div class="uncertainty-field-control">
            <UncertaintyToggle :active="isUncertain('contactInfo')" @toggle="toggleUncertain('contactInfo')" />
            <div class="new-entry-option-container">
              <div class="history-add-row">
                <input
                  type="text"
                  class="new-entry-option-select"
                  v-model="currentContact"
                  :placeholder="$t('entryForm.contactPlaceholder')"
                />
                <button
                  type="button"
                  class="login-button squared-button color-transition new-entry-option-button"
                  @click="addContact"
                >
                  {{ $t('entryForm.add') }}
                </button>
              </div>
              <div class="selected-elements-container">
                <SelectedElement
                  class="selection margin-top"
                  v-for="(contact, i) in listOf('contactInfo')"
                  :key="i"
                  :element-text="contact"
                  :icon="checkIcon(contact)"
                  @remove-element="removeContact"
                />
              </div>
            </div>
          </div>
        </div>

        <div class="history-field">
          <label class="new-entry-form-text">
            <span class="new-entry-label-content">{{ $t('entryForm.sources') }}</span>
            <img
              src="/images/info.png"
              :alt="$t('entryForm.info')"
              class="tooltip-activator"
              @click="activateTooltip(13, 'Info sources', $event)"
            />
          </label>
          <div class="uncertainty-field-control">
            <UncertaintyToggle :active="isUncertain('websites')" @toggle="toggleUncertain('websites')" />
            <div class="new-entry-option-container">
              <div class="history-add-row">
                <input
                  type="text"
                  class="new-entry-option-select"
                  v-model="currentWebsite"
                  :placeholder="$t('entryForm.sourcePlaceholder')"
                />
                <button
                  type="button"
                  class="login-button squared-button color-transition new-entry-option-button"
                  @click="addWebsite"
                >
                  {{ $t('entryForm.add') }}
                </button>
              </div>
              <div class="selected-elements-container">
                <SelectedElement
                  class="selection margin-top"
                  v-for="(website, i) in listOf('websites')"
                  :key="i"
                  :element-text="website"
                  :icon="checkIcon(website)"
                  @remove-element="removeWebsite"
                />
              </div>
            </div>
          </div>
        </div>
        </fieldset>
          </div>
        </div>
      </Transition>
    </div>
  </div>
</template>

<style scoped>
.history-period-card {
  display: grid;
  gap: 8px;
  padding: 12px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-surface);
}
.history-period-card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.history-period-card-actions {
  display: flex;
  align-items: center;
  gap: 6px;
}
.history-period-card-title {
  color: var(--color-accent);
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}
.history-period-ref {
  margin: 0;
  color: var(--color-muted);
  font-size: 13px;
}
.history-period-ref code {
  color: var(--color-text);
}
.history-period-fields {
  display: grid;
  row-gap: 10px;
}
.history-field {
  display: grid;
  gap: 4px;
  min-width: 0;
}
.history-field-pair {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}
.history-alternative-name-fields {
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  min-width: 0;
  padding: 8px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  background: var(--color-background-soft);
}
.history-alternative-name-inputs {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) auto;
  align-items: center;
  gap: 8px;
}
.history-alternative-name-inputs > input {
  box-sizing: border-box;
  width: 100%;
  min-width: 0;
  min-height: 44px;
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
.tooltip-activator {
  display: inline-block;
  flex: 0 0 16px;
  width: 16px;
  cursor: pointer;
  vertical-align: middle;
}
.uncertainty-field-control {
  display: flex;
  align-items: center;
  gap: 7px;
  width: 100%;
  min-width: 0;
}
.uncertainty-field-control :deep(.uncertainty-toggle) {
  margin: 0;
}
.uncertainty-field-control > input,
.uncertainty-field-control > .new-entry-option-container,
.uncertainty-field-control > .new-entry-type,
.uncertainty-field-control > .vue-datepicker,
.uncertainty-field-control > div {
  flex: 1;
  min-width: 0;
}
.uncertainty-field-control input[type='text'],
.uncertainty-field-control input[type='url'],
.uncertainty-field-control input[type='date'],
.uncertainty-field-control select,
.uncertainty-field-control .vue-datepicker {
  box-sizing: border-box;
  width: 100%;
  min-height: 44px;
}
.new-entry-option-container {
  position: relative;
  display: flex;
  flex-direction: column;
  min-width: 0;
  padding: 8px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  background: var(--color-background-soft);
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
.new-entry-option-select {
  width: 100%;
  min-width: 0;
  margin-right: 6px;
}
.new-entry-option-button {
  width: auto;
  min-width: 76px;
  min-height: 42px;
}
.history-add-row {
  display: flex;
  gap: 6px;
}
.history-add-row > input {
  flex: 1;
  min-width: 0;
}
.selected-elements-container {
  display: flex;
  flex-wrap: wrap;
}
.selected-elements-container:not(:empty) {
  gap: 6px;
  margin-top: 8px;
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
.history-flag-modes {
  display: flex;
  flex-wrap: wrap;
  gap: 14px;
}
.history-flag-url-input {
  padding-right: 74px !important;
}
.history-image-loading-indicator {
  position: absolute;
  right: 48px;
  top: 50%;
  width: 16px;
  height: 16px;
  border: 2px solid currentColor;
  border-right-color: transparent;
  border-radius: 50%;
  color: var(--color-primary, #555);
  animation: history-image-spin 0.7s linear infinite;
  transform: translateY(-50%);
}
.history-clear-image-button {
  position: absolute;
  top: 8px;
  right: 8px;
  z-index: 1;
  width: 30px;
  height: 30px;
  padding: 0;
  border: 1px solid var(--color-border);
  border-radius: 50%;
  background: var(--color-surface);
  color: var(--color-heading);
  font: inherit;
  cursor: pointer;
}
.history-flag-preview {
  display: block;
  max-width: min(100%, 240px);
  max-height: 120px;
  object-fit: contain;
  align-self: flex-start;
}
@keyframes history-image-spin { to { transform: translateY(-50%) rotate(360deg); } }
.flag-radio {
  display: flex;
  align-items: center;
  cursor: pointer;
}
.new-entry-type {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  row-gap: 8px;
  padding: 8px 0;
}
.new-entry-type label {
  margin-right: 14px;
  cursor: pointer;
}
.new-entry-type input[type='checkbox'] {
  margin-right: 5px;
}
.history-advanced-fields {
  display: grid;
  gap: 10px;
  padding-top: 10px;
  border-top: 1px dashed var(--color-border);
}
.history-advanced-fields fieldset {
  display: grid;
  gap: 10px;
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;
}
.history-inherit-toggle {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  width: fit-content;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}
@media (max-width: 600px) {
  .history-field-pair,
  .membership-options {
    grid-template-columns: minmax(0, 1fr);
  }
  .new-entry-select-controls {
    grid-template-columns: minmax(0, 1fr) auto;
  }
  .history-alternative-name-inputs {
    grid-template-columns: minmax(0, 1fr);
  }
  .new-entry-select-controls select {
    grid-column: 1 / -1;
  }
}
</style>
