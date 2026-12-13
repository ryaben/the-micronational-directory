<script setup>
import { computed, defineAsyncComponent, onBeforeUnmount, ref } from 'vue'
import languages from 'language-list'
import VueDatePicker from '@vuepic/vue-datepicker'
import '@vuepic/vue-datepicker/dist/main.css'
import SelectedElement from './SelectedElement.vue'
import MultiSelectDropdown from '../settings/MultiSelectDropdown.vue'
import UncertaintyToggle from '../settings/UncertaintyToggle.vue'
import ImageLoadingInput from './ImageLoadingInput.vue'
import ModerationImageEditor from '../moderation/ModerationImageEditor.vue'
import AiEntryAssistant from './AiEntryAssistant.vue'
import { checkIcon } from '../../utils/EntrySourceFunctions'
import { constituentOfDraftList, entryIdentityKeys } from '../../utils/constituentOf.js'
import { findPeriodById, periodDisplayName, timestampSeconds } from '../../utils/historicalPeriods.js'
import { micronationMemberOptions, parseMemberRef } from '../../utils/organizationMembers.js'
import { translate } from '../../i18n.js'
import { language } from '../../composables/userSettings.js'

const LocationPicker = defineAsyncComponent(() => import('../maps/LocationPicker.vue'))

const props = defineProps({
  modelValue: { type: Object, required: true },
  heading: { type: String, default: '' },
  isCurrentStage: { type: Boolean, default: false },
  occurrenceMode: { type: Boolean, default: false },
  entryType: { type: String, default: 'micronation' },
  removable: { type: Boolean, default: true },
  stageNumber: { type: Number, default: 0 },
  canMoveUp: { type: Boolean, default: false },
  canMoveDown: { type: Boolean, default: false },
  dark: { type: Boolean, default: true },
  micronationsDirectory: { type: Array, default: () => [] },
  organizationsDirectory: { type: Array, default: () => [] },
  inheritedValues: { type: Object, default: () => ({}) },
  showEnhancedImage: { type: Boolean, default: false },
  moderationEditor: { type: Boolean, default: false },
  isPublishedFieldChanged: { type: Function, default: null },
  enhancedImage: { type: String, default: '' }
})
const emit = defineEmits([
  'update:modelValue',
  'remove',
  'activate-tooltip',
  'move-up',
  'move-down',
  'update:enhanced-image',
  'image-change'
])

const customLanguage = ref('')
const currentAltNameMain = ref('')
const currentAltNameTitle = ref('')
const currentContact = ref('')
const currentWebsite = ref('')
const flagImageLoading = ref(false)
let flagImageLoadingTimeout = null
const aiStatus = ref('')
const inheritedFieldKeys = computed(() =>
  props.entryType === 'micronation'
    ? ['motto', 'capital', 'currency', 'type', 'location', 'languages', 'memberships', 'constituentOf', 'contact', 'sources']
    : ['motto', 'languages', 'contact', 'sources']
)

const constituentOptions = computed(() => {
  const yearRange = (fromValue, toValue) => {
    const from = timestampSeconds(fromValue)
    const to = timestampSeconds(toValue)
    if (from == null && to == null) return ''
    const fromYear = from == null ? '?' : new Date(from * 1000).getUTCFullYear()
    const toYear = to == null ? 'present' : new Date(to * 1000).getUTCFullYear()
    return ` (${fromYear}–${toYear})`
  }
  const options = []
  const seen = new Set()
  const pushOption = (option) => {
    if (!option?.value || seen.has(option.value)) return
    seen.add(option.value)
    options.push(option)
  }
  ;(props.micronationsDirectory || []).forEach((entry, index) => {
    if (!entry?.name?.main) return
    const ownId = String(props.modelValue.id || props.modelValue.ref || '')
    const entryId = String(entry.id || entry.directoryId || '')
    if (ownId && entryId && ownId === entryId) return
    const ownMain = String(props.modelValue.nameMain || props.modelValue.name?.main || '').trim().toLocaleLowerCase()
    const ownTitle = String(props.modelValue.nameTitle || props.modelValue.name?.title || '').trim().toLocaleLowerCase()
    const entryMain = String(entry.name.main).trim().toLocaleLowerCase()
    const entryTitle = String(entry.name.title || '').trim().toLocaleLowerCase()
    if (ownMain && entryMain === ownMain && entryTitle === ownTitle) return
    const entryKey = `${entry.id || entry.directoryId || index}:${entry.name.main}`
    pushOption({
      key: `entry:${entryKey}`,
      value: String(entry.id || entry.name.main),
      label: [entry.name.main, entry.name.title].filter(Boolean).join(', '),
      image: entry.flag || ''
    })
    for (const stage of entry.historicalLineage?.stages || []) {
      const stageId = String(stage.entryId || stage.id || stage.period?.id || '')
      if (!stageId) continue
      const stageName = periodDisplayName(stage.period || {})
      pushOption({
        key: `stage:${entryKey}:${stageId}`,
        value: stageId,
        label: `${entry.name.main} — ${stageName}${yearRange(stage.period?.foundationDate ?? stage.period?.from, stage.period?.dissolutionDate ?? stage.period?.defunctionDate ?? stage.period?.to)}`,
        image: entry.flag || ''
      })
    }
  })
  return options.sort((a, b) => a.label.localeCompare(b.label, undefined, { sensitivity: 'base' }))
})

const constituentRelations = computed(() => {
  const value = fieldValue('constituentOf')
  const list = Array.isArray(value) ? value : value ? [value] : []
  return list.filter((relation) => relation?.id)
})

const selectedConstituentIds = computed(() =>
  constituentRelations.value
    .map((relation) => String(relation.id))
    .filter((id) => constituentOptions.value.some((option) => option.value === id))
)

function setConstituentOf(values) {
  const allowedIds = new Set(constituentOptions.value.map((option) => option.value))
  const ids = [...new Set((Array.isArray(values) ? values : []).map(String).filter((id) => id && allowedIds.has(id)))]
  update(
    'constituentOf',
    ids.map((id) => {
      const existing = constituentRelations.value.find(
        (relation) => String(relation.id) === id
      )
      return existing ? { ...existing, phases: existing.phases || [{ from: existing.from || null, to: existing.to || null }] } : { id, from: null, to: null, phases: [{ from: null, to: null }] }
    })
  )
}

function findConstituentRelation(id) {
  return constituentRelations.value.find(
    (relation) => String(relation.id) === String(id)
  ) || null
}

function setConstituentPhaseCount(id, count) {
  const relations = constituentRelations.value.map((relation) => ({ ...relation }))
  const target = relations.find((relation) => String(relation.id) === String(id))
  if (!target) return
  const phases = target.phases || [{ from: target.from || null, to: target.to || null }]
  target.phases = Array.from({ length: Number(count) }, (_, index) => phases[index] || { from: null, to: null })
  update('constituentOf', relations)
}

function constituentPhaseCount(relation) {
  return Math.max(1, relation?.phases?.length || 1)
}

function setConstituentPhaseRange(id, phaseIndex, rangeValue) {
  const relations = constituentRelations.value.map((relation) => ({ ...relation }))
  const target = relations.find((relation) => String(relation.id) === String(id))
  if (!target) return
  const phases = [...(target.phases || [{ from: target.from || null, to: target.to || null }])]
  const [from, to] = Array.isArray(rangeValue) ? rangeValue : [rangeValue, null]
  phases[phaseIndex] = { from: from || null, to: to || null }
  target.phases = phases
  update('constituentOf', relations)
}

function copyConstituentRelations(value) {
  const list = Array.isArray(value) ? value : value ? [value] : []
  return list
    .filter((relation) => relation?.id)
    .map((relation) => ({
      ...relation,
      phases: (relation.phases || [{ from: relation.from || null, to: relation.to || null }])
        .map((phase) => ({ ...phase }))
    }))
}

function resolveAiConstituentOf(value) {
  const relations = constituentOfDraftList(value)
  if (!relations.length) return relations
  const optionValues = new Set(constituentOptions.value.map((option) => option.value))
  const keyToValue = new Map()
  for (const entry of props.micronationsDirectory || []) {
    const optionValue = String(entry?.id || entry?.name?.main || '')
    if (!optionValue) continue
    for (const key of entryIdentityKeys(entry)) {
      if (!keyToValue.has(key)) keyToValue.set(key, optionValue)
    }
  }
  const resolved = []
  const seen = new Set()
  for (const relation of relations) {
    let id = String(relation.id || '')
    if (!optionValues.has(id)) {
      const match = keyToValue.get(id)
      if (!match) continue
      id = match
    }
    if (seen.has(id)) continue
    seen.add(id)
    resolved.push({ ...relation, id })
  }
  return resolved
}

function update(field, value) {
  emit('update:modelValue', { ...props.modelValue, [field]: value })
}

function isStageFieldChanged(field) {
  return Boolean(
    props.isCurrentStage &&
      props.moderationEditor &&
      props.isPublishedFieldChanged?.(field)
  )
}

function isPublishedPeriodChanged() {
  return isStageFieldChanged('foundationDate') || isStageFieldChanged('dissolutionDate')
}

const PERIOD_RANGE_FIELDS = ['foundationDate', 'dissolutionDate']

const periodRangeValue = computed(() => {
  const from = props.modelValue.from || null
  const to = props.modelValue.to || null
  return from || to ? [from, to] : null
})

function updatePeriodRange(value) {
  const range = Array.isArray(value) ? value : [value, null]
  emit('update:modelValue', {
    ...props.modelValue,
    from: range[0] || null,
    to: range[1] || null
  })
}

const periodUncertain = computed(() =>
  PERIOD_RANGE_FIELDS.some((field) => isUncertain(field))
)

function togglePeriodUncertain() {
  const active = !periodUncertain.value
  const uncertain = Array.isArray(props.modelValue.uncertain) ? [...props.modelValue.uncertain] : []
  for (const field of PERIOD_RANGE_FIELDS) {
    const index = uncertain.indexOf(field)
    if (active && index === -1) uncertain.push(field)
    if (!active && index !== -1) uncertain.splice(index, 1)
  }
  update('uncertain', uncertain)
}

function updateFlagUrl(value) {
  startFlagImageLoading(value)
  update('flagUrl', value)
}

function startFlagImageLoading(value) {
  clearTimeout(flagImageLoadingTimeout)
  flagImageLoading.value = Boolean(value.trim())
  flagImageLoadingTimeout = flagImageLoading.value
    ? window.setTimeout(() => { flagImageLoading.value = false }, 10000)
    : null
}

function finishFlagImageLoading() {
  flagImageLoading.value = false
  clearTimeout(flagImageLoadingTimeout)
  flagImageLoadingTimeout = null
}

function clearFlagUrl() {
  finishFlagImageLoading()
  update('flagUrl', '')
}

onBeforeUnmount(finishFlagImageLoading)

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

function applyAiSuggestion(entry) {
  const name = typeof entry.name === 'string' ? { main: entry.name } : (entry.name || {})
  const next = { ...props.modelValue }
  if (name.main) next.nameMain = name.main
  if (props.entryType === 'micronation') {
    if (name.title) next.nameTitle = name.title
    if (Array.isArray(name.alt)) next.altNames = name.alt.map((item) => typeof item === 'string' ? { main: item, title: '' } : item).filter((item) => item?.main)
  } else if (name.mainAlt) next.nameAlt = name.mainAlt
  const start = entry.foundationDate
  if (start) {
    const date = start?._seconds != null ? new Date(Number(start._seconds) * 1000) : start?.seconds != null ? new Date(Number(start.seconds) * 1000) : new Date(start)
    if (!Number.isNaN(date.getTime())) next.from = date
  }
  const end = entry.dissolutionDate
  if (end) {
    const date = end?._seconds != null ? new Date(Number(end._seconds) * 1000) : end?.seconds != null ? new Date(Number(end.seconds) * 1000) : new Date(end)
    if (!Number.isNaN(date.getTime())) next.to = date
  }
  const image = entry[props.entryType === 'micronation' ? 'flag' : 'logo']
  if (typeof image === 'string' && image.trim()) {
    next.flagMode = 'url'
    next.flagUrl = image.trim()
  }
  let hasAdditional = false
  for (const field of ['motto', 'capital', 'currency', 'location', 'languages', 'memberships', 'constituentOf', 'contactInfo', 'websites']) {
    if (entry[field] !== undefined) {
      next[field] = field === 'constituentOf'
        ? resolveAiConstituentOf(entry[field])
        : entry[field]
      hasAdditional = true
    }
  }
  if (Array.isArray(entry.type)) {
    next.typePhysical = entry.type.includes('Physical')
    next.typeDigital = entry.type.includes('Digital')
    next.typeFictional = entry.type.includes('Fictional')
    hasAdditional = true
  }
  if (hasAdditional) {
    next.inheritAdditional = false
    next.advanced = true
  }
  if (Array.isArray(entry.uncertain)) next.uncertain = [...new Set([...(next.uncertain || []), ...entry.uncertain])]
  emit('update:modelValue', next)
  aiStatus.value = 'entryForm.messages.suggestionsReady'
  window.setTimeout(() => { aiStatus.value = '' }, 4500)
}

const additionalFields = [
  'motto',
  'capital',
  'currency',
  'type',
  'location',
  'languages',
  'memberships',
  'constituentOf',
  'contactInfo',
  'websites'
]

function isUncertain(field) {
  if (!props.isCurrentStage && props.modelValue.inheritAdditional && additionalFields.includes(field)) {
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
  return !props.isCurrentStage && props.modelValue.inheritAdditional
    ? props.inheritedValues[field] ?? props.modelValue[field]
    : props.modelValue[field]
}

function typeIsChecked(type) {
  return !props.isCurrentStage && props.modelValue.inheritAdditional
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
      constituentOf: copyConstituentRelations(props.inheritedValues.constituentOf),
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
    constituentOf: copyConstituentRelations(props.inheritedValues.constituentOf),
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

function memberDateRange(option) {
  const start = option.from != null ? String(new Date(option.from * 1000).getUTCFullYear()) : ''
  const end = option.to != null
    ? String(new Date(option.to * 1000).getUTCFullYear())
    : start
      ? translate('directory.present')
      : ''
  return [start, end].filter(Boolean).join(' - ')
}

function memberOptionLabel(option) {
  const name = option.stageName && option.stageName !== '—'
    ? option.stageName
    : option.micronationName
  const dateRange = memberDateRange(option)
  return dateRange ? `${name} (${dateRange})` : name
}

const memberOptions = computed(() =>
  micronationMemberOptions(props.micronationsDirectory).map((option) => ({
    key: option.value,
    value: option.value,
    label: memberOptionLabel(option),
    image: option.image
  }))
)

const selectedMemberIds = computed(() => {
  const allowed = new Set(memberOptions.value.map((option) => option.value))
  return [...new Set(listOf('members').map(String).filter((id) => allowed.has(id)))]
})

function setMembers(values) {
  const allowed = new Set(memberOptions.value.map((option) => option.value))
  const ids = [...new Set((Array.isArray(values) ? values : []).map(String).filter((id) => id && allowed.has(id)))]
  update('members', ids)
}

function memberLabel(value) {
  const option = memberOptions.value.find((item) => item.value === String(value))
  if (option) return option.label
  const { micronationId } = parseMemberRef(value)
  const micronation = (props.micronationsDirectory || []).find(
    (entry) => String(entry.id || entry.directoryId || '') === micronationId
  )
  if (micronation?.name?.main) {
    return micronation.name.title ? `${micronation.name.main}, ${micronation.name.title}` : micronation.name.main
  }
  return value
}

function removeMember(value) {
  update(
    'members',
    listOf('members').filter((item) => String(item) !== String(value))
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
  <div class="history-period-editor-fields">
    <h3 v-if="heading" class="history-period-editor-title">{{ heading }}</h3>
    <slot name="actions" />
    <AiEntryAssistant
      v-if="!modelValue.ref && !occurrenceMode"
      bordered
      title="entryForm.periods.aiStageTitle"
      :entry-type="entryType"
      @suggestion="applyAiSuggestion"
    />
    <p v-if="aiStatus" class="history-ai-status" role="status">{{ $t(aiStatus) }}</p>
    <div v-if="canMoveUp || canMoveDown || removable" class="history-period-card-head">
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

    <div v-if="occurrenceMode" class="history-period-fields">
      <p class="history-period-ref">{{ $t('entryForm.periods.occurrenceHelp') }}</p>
      <div class="history-field">
        <label class="new-entry-form-text">
          <span class="new-entry-label-content">{{ $t('entryForm.period') }}</span>
        </label>
        <VueDatePicker
          :model-value="periodRangeValue"
          :locale="language === 'es' ? 'es-419' : 'en-US'"
          :cancel-text="$t('common.cancel')"
          :select-text="$t('common.select')"
          :enable-time-picker="false"
          :range="true"
          :dark="dark"
          month-name-format="long"
          :flow="['year', 'month', 'calendar']"
          :utc="'preserve'"
          :timezone="'UTC'"
          :now-button-label="$t('common.today')"
          :max-date="new Date()"
          @update:model-value="updatePeriodRange"
        />
      </div>
      <div v-if="entryType === 'micronation'" class="history-period-occurrence-relations">
        <div class="history-field">
          <label class="new-entry-form-text">
            <span class="new-entry-label-content">{{ $t('entryForm.memberships') }}</span>
            <img
              src="/images/info.png"
              :alt="$t('entryForm.info')"
              class="tooltip-activator"
              @click="activateTooltip(11, 'Memberships', $event)"
            />
          </label>
          <div
            class="uncertainty-field-control"
            :class="{ 'moderation-field-changed': isStageFieldChanged('memberships') }"
          >
            <UncertaintyToggle :active="isUncertain('memberships')" @toggle="toggleUncertain('memberships')" />
            <div class="new-entry-option-container">
              <MultiSelectDropdown
                teleport
                :options="membershipOptions(organizationsDirectory, 'logo')"
                :model-value="membershipValues(organizationsDirectory)"
                :placeholder="$t('entryForm.selectOrganization')"
                :searchable="true"
                :search-placeholder="$t('entryForm.selectOrganization')"
                :selected-count-label="$t('entryForm.selectedCount')"
                :no-options-label="$t('entryForm.noResults')"
                @update:model-value="setDirectoryMemberships(organizationsDirectory, $event)"
              />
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
            <span class="new-entry-label-content">{{ $t('entryForm.constituentOf') }}</span>
            <img
              src="/images/info.png"
              :alt="$t('entryForm.info')"
              class="tooltip-activator"
              @click="activateTooltip(19, 'Constituent state', $event)"
            />
          </label>
          <div
            class="uncertainty-field-control"
            :class="{ 'moderation-field-changed': isStageFieldChanged('constituentOf') }"
          >
            <UncertaintyToggle :active="isUncertain('constituentOf')" @toggle="toggleUncertain('constituentOf')" />
            <MultiSelectDropdown
              teleport
              :options="constituentOptions"
              :model-value="selectedConstituentIds"
              :inline-selection="true"
              :placeholder="$t('entryForm.selectConstituentState')"
              :searchable="true"
              :search-placeholder="$t('entryForm.selectConstituentState')"
              :selected-count-label="$t('entryForm.selectedCount')"
              :no-options-label="$t('entryForm.noResults')"
              @update:model-value="setConstituentOf"
            >
              <template #selection-inline="{ value }">
                <div class="constituent-phase-count-control">
                  <label class="constituent-phase-count-label">{{ $t('entryForm.constituentPhases') }}</label>
                  <select
                    class="constituent-phase-count"
                    :aria-label="$t('entryForm.constituentPhases')"
                    :value="constituentPhaseCount(findConstituentRelation(value))"
                    @change="setConstituentPhaseCount(value, $event.target.value)"
                  >
                    <option v-for="count in 10" :key="count" :value="count">{{ count }}</option>
                  </select>
                </div>
              </template>
              <template #selection="{ value }">
                <div class="constituent-phases-control">
                  <VueDatePicker
                    v-for="(phase, phaseIndex) in (findConstituentRelation(value)?.phases || [])"
                    :key="`${value}-occurrence-phase-${phaseIndex}`"
                    :model-value="phase.from || phase.to ? [phase.from || null, phase.to || null] : null"
                    :placeholder="$t('entryForm.constituentPhaseRange', { phase: phaseIndex + 1 })"
                    :teleport="true"
                    :locale="language === 'es' ? 'es-419' : 'en-US'"
                    :cancel-text="$t('common.cancel')"
                    :select-text="$t('common.select')"
                    :enable-time-picker="false"
                    :range="true"
                    :dark="dark"
                    month-name-format="long"
                    :flow="['year', 'month', 'calendar']"
                    :utc="'preserve'"
                    :timezone="'UTC'"
                    :now-button-label="$t('common.today')"
                    :max-date="new Date()"
                    @update:model-value="setConstituentPhaseRange(value, phaseIndex, $event)"
                  />
                </div>
              </template>
            </MultiSelectDropdown>
          </div>
        </div>
      </div>
    </div>
    <div v-else-if="modelValue.ref" class="history-period-ref">
      <p>{{ $t('entryForm.periods.sharedStage') }}: <strong>{{ refLabel }}</strong></p>
      <div class="history-field history-period-ref-end">
        <label :for="'periodTo-' + modelValue._key" class="new-entry-form-text">
          <span class="new-entry-label-content">{{ $t('entryForm.dissolution') }}*</span>
        </label>
        <div class="uncertainty-field-control">
          <UncertaintyToggle :active="isUncertain('dissolutionDate')" @toggle="toggleUncertain('dissolutionDate')" />
          <VueDatePicker
            :model-value="modelValue.to"
            :locale="language === 'es' ? 'es-419' : 'en-US'"
            :cancel-text="$t('common.cancel')"
            :select-text="$t('common.select')"
            :enable-time-picker="false"
            required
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
          <div
            class="uncertainty-field-control"
            :class="{ 'moderation-field-changed': isStageFieldChanged('name.main') }"
          >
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
          <div
            class="uncertainty-field-control"
            :class="{
              'moderation-field-changed': isStageFieldChanged(
                entryType === 'micronation' ? 'name.title' : 'name.mainAlt'
              )
            }"
          >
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
          <div
            class="uncertainty-field-control"
            :class="{ 'moderation-field-changed': isStageFieldChanged('name.mainAlt') }"
          >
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
        <div
          class="uncertainty-field-control"
          :class="{ 'moderation-field-changed': isStageFieldChanged('name.alt') }"
        >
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

      <div class="history-field">
        <label class="new-entry-form-text">
          <span class="new-entry-label-content">{{ $t('entryForm.period') }}<template v-if="!isCurrentStage">*</template></span>
          <img
            src="/images/info.png"
            :alt="$t('entryForm.info')"
            class="tooltip-activator"
            @click="activateTooltip(9, 'Historical period', $event)"
          />
        </label>
        <div
          class="uncertainty-field-control"
          :class="{ 'moderation-field-changed': isPublishedPeriodChanged() }"
        >
          <UncertaintyToggle :active="periodUncertain" @toggle="togglePeriodUncertain" />
          <VueDatePicker
            :model-value="periodRangeValue"
            :locale="language === 'es' ? 'es-419' : 'en-US'"
            :cancel-text="$t('common.cancel')"
            :select-text="$t('common.select')"
            :enable-time-picker="false"
            :range="true"
            :required="!isCurrentStage"
            :dark="dark"
            month-name-format="long"
            :flow="['year', 'month', 'calendar']"
            :utc="'preserve'"
            :timezone="'UTC'"
            :now-button-label="$t('common.today')"
            :max-date="new Date()"
            @update:model-value="updatePeriodRange"
          />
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
        <div
          class="uncertainty-field-control"
          :class="{
            'moderation-field-changed': isStageFieldChanged(
              entryType === 'micronation' ? 'flag' : 'logo'
            )
          }"
        >
          <UncertaintyToggle :active="isUncertain(entryType === 'micronation' ? 'flag' : 'logo')" @toggle="toggleUncertain(entryType === 'micronation' ? 'flag' : 'logo')" />
          <div class="new-entry-option-container">
              <div v-if="!isCurrentStage" class="history-flag-modes">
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
            <ModerationImageEditor
              v-if="moderationEditor && isCurrentStage"
              :model-value="modelValue.flagUrl"
              :asset-type="entryType === 'micronation' ? 'flag' : 'logo'"
              @update:model-value="updateFlagUrl"
              @image-change="emit('image-change', $event)"
            />
            <ImageLoadingInput
              v-else-if="isCurrentStage || modelValue.flagMode === 'url'"
              :model-value="modelValue.flagUrl"
              type="text"
              inputmode="url"
              :placeholder="$t('entryForm.imageUrlPlaceholder')"
              :loading="flagImageLoading"
              :clear-label="$t('entryForm.clearImageUrl')"
              :loading-label="$t('entryForm.processingImage')"
              @input="updateFlagUrl"
              @clear="clearFlagUrl"
            />
            <img
              v-if="modelValue.flagMode === 'url' && modelValue.flagUrl"
              class="history-flag-preview"
              :src="modelValue.flagUrl"
              :alt="$t(entryType === 'micronation' ? 'entryForm.currentFlag' : 'entryForm.currentLogo')"
              @load="finishFlagImageLoading"
              @error="finishFlagImageLoading"
            />
            <small
              v-if="isCurrentStage || modelValue.flagMode === 'url'"
              class="history-field-hint"
            >
              <span>({{ $t('entryForm.imageUnavailable') }}:</span>
              <a href="/images/missing-flag.png" target="_blank" rel="noopener noreferrer">
                {{ $t('entryForm.templateLink') }}
              </a>
              <span>)</span>
            </small>
          </div>
        </div>
      </div>

      <div v-if="isCurrentStage && showEnhancedImage" class="history-field">
        <label class="new-entry-form-text">
          <span class="new-entry-label-content">{{ $t(entryType === 'micronation' ? 'entryForm.flagEnhanced' : 'entryForm.logoEnhanced') }}</span>
        </label>
        <div
          class="uncertainty-field-control"
          :class="{
            'moderation-field-changed': isStageFieldChanged(
              entryType === 'micronation' ? 'flagEnhanced' : 'logoEnhanced'
            )
          }"
        >
          <UncertaintyToggle :active="false" disabled />
          <div class="new-entry-option-container">
            <ImageLoadingInput :model-value="enhancedImage" type="text" inputmode="url" :placeholder="$t('entryForm.imageUrlPlaceholder')" :clear-label="$t('entryForm.clearImageUrl')" :loading-label="$t('entryForm.processingImage')" @input="emit('update:enhanced-image', $event)" @clear="emit('update:enhanced-image', '')" />
            <img
              v-if="enhancedImage"
              class="history-flag-preview"
              :src="enhancedImage"
              :alt="$t(entryType === 'micronation' ? 'entryForm.flagEnhanced' : 'entryForm.logoEnhanced')"
            />
          </div>
        </div>
      </div>

      <label v-if="!isCurrentStage" class="history-inherit-toggle">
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
        <div v-if="isCurrentStage || !modelValue.inheritAdditional" class="grid-expand-transition">
          <div class="history-advanced-fields">
        <fieldset :disabled="!isCurrentStage && modelValue.inheritAdditional">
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
          <div
            class="uncertainty-field-control"
            :class="{ 'moderation-field-changed': isStageFieldChanged('motto') }"
          >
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
            <div
              class="uncertainty-field-control"
              :class="{ 'moderation-field-changed': isStageFieldChanged('capital') }"
            >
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
            <div
              class="uncertainty-field-control"
              :class="{ 'moderation-field-changed': isStageFieldChanged('currency') }"
            >
              <UncertaintyToggle :active="isUncertain('currency')" @toggle="toggleUncertain('currency')" />
              <input
                type="text"
                :value="fieldValue('currency')"
                :placeholder="$t('entryForm.currencyPlaceholder')"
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
          <div
            class="uncertainty-field-control"
            :class="{ 'moderation-field-changed': isStageFieldChanged('type') }"
          >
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
          <div
            class="uncertainty-field-control"
            :class="{ 'moderation-field-changed': isStageFieldChanged('location') }"
          >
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
          <div
            class="uncertainty-field-control"
            :class="{ 'moderation-field-changed': isStageFieldChanged('languages') }"
          >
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

        <div v-if="isCurrentStage && entryType === 'organization'" class="history-field">
          <label class="new-entry-form-text">
            <span class="new-entry-label-content">{{ $t('entryForm.members') }}</span>
            <img
              src="/images/info.png"
              :alt="$t('entryForm.info')"
              class="tooltip-activator"
              @click="activateTooltip(20, 'Members', $event)"
            />
          </label>
          <div class="uncertainty-field-control">
            <UncertaintyToggle :active="false" disabled />
            <div class="new-entry-option-container">
              <MultiSelectDropdown
                teleport
                :options="memberOptions"
                :model-value="selectedMemberIds"
                :placeholder="$t('entryForm.selectMicronation')"
                :searchable="true"
                :search-placeholder="$t('entryForm.selectMicronation')"
                :selected-count-label="$t('entryForm.selectedCount')"
                :no-options-label="$t('entryForm.noResults')"
                @update:model-value="setMembers"
              />
              <div class="selected-elements-container">
                <SelectedElement
                  class="selection margin-top"
                  v-for="(member, i) in listOf('members')"
                  :key="i"
                  :element-text="memberLabel(member)"
                  :value="member"
                  @remove-element="removeMember"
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
          <div
            class="uncertainty-field-control"
            :class="{ 'moderation-field-changed': isStageFieldChanged('memberships') }"
          >
            <UncertaintyToggle :active="isUncertain('memberships')" @toggle="toggleUncertain('memberships')" />
            <div class="new-entry-option-container">
              <MultiSelectDropdown
                teleport
                :options="membershipOptions(organizationsDirectory, 'logo')"
                :model-value="membershipValues(organizationsDirectory)"
                :placeholder="$t('entryForm.selectOrganization')"
                :searchable="true"
                :search-placeholder="$t('entryForm.selectOrganization')"
                :selected-count-label="$t('entryForm.selectedCount')"
                :no-options-label="$t('entryForm.noResults')"
                @update:model-value="setDirectoryMemberships(organizationsDirectory, $event)"
              />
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

        <div v-if="entryType === 'micronation'" class="history-field">
          <label class="new-entry-form-text">
            <span class="new-entry-label-content">{{ $t('entryForm.constituentOf') }}</span>
            <img
              src="/images/info.png"
              :alt="$t('entryForm.info')"
              class="tooltip-activator"
              @click="activateTooltip(19, 'Constituent state', $event)"
            />
          </label>
          <div
            class="uncertainty-field-control"
            :class="{ 'moderation-field-changed': isStageFieldChanged('constituentOf') }"
          >
            <UncertaintyToggle :active="isUncertain('constituentOf')" @toggle="toggleUncertain('constituentOf')" />
            <MultiSelectDropdown
              teleport
              :options="constituentOptions"
              :model-value="selectedConstituentIds"
              :inline-selection="true"
              :placeholder="$t('entryForm.selectConstituentState')"
              :searchable="true"
              :search-placeholder="$t('entryForm.selectConstituentState')"
              :selected-count-label="$t('entryForm.selectedCount')"
              :no-options-label="$t('entryForm.noResults')"
              @update:model-value="setConstituentOf"
            >
              <template #selection-inline="{ value }">
                <div class="constituent-phase-count-control">
                  <label class="constituent-phase-count-label">{{ $t('entryForm.constituentPhases') }}</label>
                  <select
                    class="constituent-phase-count"
                    :aria-label="$t('entryForm.constituentPhases')"
                    :value="constituentPhaseCount(findConstituentRelation(value))"
                    @change="setConstituentPhaseCount(value, $event.target.value)"
                  >
                    <option v-for="count in 10" :key="count" :value="count">{{ count }}</option>
                  </select>
                </div>
              </template>
              <template #selection="{ value }">
                <div class="constituent-phases-control">
                  <VueDatePicker
                    v-for="(phase, phaseIndex) in (findConstituentRelation(value)?.phases || [])"
                    :key="`${value}-phase-${phaseIndex}`"
                    :model-value="phase.from || phase.to ? [phase.from || null, phase.to || null] : null"
                    :placeholder="$t('entryForm.constituentPhaseRange', { phase: phaseIndex + 1 })"
                    :teleport="true"
                    :locale="language === 'es' ? 'es-419' : 'en-US'"
                    :cancel-text="$t('common.cancel')"
                    :select-text="$t('common.select')"
                    :enable-time-picker="false"
                    :range="true"
                    :dark="dark"
                    month-name-format="long"
                    :flow="['year', 'month', 'calendar']"
                    :utc="'preserve'"
                    :timezone="'UTC'"
                    :now-button-label="$t('common.today')"
                    :max-date="new Date()"
                    @update:model-value="setConstituentPhaseRange(value, phaseIndex, $event)"
                  />
                </div>
              </template>
            </MultiSelectDropdown>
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
          <div
            class="uncertainty-field-control"
            :class="{ 'moderation-field-changed': isStageFieldChanged('contactInfo') }"
          >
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
          <div
            class="uncertainty-field-control"
            :class="{ 'moderation-field-changed': isStageFieldChanged('websites') }"
          >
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

<style scoped src="../../styles/components/HistoricalPeriodEditor.css"></style>
