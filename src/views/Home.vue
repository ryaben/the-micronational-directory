<script setup>
import DirectoryEntry from '../components/directory/DirectoryEntry.vue';
import XPostCard from '../components/shared/XPostCard.vue';
import { computed, onMounted, ref, watch } from 'vue';
import { useDirectoryData } from '../composables/useDirectoryData.js';
import DiceIcon from '../components/icons/DiceIcon.vue';
<<<<<<< Updated upstream
=======
import LoadingSpinner from '../components/icons/LoadingSpinner.vue';
import WorldMapIcon from '../components/icons/WorldMapIcon.vue';
import TimelineIcon from '../components/icons/TimelineIcon.vue';
import NetworkIcon from '../components/icons/NetworkIcon.vue';
>>>>>>> Stashed changes
import { animateDirectoryCardEnter, animateDirectoryCardLeave, positionLeavingDirectoryCard } from '../utils/directoryCardTransitions.js';
import { version } from '../../package.json';

const props = defineProps({ theme: { type: String, default: 'dark' } });
const { micronationsDirectory, micronationsApprovedDirectory, organizationsDirectory, visibleOrganizations, supranationalMicronations, directoryCountsLoaded } = useDirectoryData();
const directoryCounts = computed(() => ({
  micronations: micronationsDirectory.value.length,
  organizations: organizationsDirectory.value.length
}));
const randomEntry = ref(undefined);
const approvedEntries = computed(() => micronationsApprovedDirectory.value);

function pickRandomEntry(excludeCurrent = false) {
  const entries = approvedEntries.value;
  if (!entries.length) {
    randomEntry.value = undefined;
    return;
  }

  const candidates = excludeCurrent && entries.length > 1
    ? entries.filter(entry => entry.id !== randomEntry.value?.id)
    : entries;
  randomEntry.value = candidates[Math.floor(Math.random() * candidates.length)];
}

watch(approvedEntries, entries => {
  if (!randomEntry.value || !entries.some(entry => entry.id === randomEntry.value.id)) pickRandomEntry();
}, { immediate: true });

const posts = ref([]);
const postsLoading = ref(true);

onMounted(async () => {
  try {
    const response = await fetch('/api/x-posts');
    if (!response.ok) throw new Error('Could not load X posts');
    const loadedPosts = await response.json();
    if (!Array.isArray(loadedPosts) || !loadedPosts.length) throw new Error('No X post previews were returned');
    posts.value = loadedPosts;
  } catch {
    posts.value = [];
  } finally {
    postsLoading.value = false;
  }
});
</script>

<template>
  <section class="site-section">
    <div class="home-hero">
      <div class="hero-brand-column">
        <div class="hero-brand">
          <img :src="props.theme === 'light' ? '/images/brand/plain-logo1-black.png' : '/images/brand/plain-logo1.png'" alt="" width="48" height="47">
          <span>The Micronational Directory</span>
        </div>
        <p class="hero-copy">{{ $t('home.heroCopy') }} <b>{{ $t('home.heroTagline') }}</b></p>
        <span class="hero-version subtle-depth">{{ $t('home.version', { version }) }}</span>
      </div>
<<<<<<< Updated upstream
      <p class="hero-copy">{{ $t('home.heroCopy') }} <b>{{ $t('home.heroTagline') }}</b></p>
      <div class="hero-directory-counts">
        <span class="hero-directory-count-item">
          <LoadingSpinner v-if="!directoryCountsLoaded" :size="14" :label="$t('common.loadingDirectory')" />
          <span v-else class="hero-directory-count-value">{{ directoryCounts.micronations }}</span>
          <span>{{ $t('home.micronationsCountLabel') }}</span>
        </span>
        <span class="hero-directory-count-divider" aria-hidden="true"></span>
        <span class="hero-directory-count-item">
          <LoadingSpinner v-if="!directoryCountsLoaded" :size="14" :label="$t('common.loadingDirectory')" />
          <span v-else class="hero-directory-count-value">{{ directoryCounts.organizations }}</span>
          <span>{{ $t('home.organizationsCountLabel') }}</span>
        </span>
      </div>
      <div class="hero-actions">
        <router-link class="home-action primary" to="/directory">{{ $t('home.explore') }} <span
            aria-hidden="true">→</span></router-link>
        <router-link class="home-action secondary" to="/map">{{ $t('home.viewMap') }}</router-link>
=======
      <div class="hero-navigation-column">
        <div class="hero-directory-actions">
          <div class="hero-directory-action">
            <div class="hero-directory-total">
              <LoadingSpinner v-if="!directoryCountsLoaded" :size="18" :label="$t('common.loadingDirectory')" />
              <span v-else class="hero-directory-count-value">{{ directoryCounts.micronations }}</span>
              <span>{{ $t('home.micronationsCountLabel') }}</span>
            </div>
            <router-link class="home-action primary" to="/directory">{{ $t('home.exploreMicronations') }} <span aria-hidden="true">→</span></router-link>
          </div>
          <div class="hero-directory-action">
            <div class="hero-directory-total">
              <LoadingSpinner v-if="!directoryCountsLoaded" :size="18" :label="$t('common.loadingDirectory')" />
              <span v-else class="hero-directory-count-value">{{ directoryCounts.organizations }}</span>
              <span>{{ $t('home.organizationsCountLabel') }}</span>
            </div>
            <router-link class="home-action primary" to="/organizations">{{ $t('home.exploreOrganizations') }} <span aria-hidden="true">→</span></router-link>
          </div>
        </div>
        <div class="hero-tools">
          <router-link class="home-action secondary" to="/map"><WorldMapIcon />{{ $t('nav.map') }}</router-link>
          <router-link class="home-action secondary" to="/stats/timeline"><TimelineIcon />{{ $t('nav.timeline') }}</router-link>
          <router-link class="home-action secondary" to="/stats/network"><NetworkIcon />{{ $t('nav.diplomaticNetwork') }}</router-link>
        </div>
>>>>>>> Stashed changes
      </div>
    </div>
    <div class="home-content-grid">
      <aside class="social-column">
        <div class="section-heading">
          <h2>{{ $t('home.latestUpdates') }}</h2>
        </div>
        <div class="social-feed">
          <p v-if="postsLoading" class="posts-status posts-status--loading" role="status">
            <LoadingSpinner :size="18" :label="$t('home.loadingUpdates')" />
            <span>{{ $t('home.loadingUpdates') }}</span>
          </p>
          <XPostCard v-for="post in posts" :key="post.id" :post="post" />
          <a v-if="!postsLoading && !posts.length" class="posts-status posts-unavailable"
            href="https://x.com/the_micro_direc" target="_blank" rel="noopener noreferrer">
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
        <TransitionGroup v-else tag="div" class="featured-entry-transition" :css="false"
          @before-leave="positionLeavingDirectoryCard" @enter="animateDirectoryCardEnter" @leave="animateDirectoryCardLeave">
        <DirectoryEntry v-if="randomEntry !== undefined" :key="randomEntry.id || randomEntry.name.main" :width="220"
          :micronations-directory="micronationsDirectory" :organizations-directory="organizationsDirectory" :always-expanded="true"
          :visible-organizations="visibleOrganizations" :supranational-micronations="supranationalMicronations" :info="{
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
            creationDate: randomEntry.creationDate
          }" />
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
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  align-items: stretch;
  padding: clamp(24px, 5vw, 48px);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-2xl);
  background:
    radial-gradient(ellipse at 85% 0%, color-mix(in srgb, var(--color-accent) 18%, transparent), transparent 48%),
    linear-gradient(135deg, var(--color-background-soft), var(--color-surface));
}

.hero-brand-column {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  padding-right: clamp(20px, 3vw, 36px);
}

.hero-brand {
  display: flex;
  align-items: center;
  gap: 12px;
  color: var(--color-heading);
  font-size: clamp(17px, 2vw, 21px);
  font-weight: 750;
}

.hero-brand img {
  flex: 0 0 auto;
  width: 38px;
  height: 38px;
  object-fit: contain;
}

.home-hero h1 {
  max-width: 740px;
  margin: 24px 0 12px;
  font-size: clamp(36px, 6vw, 66px);
  letter-spacing: -.045em;
  line-height: 1.04;
}

.hero-copy {
  max-width: 560px;
  margin: 18px 0 0;
  color: var(--color-muted);
  font-size: clamp(16px, 2vw, 19px);
}

<<<<<<< Updated upstream
.hero-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  margin-top: 26px;
=======
.hero-version {
  margin-top: auto;
  padding: 8px 13px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-surface);
  color: var(--color-text);
  font-size: 14px;
  font-weight: 600;
}

.hero-navigation-column {
  display: flex;
  flex-direction: column;
  justify-content: center;
  min-width: 0;
  margin-left: 0;
  padding: 8px 0 8px clamp(20px, 3vw, 36px);
  border-left: 1px solid var(--color-border);
}

.hero-directory-actions {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
}

.hero-directory-action {
  display: flex;
  min-width: 0;
  flex-direction: column;
  align-items: flex-start;
  gap: 10px;
}

.hero-directory-total {
  display: flex;
  min-height: 36px;
  align-items: center;
  gap: 7px;
  color: var(--color-muted);
  font-size: 14px;
}

.hero-directory-count-value {
  color: var(--color-heading);
  font-size: 22px;
  font-variant-numeric: tabular-nums;
  font-weight: 700;
}

.hero-tools {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
  margin-top: 20px;
  padding-top: 18px;
  border-top: 1px solid var(--color-border);
}

.hero-tools .home-action {
  width: 100%;
  min-width: 0;
  padding-inline: 10px;
  text-align: center;
}

.hero-tools :deep(svg) {
  width: 18px;
  height: 18px;
  flex: 0 0 auto;
}

@media (max-width: 760px) {
  .home-hero {
    grid-template-columns: 1fr;
    gap: 22px;
    padding: 26px 20px;
  }

  .hero-brand-column {
    padding-right: 0;
  }

  .hero-version {
    margin-top: 18px;
  }

  .hero-navigation-column {
    margin-left: 0;
    padding: 22px 0 0;
    border-top: 1px solid var(--color-border);
    border-left: 0;
  }
}

@media (max-width: 420px) {
  .hero-directory-actions {
    gap: 10px;
  }

  .hero-directory-action .home-action {
    min-height: 48px;
    padding-inline: 8px;
    font-size: 13px;
  }
>>>>>>> Stashed changes
}

.home-action {
  display: inline-flex;
  min-height: 44px;
  align-items: center;
  justify-content: center;
  gap: 12px;
  padding: 10px 17px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  font-weight: 700;
  text-decoration: none;
  transition: transform var(--transition-base) ease, background var(--transition-base) ease;
}

.home-action:hover {
  transform: translateY(-2px);
}

.home-action.primary {
  border-color: transparent;
  background: var(--color-accent);
  color: var(--color-background);
}

.home-action.primary:hover {
  color: var(--color-background);
  filter: brightness(1.08);
}

.home-action.secondary {
  background: var(--color-surface);
  color: var(--color-text);
}

.home-action.secondary:hover {
  background: var(--navbar-tab-background-color-hover);
}

.home-content-grid {
  display: grid;
  grid-template-columns: minmax(230px, .85fr) minmax(0, 1.65fr) minmax(250px, .9fr);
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

.section-heading {
  margin-bottom: 16px;
}

.section-heading h2 {
  margin: 5px 0 0;
  font-size: 21px;
  letter-spacing: -.025em;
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
  transition: background-color var(--transition-base) ease, transform var(--transition-base) ease;
}

.random-entry-button:hover {
  background: var(--navbar-tab-background-color-hover);
  transform: translateY(-1px);
}

.random-entry-button :deep(svg) {
  width: 18px;
  height: 18px;
}

.social-feed:deep(div:first-of-type .twitter-tweet-rendered) {
  margin-top: 0 !important;
}

.social-feed:deep(div:last-of-type .twitter-tweet-rendered) {
  margin-bottom: 0 !important;
}

.social-feed:deep(div .twitter-tweet-rendered) {
  margin-top: 2px !important;
  margin-bottom: 2px !important;
}

@media (max-width: 1200px) {
  .home-content-grid {
    grid-template-columns: minmax(0, 1.5fr) minmax(250px, .9fr);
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

  .home-hero {
    padding: 26px 20px;
  }
}
</style>
