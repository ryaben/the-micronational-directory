<script setup>
import { checkIcon } from '../../utils/EntrySourceFunctions'
import EntrySource from './EntrySource.vue'
import MemberSource from './MemberSource.vue'
import ProfileArticleActions from '../profile/ProfileArticleActions.vue'
import ProfileArticleNavigation from '../profile/ProfileArticleNavigation.vue'
import ProfileDataCell from '../profile/ProfileDataCell.vue'
import HistoricalTimeline from '../profile/HistoricalTimeline.vue'
import UncertaintyToggle from '../settings/UncertaintyToggle.vue'
import store from '../../store'
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { buildStages, periodsOf } from '../../utils/historicalPeriods.js'

const normalizeBanknoteCatalogName = (name) =>
  (name || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')

const alternativeNames = (name) =>
  name?.alt?.length
    ? name.alt
    : name?.mainAlt || name?.titleAlt
      ? [{ main: name.mainAlt || '', title: name.titleAlt || '' }]
      : []

const hasGoogleMapsLocation = (entry) => {
  const latitude = entry.location?.latitude
  const longitude = entry.location?.longitude
  return (
    entry.type?.includes('Physical') &&
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    (latitude !== 0 || longitude !== 0)
  )
}

const props = defineProps({
  info: {
    type: Object,
    required: true,
    default: () => ({})
  },
  visibleOrganizations: {
    type: Array,
    required: false,
    default: store.getters.organizations.filter(
      (element) => element.searchDisplay && element.filterDisplay
    )
  },
  micronationsDirectory: {
    type: Array,
    required: false,
    default: store.getters.micronations
  },
  supranationalMicronations: {
    type: Array,
    required: false,
    default: store.getters.micronations.filter((element) => element.supranational)
  },
  preview: {
    type: Boolean,
    default: false
  }
})

const enhancedFlagSelected = ref(false)
const viewingPeriod = ref(null)
const selectedPeriodKey = ref('current')
const route = useRoute()
const router = useRouter()
const articleInfo = computed(() => viewingPeriod.value || props.info)
const hasLineage = computed(() => periodsOf(props.info).length > 0)

function applyStageFromRoute() {
  if (props.preview) return
  const queryValue = Array.isArray(route.query.stage) ? route.query.stage[0] : route.query.stage
  if (queryValue == null || queryValue === '') {
    viewingPeriod.value = null
    selectedPeriodKey.value = 'current'
    return
  }

  const value = String(queryValue)
  const id = value.startsWith('id:') ? value.slice(3) : null
  const indexValue = value.startsWith('index:')
    ? value.slice(6)
    : id === null && /^\d+$/.test(value)
      ? value
      : null
  const stages = buildStages(props.info)
  const card = id !== null
    ? stages.flatMap((stage) => stage.cards).find((item) => String(item.period?.id || item.period?.ref || '') === id)
    : indexValue !== null
      ? stages.find((stage) => stage.stageIndex === Number(indexValue))?.cards?.[0]
      : stages.flatMap((stage) => stage.cards).find((item) => String(item.period?.id || item.period?.ref || '') === value)

  viewingPeriod.value = card?.resolved || null
  selectedPeriodKey.value = card?.key || 'current'
}

function onPeriodSelect(payload) {
  viewingPeriod.value = payload?.isCurrent ? null : payload?.resolved || null
  selectedPeriodKey.value = payload?.key || ''
  if (!props.preview) {
    const stage = payload?.isCurrent
      ? undefined
      : payload?.stageIndex != null
        ? `index:${payload.stageIndex}`
        : undefined
    router.replace({ query: { ...route.query, stage } })
  }
}

function resetToCurrent() {
  onPeriodSelect({ isCurrent: true, key: 'current' })
}

watch(
  () => [props.info?.id, props.info?.periods, route.query.stage],
  applyStageFromRoute,
  { immediate: true, deep: true }
)
</script>

<template>
  <Transition mode="out-in">
    <div class="directory-article-container" :key="selectedPeriodKey">
      <div class="article-title">
        <div class="article-full-name">
          <EntrySource
            v-if="hasGoogleMapsLocation(articleInfo)"
            class="entry-source gmaps"
            :flag-source="articleInfo.flag"
            :size="36"
            :micronation-name="articleInfo.name.main"
            :icon="'Google Maps'"
            :href="googleMapsUrl(articleInfo)"
          />
          <div class="article-name-group">
            <p class="article-text article-name">
              <b>{{ articleInfo.name.main }}</b
              ><UncertaintyToggle
                v-if="articleInfo.uncertain?.includes('name.main')"
                :active="true"
                disabled
              />
              <span v-if="articleInfo.name.title !== ''">,</span>
              {{ articleInfo.name.title
              }}<UncertaintyToggle
                v-if="articleInfo.uncertain?.includes('name.title')"
                :active="true"
                disabled
              />
            </p>
            <div v-if="alternativeNames(articleInfo.name).length" class="article-text article-alt-name">
            <span class="article-alt-label">{{ $t('directory.also') }}</span>
              <UncertaintyToggle
                v-if="articleInfo.uncertain?.includes('name.alt')"
                :active="true"
                disabled
              />
              <span
                v-for="(alt, i) in alternativeNames(articleInfo.name)"
                :key="i"
                class="article-alt-name-item"
              >
                <b>{{ alt.main }}</b
                ><span v-if="alt.title">,&nbsp;{{ alt.title }}</span>
              </span>
            </div>
          </div>
        </div>
        <ProfileArticleActions
          v-if="!preview"
          :title="articleInfo.name.main"
          :entry-id="articleInfo.id"
          entry-type="micronations"
        />
      </div>

      <div class="directory-article-content">
        <div class="article-column flag">
          <UncertaintyToggle v-if="articleInfo.uncertain?.includes('flag')" :active="true" disabled />
          <img :src="enhancedFlagSelected && articleInfo.flagEnhanced ? articleInfo.flagEnhanced : articleInfo.flag" class="article-flag" alt="Flag" />
          <template v-if="articleInfo.flagEnhanced">
            <div class="flag-version-switch" role="group" aria-label="Flag version">
              <button type="button" :class="{ active: !enhancedFlagSelected }" @click="enhancedFlagSelected = false">{{
                $t('flagRevival.original') }}</button>
              <button type="button" :class="{ active: enhancedFlagSelected }" @click="enhancedFlagSelected = true">{{
                $t('flagRevival.enhanced') }}</button>
            </div>
            <p class="enhanced-flag-note">{{ $t('flagRevival.profileNoteBefore') }} <router-link
                :to="{ name: 'FlagRevival' }">{{ $t('flagRevival.title') }}</router-link>{{
                  $t('flagRevival.profileNoteAfter') }}</p>
          </template>
        </div>

        <div class="article-data-grid">
          <div v-if="hasLineage" class="lineage-row">
            <div class="lineage-label-cell">
              <span class="data-label lineage-label">{{ $t('directory.lineage') }}</span>
              <button
                v-if="viewingPeriod"
                type="button"
                class="lineage-reset"
                @click="resetToCurrent"
              >
                {{ $t('directory.backToPresent') }}
              </button>
            </div>
            <div class="lineage-content">
              <HistoricalTimeline
                :entry="info"
                entry-type="micronation"
                :selected-key="selectedPeriodKey"
                @select="onPeriodSelect"
              />
            </div>
          </div>
          <ProfileDataCell variant="directory">
            <span class="data-label">{{ $t('directory.nationalMotto') }}</span>
            <span class="data-value" v-if="articleInfo.motto !== ''"
              ><span class="italicized">"{{ articleInfo.motto }}"</span
              ><UncertaintyToggle v-if="articleInfo.uncertain?.includes('motto')" :active="true" disabled
            /></span>
            <span class="data-value" v-else
              >{{ $t('directory.noMotto') }}<UncertaintyToggle
                v-if="articleInfo.uncertain?.includes('motto')"
                :active="true"
                disabled
            /></span>
          </ProfileDataCell>
          <ProfileDataCell variant="directory">
            <div class="data-labels">
              <span class="data-label">{{ $t('directory.foundation') }}</span>
              <span v-if="articleInfo.dissolutionDate" class="data-label">{{ $t('directory.dissolution') }}</span>
            </div>
            <div class="data-values">
              <span class="data-value"
                >{{ cleanTimestamp(articleInfo.foundationDate)
                }}<UncertaintyToggle
                  v-if="articleInfo.uncertain?.includes('foundationDate')"
                  :active="true"
                  disabled
              /></span>
              <span v-if="articleInfo.dissolutionDate" class="data-value"
                >{{ cleanTimestamp(articleInfo.dissolutionDate)
                }}<UncertaintyToggle
                  v-if="articleInfo.uncertain?.includes('dissolutionDate')"
                  :active="true"
                  disabled
              /></span>
            </div>
          </ProfileDataCell>
          <ProfileDataCell variant="directory">
            <span class="data-label">{{ $t('directory.type') }}</span>
            <span class="data-value">
              <span v-for="(type, i) in articleInfo.type" :key="i"
                >{{ type }}<span v-if="i !== articleInfo.type.length - 1">, </span
                ><span v-else>.</span></span
              >
              <UncertaintyToggle v-if="articleInfo.uncertain?.includes('type')" :active="true" disabled />
            </span>
          </ProfileDataCell>
          <ProfileDataCell variant="directory">
            <span class="data-label">{{ $t('directory.capital') }}</span>
            <span class="data-value"
              >{{ articleInfo.capital ? articleInfo.capital + '.' : 'None.'
              }}<UncertaintyToggle
                v-if="articleInfo.uncertain?.includes('capital')"
                :active="true"
                disabled
            /></span>
          </ProfileDataCell>
          <ProfileDataCell variant="directory">
            <span class="data-label">{{ $t('directory.languages') }}</span>
            <span class="data-value">
              <span v-for="(language, i) in articleInfo.languages" :key="i"
                >{{ language }}<span v-if="i !== articleInfo.languages.length - 1">, </span
                ><span v-else>.</span></span
              >
              <UncertaintyToggle
                v-if="articleInfo.uncertain?.includes('languages')"
                :active="true"
                disabled
              />
            </span>
          </ProfileDataCell>
          <ProfileDataCell variant="directory">
            <span class="data-label">{{ $t('directory.currency') }}</span>
            <span class="data-value"
              >{{ articleInfo.currency ? articleInfo.currency + '.' : 'None.'
              }}<UncertaintyToggle
                v-if="articleInfo.uncertain?.includes('currency')"
                :active="true"
                disabled
            /></span>
          </ProfileDataCell>
          <ProfileDataCell variant="directory">
            <span class="data-label">{{ $t('directory.memberships') }}</span>
            <div class="data-value">
              <span v-if="!articleInfo.memberships.length">{{ $t('directory.none') }}</span>
              <div v-else class="sources-container">
                <MemberSource
                  class="member-source"
                  v-for="(member, i) in articleInfo.memberships"
                  :key="i"
                  :href="findOrg(member).href"
                  :flag-source="findOrg(member).logo"
                  :width="60"
                  :height="40"
                  :micronation-name="findOrg(member).name.main"
                  :icon="'flag'"
                />
              </div>
              <UncertaintyToggle
                v-if="articleInfo.uncertain?.includes('memberships')"
                :active="true"
                disabled
              />
            </div>
          </ProfileDataCell>
          <ProfileDataCell variant="directory">
            <span class="data-label">{{ $t('directory.contact') }}</span>
            <div class="data-value">
              <span v-if="!articleInfo.contactInfo.length">{{ $t('directory.na') }}</span>
              <div v-else class="sources-container">
                <EntrySource
                  class="entry-source"
                  v-for="(contact, i) in articleInfo.contactInfo"
                  :key="i"
                  :href="contact"
                  :flag-source="articleInfo.flag"
                  :size="46"
                  :micronation-name="articleInfo.name.main"
                  :icon="checkIcon(contact, articleInfo.name.main)"
                />
              </div>
              <UncertaintyToggle
                v-if="articleInfo.uncertain?.includes('contactInfo')"
                :active="true"
                disabled
              />
            </div>
          </ProfileDataCell>
          <ProfileDataCell variant="directory">
            <span class="data-label">{{ $t('directory.sources') }}</span>
            <div class="data-value">
              <div class="sources-container">
                <EntrySource
                  class="entry-source"
                  v-for="(website, i) in articleInfo.websites"
                  :key="i"
                  :href="website"
                  :flag-source="articleInfo.flag"
                  :size="46"
                  :micronation-name="articleInfo.name.main"
                  :icon="checkIcon(website, articleInfo.name.main)"
                />
              </div>
              <UncertaintyToggle
                v-if="articleInfo.uncertain?.includes('websites')"
                :active="true"
                disabled
              />
            </div>
          </ProfileDataCell>
          <ProfileDataCell variant="directory">
            <span class="data-label">{{ $t('directory.tryMore') }}</span>
            <div class="data-value">
              <div class="sources-container">
                <EntrySource
                  class="entry-source"
                  :flag-source="articleInfo.flag"
                  :size="46"
                  :micronation-name="articleInfo.name.main"
                  :icon="'Micro Flag Archive'"
                  :href="
                    'https://sites.google.com/view/micro-flag-archive/micronational-flags-and-emblems/' +
                    generateMFALink(articleInfo.name.main)
                  "
                />
                <EntrySource
                  class="entry-source"
                  :flag-source="articleInfo.flag"
                  :size="46"
                  :micronation-name="articleInfo.name.main"
                  :icon="'MicroWiki'"
                  :href="'https://micronations.wiki/wiki/' + articleInfo.name.main"
                />
                <EntrySource
                  class="entry-source"
                  :flag-source="articleInfo.flag"
                  :size="46"
                  :micronation-name="articleInfo.name.main"
                  :icon="'MBM'"
                  :href="'http://mnbanknotes.neocities.org/catalog/' + normalizeBanknoteCatalogName(articleInfo.name.main)"
                />
              </div>
            </div>
          </ProfileDataCell>
        </div>
      </div>

      <ProfileArticleNavigation
        v-if="!preview"
        :route-base="'/directory'"
        :previous="articleInfo.previous"
        :next="articleInfo.next"
        :author="articleInfo.author"
        :creation-date="articleInfo.creationDate"
        :edit-history="articleInfo.editHistory"
      />
    </div>
  </Transition>
</template>

<script>
import { formatDate } from '../../i18n.js'

export default {
  name: 'DirectoryArticle',
  components: {
    EntrySource,
    MemberSource
  },
  methods: {
    cleanTimestamp(timestamp) {
      return formatDate(timestamp)
    },
    generateMFALink(micronation) {
      const cleanString = micronation.replace(/\s+/g, '-').toLowerCase()
      return cleanString
    },
    googleMapsUrl(entry) {
      const latitude = entry.location?.latitude
      const longitude = entry.location?.longitude
      const hasCoordinates =
        Number.isFinite(latitude) &&
        Number.isFinite(longitude) &&
        (latitude !== 0 || longitude !== 0)
      const query = hasCoordinates ? `${latitude},${longitude}` : entry.name.main
      return 'https://maps.google.com/?q=' + encodeURIComponent(query)
    },
    findOrg(name) {
      const orgQuery = this.visibleOrganizations.find(
        (org) => String(org.id) === String(name) || org.name.main === name || org.name.mainAlt === name
      ) || store.getters.organizations.find((org) => String(org.id) === String(name))
      const supranationalQuery = this.supranationalMicronations.find(
        (org) => String(org.id) === String(name) || org.name.main === name || org.name.mainAlt === name
      )
      const micronationQuery = this.micronationsDirectory.find(
        (micronation) => micronation.name.main === name || micronation.name.mainAlt === name
      )

      if (orgQuery === undefined) {
        if (micronationQuery !== undefined) {
          return {
            href: '/directory/' + micronationQuery.name.main,
            logo: micronationQuery.flag,
            name: { main: micronationQuery.name.main }
          }
        } else if (supranationalQuery === undefined) {
          return {
            href: '/organizations/' + name,
            logo: '/images/missing-flag.png',
            name: {
              main: name,
              mainAlt: name
            }
          }
        } else {
          return {
            href: '/directory/' + supranationalQuery.name.main,
            logo: supranationalQuery.flag,
            name: { main: supranationalQuery.name.main }
          }
        }
      } else {
        return {
          href: '/organizations/' + orgQuery.name.main,
          logo: orgQuery.logo,
          name: { main: orgQuery.name.main }
        }
      }
    }
  }
}
</script>

<style>
.directory-article-container {
  background: linear-gradient(135deg,
      var(--directory-entry-background-color) 0%,
      var(--color-background-mute) 100%);
  color: var(--directory-entry-text-color);
  border-radius: var(--radius-xl);
  border: 1px solid var(--color-border);
  padding: 0;
  margin: 0 3px 6px 3px;
  width: auto;
  box-shadow: var(--shadow-soft);
  overflow: hidden;
}

.article-title {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 24px 28px;
  background: var(--color-surface-raised);
  border-bottom: 1px solid var(--color-border);
  margin-bottom: 0;
}

.article-full-name {
  display: flex;
  align-items: center;
  gap: 12px;
}

.profile-header-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.profile-header-action {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  min-height: 38px;
  padding: 0 12px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-full);
  background: var(--color-surface);
  color: var(--color-heading);
  font: inherit;
  font-size: 13px;
  font-weight: 650;
  cursor: pointer;
  text-decoration: none;
  transition:
    background-color var(--transition-base) ease,
    border-color var(--transition-base) ease,
    color var(--transition-base) ease,
    transform var(--transition-base) ease;
}

.profile-header-action:hover {
  border-color: var(--color-accent);
  background: var(--navbar-tab-background-color-hover);
  color: var(--color-accent);
  transform: translateY(-1px);
}

.profile-header-action svg {
  width: 16px;
  height: 16px;
  fill: none;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.8;
}

.profile-header-action:focus-visible {
  outline: 3px solid color-mix(in srgb, var(--color-accent) 45%, transparent);
  outline-offset: 2px;
}

.article-full-name:last-child {
  gap: 8px;
}

.article-name-group {
  min-width: 0;
}

.article-text.article-name {
  font-size: 20px;
  font-weight: 700;
  margin: 0;
  color: var(--color-text);
}

.article-text.article-alt-name {
  font-size: 13px;
  color: var(--color-muted);
  margin: 0;
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  column-gap: 8px;
  row-gap: 2px;
}

.article-alt-name-item+.article-alt-name-item::before {
  content: '·';
  margin-right: 8px;
}

.article-text {
  font-size: 16px;
  margin-block-start: 0;
  margin-block-end: 12px;
  word-break: break-word;
  overflow-wrap: break-word;
  color: var(--color-text);
}

.article-text.breakable {
  word-break: break-all;
}

.article-text .underlined,
.article-text.underlined {
  color: var(--color-accent);
  font-weight: 600;
  font-size: 18px;
  text-decoration: none;
}

.directory-article-content {
  display: grid;
  grid-template-columns: minmax(260px, 0.85fr) minmax(0, 2fr);
  align-items: start;
  padding: 28px;
  gap: 24px;
}

.article-column {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.article-column.flag {
  align-items: center;
  align-self: start;
  height: fit-content;
  min-height: 0;
  background: var(--color-surface-raised);
  border-radius: var(--radius-lg);
  padding: 20px;
  border: 1px solid var(--color-border);
  gap: 3px;
}

.article-flag {
  width: 100%;
  max-width: 100%;
  height: auto;
  max-height: 280px;
  object-fit: contain;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
}

.flag-version-switch {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  align-self: stretch;
  margin-top: 8px;
  overflow: hidden;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-background-soft);
}

.flag-version-switch button {
  min-width: 0;
  min-height: 28px;
  padding: 2px 8px;
  border: 0;
  color: var(--color-text);
  background: var(--color-background-soft);
  cursor: pointer;
  transition: color 180ms ease, background-color 180ms ease, font-weight 180ms ease;
}

.flag-version-switch button.active {
  color: var(--color-navbar-text-color-active, var(--color-text));
  background: var(--navbar-tab-background-color-hover);
  font-weight: 700;
}

.enhanced-flag-note {
  align-self: stretch;
  max-width: none;
  margin: 4px 0 0;
  color: var(--color-muted);
  font-size: 11px;
  line-height: 1.3;
  text-align: center;
}

.enhanced-flag-note a {
  color: var(--color-link);
}

.article-data-grid {
  display: grid;
  align-self: start;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  align-content: start;
  gap: 1px;
  background: var(--color-border);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  overflow: hidden;
}

.lineage-row {
  background: var(--color-surface-raised);
}

.lineage-row {
  display: grid;
  grid-column: 1 / -1;
  grid-template-columns: max-content minmax(0, 1fr);
  align-items: center;
  gap: 16px;
  padding: 12px 16px;
}

.lineage-label-cell {
  display: flex;
  min-width: 0;
  flex-direction: column;
  align-items: flex-start;
  gap: 8px;
}

.lineage-label {
  color: var(--color-accent);
  font-size: 16px;
  font-weight: 600;
}

.lineage-content {
  min-width: 0;
}

.lineage-reset {
  flex: 0 0 auto;
  padding: 6px 12px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-full);
  background: var(--color-surface);
  color: var(--color-accent);
  font: inherit;
  font-size: 12px;
  font-weight: 650;
  cursor: pointer;
  white-space: nowrap;
}

.data-labels,
.data-values {
  display: flex;
  min-width: 0;
  flex-direction: column;
  justify-content: center;
  gap: 4px;
}

.data-labels .data-label {
  line-height: 1.5;
}

.lineage-reset:hover {
  border-color: var(--color-accent);
  background: var(--navbar-tab-background-color-hover);
}

@media (max-width: 700px) {
  .lineage-row {
    grid-template-columns: minmax(0, 1fr);
    gap: 8px;
  }
}

.external-container {
  display: flex;
  gap: 8px;
  align-items: center;
}

.article-title .article-text {
  font-size: 14px;
  color: var(--color-muted);
  font-weight: 500;
  margin: 0;
}

.article-title .article-text.article-name {
  font-size: 24px;
  color: var(--color-text);
}

.sources-container {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.entry-source {
  margin: 0;
}

.member-source {
  margin-bottom: 8px;
}

.article-profiles-control {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 20px 28px;
  background: var(--color-surface-raised);
  border-top: 1px solid var(--color-border);
  margin-top: 0;
  gap: 16px;
}

.profile-option {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  width: auto;
  min-width: 140px;
  height: min-content;
  gap: 2px;
  text-decoration: none;
  text-align: center;
  padding: 9px 16px;
  border-radius: var(--radius-md);
  border: 1px solid var(--color-border);
  background: var(--color-surface-raised);
  color: var(--color-heading);
  transition:
    background-color var(--transition-base) ease,
    border-color var(--transition-base) ease,
    color var(--transition-base) ease,
    transform var(--transition-base) ease,
    box-shadow var(--transition-base) ease;
}

.profile-option:hover {
  background: var(--navbar-tab-background-color-hover);
  border-color: var(--color-accent);
  color: var(--color-accent);
  transform: translateY(-2px);
  box-shadow: var(--shadow-soft);
}

.profile-option-label {
  font-size: 13px;
  font-weight: 700;
}

.profile-option-name {
  max-width: 190px;
  overflow: hidden;
  font-size: 12px;
  font-weight: 500;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.contribution-info {
  text-align: center;
  font-size: 14px;
  color: var(--color-muted);
  flex: 1;
}

.contribution-info b {
  color: var(--color-accent);
}

.contact-email a {
  color: var(--directory-contact-email-color);
}

.website-link a {
  color: var(--directory-website-link-color);
}

.v-enter-active,
.v-leave-active {
  transition:
    opacity 0.3s ease,
    transform 0.3s ease;
}

.v-enter-from,
.v-leave-to {
  opacity: 0;
  transform: translateY(10px);
}

@media (max-width: 1200px) {
  .directory-article-content {
    grid-template-columns: minmax(0, 1fr);
  }

  .article-column.flag {
    grid-column: 1 / -1;
    width: min(100%, 520px);
    justify-self: center;
    padding: 14px;
  }

  .article-flag {
    width: 88%;
    max-height: 220px;
  }
}

@media (max-width: 900px) {
  .article-column.flag {
    width: min(100%, 520px);
    justify-self: center;
    padding: 14px;
  }

  .article-flag {
    width: 88%;
    max-height: 220px;
  }
}

@media (max-width: 600px) {
  .article-title {
    flex-direction: column;
    align-items: flex-start;
    gap: 16px;
  }

  .directory-article-content {
    padding: 20px;
  }

  .article-data-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .article-column.flag {
    order: -1;
  }

  .article-profiles-control {
    flex-direction: column;
    gap: 12px;
  }

  .profile-option {
    width: 100%;
  }
}
</style>
