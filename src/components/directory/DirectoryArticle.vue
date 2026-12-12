<script setup>
import { checkIcon } from '../../utils/EntrySourceFunctions'
import EntrySource from './EntrySource.vue'
import MemberSource from './MemberSource.vue'
import ProfileArticleActions from '../profile/ProfileArticleActions.vue'
import ProfileArticleNavigation from '../profile/ProfileArticleNavigation.vue'
import ProfileDataCell from '../profile/ProfileDataCell.vue'
import HistoricalLineageModal from '../profile/HistoricalLineageModal.vue'
import UncertaintyToggle from '../settings/UncertaintyToggle.vue'
import store from '../../store'
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { buildStages, expandConnectedHistoricalLineage, resolveCurrentStageId, timestampSeconds } from '../../utils/historicalPeriods.js'
import { normalizeConstituentOfList, constituentOfScopedToRange, findEntryByReference, resolveConstituentOfStage } from '../../utils/constituentOf.js'
import { navigateToHistoricalStage } from '../../utils/historicalStageNavigation.js'
import { hasMapCoordinates } from '../../utils/geography.mjs'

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
    hasMapCoordinates(latitude, longitude)
  )
}

const googleMapsUrl = (entry) => {
  const latitude = entry.location?.latitude
  const longitude = entry.location?.longitude
  const query = hasMapCoordinates(latitude, longitude) ? `${latitude},${longitude}` : entry.name.main
  return `https://maps.google.com/?q=${encodeURIComponent(query)}`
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
  organizationsDirectory: {
    type: Array,
    required: false,
    default: store.getters.organizations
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
const lineageModalOpen = ref(false)
const selectedPeriodKey = ref('current')
const route = useRoute()
const router = useRouter()
const articleInfo = computed(() => viewingPeriod.value || props.info)
const lineageDirectories = computed(() => ({
  micronations: props.micronationsDirectory,
  organizations: props.organizationsDirectory
}))
const lineageEntry = computed(() => expandConnectedHistoricalLineage(props.info, lineageDirectories.value))
// The sovereign state can resolve to a past stage of the parent entry; its
// preview must show that stage's image, not the entry's current flag.
const sovereignStageImage = (entry, stage) => {
  if (!stage?.id) return entry.flag || ''
  const card = buildStages(entry, lineageDirectories.value)
    .flatMap((item) => item.cards)
    .find((item) =>
      String(item.lineageId || item.period?.id || item.period?.ref || '') === String(stage.id)
    )
  return card?.image || entry.flag || ''
}
const sovereignStates = computed(() => {
  const relations = []
  // Stage-level `constituentOf` phases that never overlap the displayed
  // stage's lifetime are dead data (usually stamped by inheritance): the
  // editor, the lineage map and this field all scope them away, so the
  // article must do the same or it would claim a sovereign for a stage
  // that was never a constituent.
  const push = (value, range) => {
    for (const relation of normalizeConstituentOfList(constituentOfScopedToRange(value, range))) relations.push(relation)
  }
  const periodRange = (period) => ({
    start: timestampSeconds(period?.foundationDate ?? period?.from),
    end: timestampSeconds(period?.dissolutionDate ?? period?.defunctionDate ?? period?.to)
  })
  const cardRange = (card) => ({
    start: card?.from ?? timestampSeconds(card?.period?.foundationDate ?? card?.period?.from),
    end: card?.to ?? timestampSeconds(card?.period?.dissolutionDate ?? card?.period?.defunctionDate ?? card?.period?.to)
  })
  const info = props.info
  const lineage = info?.historicalLineage

  if (viewingPeriod.value) {
    const cards = buildStages(lineageEntry.value, lineageDirectories.value)
      .flatMap((stage) => stage.cards)
    const queryValue = Array.isArray(route.query.stage) ? route.query.stage[0] : route.query.stage
    const value = queryValue == null ? '' : String(queryValue)
    const id = value.startsWith('id:') ? value.slice(3) : null
    const card = id !== null
      ? cards.find((item) => String(item.lineageId || item.period?.id || item.period?.ref || '') === id)
      : cards.find((item) => item.key === selectedPeriodKey.value)
    if (card?.occurrence) {
      const owner = (lineage?.stages || []).find(
        (stage) => String(stage?.id || stage?.period?.id) === String(card.occurrenceStageId)
      )
      const occurrence = (owner?.occurrences || []).find(
        (item) => String(item?.id) === String(card.lineageId)
      )
      push(occurrence?.constituentOf ?? owner?.period?.constituentOf, cardRange(card))
    } else {
      push(card?.period?.constituentOf, cardRange(card))
    }
  } else if (lineage?.currentId) {
    const currentId = String(resolveCurrentStageId(info))
    let found = false
    for (const stage of lineage.stages || []) {
      if (String(stage?.id) === currentId) {
        push(stage?.period?.constituentOf, periodRange(stage?.period))
        found = true
      }
      for (const occurrence of stage?.occurrences || []) {
        if (String(occurrence?.id) === currentId) {
          push(occurrence?.constituentOf, periodRange(occurrence))
          found = true
        }
      }
    }
    if (!found) push(info?.constituentOf)
  } else {
    push(info?.constituentOf)
  }

  const seen = new Set()
  const states = []
  for (const relation of relations) {
    const entry = findEntryByReference(relation, props.micronationsDirectory)
    if (!entry) continue
    // Resolve the sovereign to the specific stage/occurrence the membership
    // phases overlap — a state can be "Republic of X" in one era and
    // "Federation of X" in another, and only one of them held the relation.
    const stage = resolveConstituentOfStage(entry, relation)
    const key = `${entry.id ?? entry.name?.main ?? ''}:${stage?.id ?? ''}`
    if (seen.has(key)) continue
    seen.add(key)
    const stageName = stage?.name
    const displayName = typeof stageName === 'string'
      ? stageName
      : stageName?.main
        ? [stageName.title, stageName.main].filter(Boolean).join(' ')
        : entry.name?.main || ''
    states.push({
      href: '/directory/' + (entry.name?.main || '') + (stage?.id ? `?stage=id:${stage.id}` : ''),
      logo: sovereignStageImage(entry, stage),
      name: { main: displayName }
    })
  }
  return states
})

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
  const stages = buildStages(lineageEntry.value, lineageDirectories.value)
  const card = id !== null
    ? stages.flatMap((stage) => stage.cards).find((item) => String(item.lineageId || item.period?.id || item.period?.ref || '') === id)
    : indexValue !== null
      ? stages.find((stage) => stage.stageIndex === Number(indexValue))?.cards?.[0]
      : stages.flatMap((stage) => stage.cards).find((item) => String(item.lineageId || item.period?.id || item.period?.ref || '') === value)

  viewingPeriod.value = card?.resolved || null
  selectedPeriodKey.value = card?.key || 'current'
  if (card) {
    navigateToHistoricalStage({
      router, route, entry: props.info, resolvedEntry: card.resolved,
      stageId: card.lineageId || card.period?.id || card.period?.ref,
      stageIndex: card.stageIndex, isCurrent: card.key === 'current',
      directories: lineageDirectories.value, routeName: 'DirectoryProfile',
      routeParam: 'micronationName', preview: props.preview
    })
  }
}

function onPeriodSelect(payload) {
  // When the selection routes to a different directory entry the navigation
  // itself reloads this article and applyStageFromRoute fills in the period
  // and selection key. Setting them here too would mount the article twice
  // (the synthetic keys never match the resolved ones) and flash the wrong
  // content first.
  const navigated =
    !props.preview &&
    navigateToHistoricalStage({
      router, route, entry: props.info, resolvedEntry: payload?.resolved,
      stageId: payload?.stageId, stageIndex: payload?.stageIndex,
      isCurrent: payload?.isCurrent, directories: lineageDirectories.value,
      routeName: 'DirectoryProfile', routeParam: 'micronationName', preview: props.preview
    })
  if (!navigated) {
    viewingPeriod.value = payload?.isCurrent ? null : payload?.resolved || null
    selectedPeriodKey.value = payload?.key || ''
  }
  lineageModalOpen.value = false
}

function resetToCurrent() {
  onPeriodSelect({ isCurrent: true, key: 'current' })
}

watch(
  () => [props.info?.id, props.info?.periods, props.info?.historicalLineage, route.query.stage],
  applyStageFromRoute,
  { immediate: true, deep: true }
)

watch(
  () => [props.micronationsDirectory, props.organizationsDirectory],
  applyStageFromRoute
)
</script>

<template>
  <Transition mode="out-in">
    <div class="directory-article-container" :key="`${info.id}-${selectedPeriodKey}`">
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
              <span v-if="articleInfo.name.title">,</span>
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
              <button type="button" :class="{ active: !enhancedFlagSelected }" @click="enhancedFlagSelected = false">{{ $t('flagRevival.original') }}</button>
              <button type="button" :class="{ active: enhancedFlagSelected }" @click="enhancedFlagSelected = true">{{ $t('flagRevival.enhanced') }}</button>
            </div>
            <p class="enhanced-flag-note">{{ $t('flagRevival.profileNoteBefore') }} <router-link :to="{ name: 'FlagRevival' }">{{ $t('flagRevival.title') }}</router-link>{{ $t('flagRevival.profileNoteAfter') }}</p>
          </template>
        </div>

        <div class="article-data-grid">
          <div class="lineage-row">
            <div class="lineage-label-cell">
              <span class="data-label lineage-label">{{ $t('directory.lineage') }}</span>
            </div>
            <button type="button" class="lineage-map-button" @click="lineageModalOpen = true">
              {{ $t('directory.seeLineageMap') }}
            </button>
          </div>
          <ProfileDataCell variant="directory">
            <span class="data-label">{{ $t('directory.nationalMotto') }}</span>
            <span class="data-value" v-if="articleInfo.motto !== ''"
              ><span class="italicized">"{{ articleInfo.motto }}"</span
              ><UncertaintyToggle v-if="articleInfo.uncertain?.includes('motto')" :active="true" disabled
            /></span>
            <span class="data-value" v-else
              >—<UncertaintyToggle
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
              >{{ articleInfo.capital ? articleInfo.capital + '.' : '—'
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
              >{{ articleInfo.currency ? articleInfo.currency + '.' : '—'
              }}<UncertaintyToggle
                v-if="articleInfo.uncertain?.includes('currency')"
                :active="true"
                disabled
            /></span>
          </ProfileDataCell>
          <ProfileDataCell variant="directory">
            <span class="data-label">{{ $t('directory.memberships') }}</span>
            <div class="data-value">
              <span v-if="!articleInfo.memberships.length">—</span>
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
            <span class="data-label">{{ $t('directory.sovereignState') }}</span>
            <div class="data-value">
              <span v-if="!sovereignStates.length">—</span>
              <div v-else class="sources-container">
                <MemberSource
                  class="member-source"
                  v-for="(state, i) in sovereignStates"
                  :key="i"
                  :href="state.href"
                  :flag-source="state.logo"
                  :width="60"
                  :height="40"
                  :micronation-name="state.name.main"
                  :icon="'flag'"
                />
              </div>
              <UncertaintyToggle
                v-if="articleInfo.uncertain?.includes('constituentOf')"
                :active="true"
                disabled
              />
            </div>
          </ProfileDataCell>
          <ProfileDataCell variant="directory">
            <span class="data-label">{{ $t('directory.contact') }}</span>
            <div class="data-value">
              <span v-if="!articleInfo.contactInfo.length">—</span>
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
              <span v-if="!articleInfo.websites?.length">—</span>
              <div v-else class="sources-container">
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
  <HistoricalLineageModal
    v-model:open="lineageModalOpen"
    :entry="lineageEntry"
    entry-type="micronation"
    :micronations-directory="micronationsDirectory"
    :organizations-directory="organizationsDirectory"
    :selected-key="selectedPeriodKey"
    :show-back-to-present="Boolean(viewingPeriod)"
    @select="onPeriodSelect"
    @reset-to-current="resetToCurrent"
  />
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

<style src="../../styles/components/DirectoryArticle.css"></style>
