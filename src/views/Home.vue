<script setup>
import DirectoryEntry from '../components/directory/DirectoryEntry.vue'
import VueTweet from 'vue-tweet'
import { computed, onMounted, ref, watch } from 'vue'
import { useDirectoryData } from '../composables/useDirectoryData.js'
import DiceIcon from '../components/icons/DiceIcon.vue'
import LoadingSpinner from '../components/icons/LoadingSpinner.vue'
import WorldMapIcon from '../components/icons/WorldMapIcon.vue'
import TimelineIcon from '../components/icons/TimelineIcon.vue'
import NetworkIcon from '../components/icons/NetworkIcon.vue'
import MicronationsIcon from '../components/icons/MicronationsIcon.vue'
import OrganizationsIcon from '../components/icons/OrganizationsIcon.vue'
import FlagRevivalIcon from '../components/icons/FlagRevivalIcon.vue'
import {
  animateDirectoryCardEnter,
  animateDirectoryCardLeave,
  positionLeavingDirectoryCard
} from '../utils/directoryCardTransitions.js'
import { buildStages, resolveCurrentStageId } from '../utils/historicalPeriods.js'
import { version } from '../../package.json'

const props = defineProps({ theme: { type: String, default: 'dark' } })
const {
  micronationsDirectory,
  micronationsApprovedDirectory,
  organizationsDirectory,
  organizationsApprovedDirectory,
  physicalMicronationsDirectory,
  visibleOrganizations,
  directoryCountsLoaded
} = useDirectoryData()
const directoryStageCount = (entries) => {
  const directories = {
    micronations: micronationsDirectory.value,
    organizations: organizationsDirectory.value
  }
  const currentStageIds = new Set((entries || []).map((entry) => resolveCurrentStageId(entry)))
  const includedStageIds = new Set()
  const historicalCount = (entries || []).reduce((sum, owner) => {
    const cards = buildStages(owner, directories)
      .filter((stage) => !stage.isCurrent)
      .flatMap((stage) => stage.cards || [])
      .filter((card) => !card.occurrence)
    return (
      sum +
      cards.filter((card) => {
        const stageId = String(card.lineageId || card.period?.id || card.period?.ref || '')
        if (!stageId || currentStageIds.has(stageId) || includedStageIds.has(stageId)) return false
        includedStageIds.add(stageId)
        return true
      }).length
    )
  }, 0)
  return (entries || []).length + historicalCount
}

const directoryCounts = computed(() => ({
  micronations: directoryStageCount(micronationsDirectory.value),
  organizations: directoryStageCount(organizationsDirectory.value),
  map: physicalMicronationsDirectory.value.length
}))

const toTimelineDate = (value) => {
  if (!value) return null
  const raw = typeof value === 'object' ? value._seconds ?? value.seconds ?? value.date : value
  if (!raw) return null
  const date = typeof raw === 'number' ? new Date(raw < 1e12 ? raw * 1000 : raw) : new Date(raw)
  return Number.isNaN(date.getTime()) ? null : date
}

const timelinePeriodEventCount = (period) => {
  if (!period || typeof period !== 'object') return 0
  const now = Date.now()
  return [period.foundationDate, period.dissolutionDate].reduce((count, value) => {
    const date = toTimelineDate(value)
    return count + (date && date.getTime() <= now ? 1 : 0)
  }, 0)
}

const timelineEntryEventCount = (entry) => {
  let count = timelinePeriodEventCount(entry)
  if (entry.historicalLineage?.version === 2) {
    count += (entry.historicalLineage.stages || []).reduce(
      (sum, stage) => sum + timelinePeriodEventCount(stage?.period),
      0
    )
  } else {
    count += (entry.periods || []).reduce((sum, stage) => {
      const periods = Array.isArray(stage) ? stage : [stage]
      return (
        sum + periods.reduce((periodSum, period) => periodSum + timelinePeriodEventCount(period), 0)
      )
    }, 0)
  }
  return count
}

const timelineEventCount = computed(() =>
  [...micronationsApprovedDirectory.value, ...organizationsApprovedDirectory.value].reduce(
    (sum, entry) => sum + timelineEntryEventCount(entry),
    0
  )
)

const restoredFlagsCount = computed(
  () => micronationsDirectory.value.filter((entry) => entry.flagEnhanced && entry.flag).length
)

const heroCounts = computed(() => ({
  ...directoryCounts.value,
  timeline: timelineEventCount.value,
  flagRevival: restoredFlagsCount.value
}))
const heroResources = [
  {
    to: '/directory',
    titleKey: 'nav.micronations',
    descriptionKey: 'home.resourceMicronationsDesc',
    icon: MicronationsIcon,
    image: '/images/home-screenshots/micronations.png',
    featured: true,
    countType: 'micronations',
    countLabelKey: 'home.micronationsCountLabel'
  },
  {
    to: '/organizations',
    titleKey: 'nav.organizations',
    descriptionKey: 'home.resourceOrganizationsDesc',
    icon: OrganizationsIcon,
    image: '/images/home-screenshots/organizations.png',
    countType: 'organizations',
    countLabelKey: 'home.organizationsCountLabel'
  },
  {
    to: '/map',
    titleKey: 'nav.map',
    descriptionKey: 'home.resourceMapDesc',
    icon: WorldMapIcon,
    image: '/images/home-screenshots/map.png',
    countType: 'map',
    countLabelKey: 'home.mapCountLabel'
  },
  {
    to: '/stats/timeline',
    titleKey: 'nav.timeline',
    descriptionKey: 'home.resourceTimelineDesc',
    icon: TimelineIcon,
    image: '/images/home-screenshots/timeline.png',
    countType: 'timeline',
    countLabelKey: 'home.timelineCountLabel'
  },
  {
    to: '/stats/network',
    titleKey: 'nav.diplomaticNetwork',
    descriptionKey: 'home.resourceNetworkDesc',
    icon: NetworkIcon,
    image: '/images/home-screenshots/dn.png'
  },
  {
    to: '/info/flag-revival',
    titleKey: 'nav.flagRevival',
    descriptionKey: 'home.resourceFlagRevivalDesc',
    icon: FlagRevivalIcon,
    image: '/images/home-screenshots/flagrevival.png',
    countType: 'flagRevival',
    countLabelKey: 'flagRevival.restored'
  }
]

const randomEntry = ref(undefined)
const approvedEntries = computed(() => micronationsApprovedDirectory.value)

function pickRandomEntry(excludeCurrent = false) {
  const entries = approvedEntries.value
  if (!entries.length) {
    randomEntry.value = undefined
    return
  }

  const candidates =
    excludeCurrent && entries.length > 1
      ? entries.filter((entry) => entry.id !== randomEntry.value?.id)
      : entries
  randomEntry.value = candidates[Math.floor(Math.random() * candidates.length)]
}

watch(
  approvedEntries,
  (entries) => {
    if (!randomEntry.value || !entries.some((entry) => entry.id === randomEntry.value.id))
      pickRandomEntry()
  },
  { immediate: true }
)

const recentTweetIds = ref([])
const tweetsLoaded = ref(false)

onMounted(async () => {
  try {
    const response = await fetch('/api/x-timeline')
    if (!response.ok) throw new Error('Could not load X timeline')
    const ids = await response.json()
    if (Array.isArray(ids)) recentTweetIds.value = ids
  } catch {
    recentTweetIds.value = []
  } finally {
    tweetsLoaded.value = true
  }
})
</script>

<template>
  <section class="site-section">
    <div class="home-hero">
      <div class="hero-heading">
        <div class="hero-mark">
          <img
            :src="
              props.theme === 'light'
                ? '/images/brand/plain-logo1-black.png'
                : '/images/brand/plain-logo1.png'
            "
            alt=""
            width="48"
            height="47"
          />
          <span>The Micronational Directory</span>
        </div>
        <span class="hero-version subtle-depth">{{ $t('home.version', { version }) }}</span>
      </div>
      <p class="hero-copy">
        {{ $t('home.heroCopy') }} <b>{{ $t('home.heroTagline') }}</b>
      </p>
      <div class="hero-resource-grid">
        <router-link
          v-for="resource in heroResources"
          :key="resource.to"
          :to="resource.to"
          class="hero-resource-card"
          :class="{ 'hero-resource-card--featured': resource.featured }"
        >
          <div class="hero-resource-header">
            <span class="hero-resource-icon">
              <component :is="resource.icon" />
            </span>
            <span class="hero-resource-title">{{ $t(resource.titleKey) }}</span>
          </div>
          <div class="hero-resource-shot">
            <img
              v-if="resource.image"
              :src="resource.image"
              alt=""
              class="hero-resource-shot-image"
            />
            <component v-else :is="resource.icon" class="hero-resource-shot-icon" />
          </div>
          <p class="hero-resource-desc">{{ $t(resource.descriptionKey) }}</p>
          <div class="hero-resource-footer">
            <span v-if="resource.countType" class="hero-resource-count">
              <LoadingSpinner
                v-if="!directoryCountsLoaded"
                :size="14"
                :label="$t('common.loadingDirectory')"
              />
              <template v-else
                ><span class="hero-resource-count-value">{{ heroCounts[resource.countType] }}</span>
                {{ $t(resource.countLabelKey) }}</template
              >
            </span>
            <span class="hero-resource-arrow" aria-hidden="true">→</span>
          </div>
        </router-link>
      </div>
    </div>
    <div class="home-content-grid">
      <aside class="social-column">
        <div class="section-heading">
          <h2>{{ $t('home.latestUpdates') }}</h2>
        </div>
        <div class="social-feed">
          <p v-if="!tweetsLoaded" class="posts-status posts-status--loading" role="status">
            <LoadingSpinner :size="18" :label="$t('home.loadingUpdates')" />
            <span>{{ $t('home.loadingUpdates') }}</span>
          </p>
          <VueTweet
            v-for="tweetId in recentTweetIds"
            :key="tweetId"
            :tweet-id="tweetId"
            :theme="props.theme === 'light' ? 'light' : 'dark'"
          />
          <a
            v-if="tweetsLoaded && !recentTweetIds.length"
            class="posts-status posts-unavailable"
            href="https://x.com/the_micro_direc"
            target="_blank"
            rel="noopener noreferrer"
          >
            {{ $t('home.postsUnavailable') }}
          </a>
        </div>
      </aside>
      <article class="intro-card">
        <div class="section-heading">
          <h2>{{ $t('home.smallNations') }}</h2>
        </div>
        <div class="intro-copy" v-html="$t('home.introContent')"></div>
      </article>
      <aside class="featured-card">
        <div class="section-heading">
          <h2>{{ $t('home.featured') }}</h2>
        </div>
        <div v-if="randomEntry === undefined" class="featured-loading">
          <LoadingSpinner :size="72" :label="$t('common.loadingDirectory')" />
        </div>
        <TransitionGroup
          v-else
          tag="div"
          class="featured-entry-transition"
          :css="false"
          @before-leave="positionLeavingDirectoryCard"
          @enter="animateDirectoryCardEnter"
          @leave="animateDirectoryCardLeave"
        >
          <DirectoryEntry
            v-if="randomEntry !== undefined"
            :key="randomEntry.id || randomEntry.name.main"
            :width="220"
            :micronations-directory="micronationsDirectory"
            :organizations-directory="organizationsDirectory"
            :always-expanded="true"
            :visible-organizations="visibleOrganizations"
            :info="{
              id: randomEntry.id,
              name: randomEntry.name,
              flag: randomEntry.flag,
              motto: randomEntry.motto,
              type: randomEntry.type,
              languages: randomEntry.languages,
              capital: randomEntry.capital,
              currency: randomEntry.currency,
              foundationDate: randomEntry.foundationDate,
              location: randomEntry.location,
              memberships: randomEntry.memberships,
              contactInfo: randomEntry.contactInfo,
              websites: randomEntry.websites,
              author: randomEntry.author,
              periods: randomEntry.periods,
              historicalLineage: randomEntry.historicalLineage,
              creationDate: randomEntry.creationDate
            }"
          />
        </TransitionGroup>
        <button class="random-entry-button" type="button" @click="pickRandomEntry(true)">
          <DiceIcon aria-hidden="true" />
          <span>{{ $t('home.randomEntry') }}</span>
        </button>
      </aside>
    </div>
  </section>
</template>

<style scoped>
.home-hero {
  position: relative;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  gap: clamp(18px, 3vw, 28px);
  padding: clamp(24px, 5vw, 48px);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-2xl);
  background: radial-gradient(
      ellipse at 85% 0%,
      color-mix(in srgb, var(--color-accent) 18%, transparent),
      transparent 48%
    ),
    linear-gradient(135deg, var(--color-background-soft), var(--color-surface));
}

.hero-heading {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px 18px;
}

.hero-mark {
  display: flex;
  align-items: center;
  gap: 12px;
  font-size: 18px;
  font-weight: 600;
}

.hero-mark img {
  width: 38px;
  height: 38px;
  object-fit: contain;
}

.home-hero h1 {
  max-width: 740px;
  margin: 24px 0 12px;
  font-size: clamp(36px, 6vw, 66px);
  letter-spacing: -0.045em;
  line-height: 1.04;
}

.hero-copy {
  max-width: 72ch;
  margin: 0;
  color: var(--color-muted);
  font-size: clamp(16px, 2vw, 19px);
}

.hero-version {
  flex-shrink: 0;
  padding: 8px 14px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-surface);
  color: var(--color-text);
  font-size: 14px;
  font-weight: 800;
}

.hero-resource-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 14px;
}

.hero-resource-card {
  display: flex;
  min-width: 0;
  flex-direction: column;
  gap: 12px;
  padding: 16px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  background: var(--color-surface);
  color: var(--color-text);
  text-decoration: none;
  transition:
    transform var(--transition-base) ease,
    border-color var(--transition-base) ease,
    box-shadow var(--transition-base) ease;
}

.hero-resource-card--featured {
  border-color: color-mix(in srgb, var(--color-accent) 55%, var(--color-border));
  background: linear-gradient(
    160deg,
    color-mix(in srgb, var(--color-accent) 9%, var(--color-surface)),
    var(--color-surface) 55%
  );
}

.hero-resource-card:hover {
  transform: translateY(-2px);
  border-color: var(--color-accent);
  box-shadow: 0 10px 24px color-mix(in srgb, var(--color-text) 8%, transparent);
}

.hero-resource-card--featured:hover {
  box-shadow: 0 10px 24px color-mix(in srgb, var(--color-accent) 22%, transparent);
}

.hero-resource-header {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.hero-resource-icon {
  display: inline-flex;
  flex: 0 0 auto;
  color: var(--color-accent);
}

.hero-resource-icon svg {
  width: 22px;
  height: 22px;
  object-fit: contain;
}

.hero-resource-title {
  font-size: 15px;
  font-weight: 700;
}

.hero-resource-count {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--color-muted);
  font-size: 13px;
}

.hero-resource-count-value {
  color: var(--color-heading);
  font-size: 16px;
  font-variant-numeric: tabular-nums;
  font-weight: 800;
}

.hero-resource-footer {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: auto;
  padding-top: 10px;
  border-top: 1px solid var(--color-border);
}

.hero-resource-arrow {
  margin-left: auto;
  color: var(--color-accent);
  font-weight: 700;
  transition: transform var(--transition-base) ease;
}

.hero-resource-card:hover .hero-resource-arrow {
  transform: translateX(3px);
}

.hero-resource-shot {
  display: grid;
  aspect-ratio: 16 / 10;
  place-items: center;
  overflow: hidden;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: radial-gradient(
      ellipse at 80% 0%,
      color-mix(in srgb, var(--color-accent) 16%, transparent),
      transparent 60%
    ),
    var(--color-background-soft);
}

.hero-resource-shot-image {
  width: 100%;
  height: 100%;
  object-fit: cover;
  filter: blur(0.6px) brightness(0.88) saturate(0.85) contrast(0.96);
}

.hero-resource-shot-icon {
  width: 56px;
  height: 56px;
  color: var(--color-text);
  object-fit: contain;
  opacity: 0.16;
}

.hero-resource-desc {
  margin: 0;
  color: var(--color-muted);
  font-size: 13px;
  line-height: 1.5;
}

@media (max-width: 1200px) {
  .hero-resource-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

@media (max-width: 760px) {
  .home-hero {
    padding: 26px 20px;
  }

  .hero-resource-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 480px) {
  .hero-resource-grid {
    grid-template-columns: 1fr;
  }
}

.home-content-grid {
  display: grid;
  grid-template-columns: minmax(230px, 0.85fr) minmax(0, 1.65fr) minmax(250px, 0.9fr);
  align-items: start;
  gap: 18px;
  margin-top: 20px;
}

.social-column,
.intro-card,
.featured-card {
  min-width: 0;
  padding: 20px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-xl);
  background: var(--color-surface);
}

.social-column {
  max-height: 720px;
  overflow-y: auto;
}

.social-feed {
  display: flex;
  flex-direction: column;
  gap: 8px;
  overflow: hidden;
  border-radius: var(--radius-md);
}

.posts-status {
  margin: 0;
  padding: 10px 12px;
  color: var(--color-muted);
  font-size: 13px;
}

.posts-status--loading {
  display: flex;
  align-items: center;
  gap: 8px;
}

.posts-unavailable {
  display: block;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-surface);
  text-align: center;
}

.section-heading {
  margin-bottom: 16px;
}

.section-heading h2 {
  margin: 5px 0 0;
  font-size: 21px;
  letter-spacing: -0.025em;
}

.intro-copy {
  color: var(--color-text);
}

.intro-copy p {
  margin: 0 0 16px;
  line-height: 1.8;
}

.intro-copy p:last-child {
  margin-bottom: 0;
}

.featured-card {
  display: flex;
  flex-direction: column;
  align-items: center;
}

.featured-card .section-heading {
  width: 100%;
  text-align: center;
}

.featured-entry-transition {
  position: relative;
  display: flex;
  justify-content: center;
}

.featured-loading {
  display: grid;
  min-height: 220px;
  place-items: center;
}

.random-entry-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  margin-top: 14px;
  padding: 8px 12px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-background-soft);
  color: var(--color-text);
  font: inherit;
  font-size: 14px;
  font-weight: 700;
  cursor: pointer;
  transition:
    background-color var(--transition-base) ease,
    transform var(--transition-base) ease;
}

.random-entry-button:hover {
  background: var(--navbar-tab-background-color-hover);
  transform: translateY(-1px);
}

.random-entry-button :deep(svg) {
  width: 18px;
  height: 18px;
}

.social-feed :deep(iframe) {
  max-width: 100%;
}

@media (max-width: 1200px) {
  .home-content-grid {
    grid-template-columns: minmax(0, 1.5fr) minmax(250px, 0.9fr);
  }

  .social-column {
    grid-column: 1 / -1;
    max-height: 420px;
  }
}

@media (max-width: 760px) {
  .home-content-grid {
    grid-template-columns: 1fr;
  }

  .social-column {
    grid-column: auto;
  }

  .desktop-break {
    display: none;
  }
}
</style>
