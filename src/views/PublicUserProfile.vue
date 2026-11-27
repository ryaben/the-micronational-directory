<script setup>
import { computed, ref, watch } from 'vue'
import { useDirectoryData } from '../composables/useDirectoryData.js'
import UserAvatarIcon from '../components/icons/UserAvatarIcon.vue'
import EditIcon from '../components/icons/EditIcon.vue'
import AddIcon from '../components/icons/AddIcon.vue'
import LoadingSpinner from '../components/icons/LoadingSpinner.vue'
import ProfileArticleActions from '../components/profile/ProfileArticleActions.vue'
import { formatDate, translate } from '../i18n.js'
import { getProfileRank } from '../utils/profile.js'
import { ENTRY_TYPE_CONFIG, ENTRY_TYPES } from '../constants/entries.js'

const props = defineProps({ id: { type: String, required: true } })
const { micronationsDirectory, organizationsDirectory } = useDirectoryData()
const profile = ref(null)
const profileLoading = ref(true)
const profileError = ref(false)
const request = ref(0)

watch(
  () => props.id,
  async (uid) => {
    const currentRequest = ++request.value
    profileLoading.value = true
    profileError.value = false
    profile.value = null
    try {
      const users = await import('../store.js')
      const store = users.default
      await store.dispatch('getUsers', [uid])
      if (request.value === currentRequest) {
        profile.value = store.getters.users.find((user) => user.id === uid) || null
      }
    } catch (error) {
      console.error('Unable to load public user profile:', error)
      if (request.value === currentRequest) profileError.value = true
    } finally {
      if (request.value === currentRequest) profileLoading.value = false
    }
  },
  { immediate: true }
)

const entries = computed(() => [
  ...micronationsDirectory.value.map((entry) => ({ ...entry, entryType: ENTRY_TYPES.MICRONATION })),
  ...organizationsDirectory.value.map((entry) => ({ ...entry, entryType: ENTRY_TYPES.ORGANIZATION }))
])
const authoredEntries = computed(() =>
  entries.value
    .filter((entry) => authorId(entry.author) === props.id)
    .map((entry) => ({ ...entry, contributionType: 'entry' }))
)
const edits = computed(() =>
  entries.value.flatMap((entry) =>
    (Array.isArray(entry.editHistory) ? entry.editHistory : [])
      .filter((edit) => authorId(edit?.author) === props.id)
      .map((edit, index) => ({
        ...edit,
        parentEntry: entry,
        key: `${entry.id || entry.name?.main}-${index}`
      }))
  )
)
const contributionCount = computed(() => authoredEntries.value.length + edits.value.length)
const displayName = computed(
  () => profile.value?.displayName || translate('profile.anonymousContributor')
)
const joinedDate = computed(() =>
  profile.value?.createdAt ? formatDate(profile.value.createdAt) : ''
)
const profileRank = computed(() => getProfileRank(authoredEntries.value.length))
function authorId(author) {
  return typeof author === 'string' ? author : author?.uid || author?.id || ''
}
function entryUrl(entry) {
  const { profilePath, profileIdentifier } = ENTRY_TYPE_CONFIG[entry.entryType]
  const rawId =
    profileIdentifier === 'name'
      ? entry.name?.main || entry.id
      : entry.id || entry.name?.main
  const entryId = encodeURIComponent(rawId)
  return `/${profilePath}/${entryId}`
}
function dateLabel(value) {
  return value ? formatDate(value) : ''
}
</script>

<template>
  <main class="public-user-profile">
    <div v-if="profileLoading" class="state-card" role="status">
      <LoadingSpinner :size="40" :label="$t('profile.loadingPublicProfile')" />
    </div>
    <section v-else-if="profileError || !profile" class="state-card" role="status">
      <div class="empty-icon">?</div>
      <h1>{{ $t('profile.publicUnavailable') }}</h1>
      <p>{{ $t('profile.publicUnavailableDescription') }}</p>
    </section>
    <template v-else>
      <article class="profile-article">
        <header class="article-title">
          <div class="article-full-name">
            <div class="avatar">
              <img
                v-if="profile.photoURL"
                :src="profile.photoURL"
                :alt="$t('profile.avatarAlt', { name: displayName })"
              />
              <UserAvatarIcon v-else />
            </div>
            <div class="identity">
              <h1>{{ displayName }}</h1>
              <!-- <p>{{ $t('profile.publicTitle') }}</p> -->
            </div>
          </div>
          <ProfileArticleActions :title="displayName" entry-type="user" :show-favorite="false" />
        </header>
        <div class="article-content">
          <aside class="profile-summary">
            <h2>{{ $t('profile.personalData') }}</h2>
            <div class="profile-details">
              <div v-if="joinedDate" class="profile-detail">
                <span>{{ $t('profile.joined') }}</span>
                <strong>{{ joinedDate }}</strong>
              </div>
              <div class="profile-detail">
                <span>{{ $t('profile.role') }}</span>
                <strong>{{
                  profile.isModerator ? $t('profile.moderator') : $t('profile.contributor')
                }}</strong>
              </div>
              <div class="profile-detail">
                <span>{{ $t('profile.rank') }}</span>
                <strong>{{ $t(`profile.ranks.${profileRank.key}`) }}</strong>
              </div>
            </div>
            <div class="contribution-total">
              <div class="contribution-total-copy subtle-depth">
                <strong>{{ contributionCount }}</strong>
                <span>{{ $t('profile.contributions') }}</span>
              </div>
              <div class="contribution-breakdown">
                <span class="creation-breakdown subtle-depth"
                  ><b>{{ authoredEntries.length }}</b
                  >{{ $t('profile.entryCreations') }}</span
                >
                <span class="edit-breakdown subtle-depth"
                  ><b>{{ edits.length }}</b
                  >{{ $t('profile.editsMade') }}</span
                >
              </div>
            </div>
          </aside>
          <section class="activity-column" :aria-label="$t('profile.contributions')">
            <h2>{{ $t('profile.contributionBreakdown') }}</h2>
            <div v-if="!contributionCount" class="empty-card">
              <h3>{{ $t('profile.noPublicContributions') }}</h3>
              <p>{{ $t('profile.noPublicContributionsDescription') }}</p>
            </div>
            <div v-else class="contribution-list" tabindex="0">
              <a
                v-for="entry in authoredEntries"
                :key="`entry-${entry.entryType}-${entry.id}`"
                class="contribution-card"
                :href="entryUrl(entry)"
              >
                <span class="type-icon"><AddIcon aria-hidden="true" /></span>
                <span class="contribution-copy">
                  <span class="contribution-label"
                    >{{ $t('profile.entryCreated') }} ·
                    {{
                      $t(
                        `profile.${
                          ENTRY_TYPE_CONFIG[entry.entryType].collectionTranslationKey
                        }`
                      )
                    }}</span
                  >
                  <strong>{{ entry.name?.main || $t('profile.untitledEntry') }}</strong>
                </span>
                <time v-if="dateLabel(entry.creationDate)" class="date">{{
                  dateLabel(entry.creationDate)
                }}</time>
                <span class="arrow" aria-hidden="true">↗</span>
              </a>
              <a
                v-for="edit in edits"
                :key="`edit-${edit.key}`"
                class="contribution-card"
                :href="entryUrl(edit.parentEntry)"
              >
                <span class="type-icon edit-icon"><EditIcon aria-hidden="true" /></span>
                <span class="contribution-copy">
                  <span class="contribution-label"
                    >{{ $t('profile.entryEdited') }} ·
                    {{
                      $t(
                        `profile.${
                          ENTRY_TYPE_CONFIG[edit.parentEntry.entryType].collectionTranslationKey
                        }`
                      )
                    }}</span
                  >
                  <strong>{{ edit.parentEntry.name?.main || $t('profile.untitledEntry') }}</strong>
                </span>
                <time v-if="dateLabel(edit.date || edit.creationDate)" class="date">{{
                  dateLabel(edit.date || edit.creationDate)
                }}</time>
                <span class="arrow" aria-hidden="true">↗</span>
              </a>
            </div>
          </section>
        </div>
      </article>
    </template>
  </main>
</template>

<style scoped>
.public-user-profile {
  width: 100%;
  margin: 0 auto;
  color: var(--color-text);
}

.profile-article {
  overflow: hidden;
  margin: 0 3px 6px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-xl);
  background: linear-gradient(
    135deg,
    var(--directory-entry-background-color) 0%,
    var(--color-background-mute) 100%
  );
  box-shadow: var(--shadow-soft);
}

.article-title {
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
  padding: 22px 28px;
  border-bottom: 1px solid var(--color-border);
  background: var(--color-surface-raised);
  text-align: left;
}

.article-full-name {
  display: flex;
  align-items: center;
  gap: 16px;
  min-width: 0;
}

.avatar {
  width: 72px;
  height: 72px;
  flex: 0 0 72px;
  overflow: hidden;
  display: grid;
  place-items: center;
  border-radius: 12px;
  background: color-mix(in srgb, var(--color-heading) 8%, transparent);
  color: var(--color-heading);
}

.avatar img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.avatar :deep(svg) {
  width: 52px;
  height: 52px;
}

.identity {
  min-width: 0;
}

h1,
h2,
h3 {
  color: var(--color-heading);
}

.identity h1 {
  margin: 0 0 4px;
  font-size: 28px;
  overflow-wrap: anywhere;
}

.identity p {
  margin: 0;
  color: var(--color-muted);
  font-size: 0.9rem;
}

.contribution-total {
  display: grid;
  grid-template-columns: minmax(112px, 0.8fr) minmax(0, 1.2fr);
  align-items: center;
  gap: 14px;
  min-width: 0;
  padding: 14px;
  border-radius: 18px;
  background: color-mix(in srgb, var(--color-heading) 6%, transparent);
}

.contribution-total-copy {
  display: grid;
  justify-items: center;
  align-content: center;
  gap: 8px;
  padding: 11px 14px;
  border-radius: 16px;
  background: color-mix(in srgb, var(--color-heading) 7%, transparent);
}

.contribution-total strong {
  color: var(--color-heading);
  font-size: 1.8rem;
}

.contribution-total span {
  font-size: 0.78rem;
}

.contribution-breakdown {
  display: grid;
  gap: 7px;
}

.contribution-breakdown span {
  display: flex;
  align-items: center;
  gap: 9px;
  min-width: 0;
  padding: 11px 14px;
  border-radius: 16px;
  background: color-mix(in srgb, var(--color-heading) 7%, transparent);
  font-size: 0.8rem;
  white-space: nowrap;
}

.contribution-breakdown .creation-breakdown {
  background: color-mix(in srgb, #55a782 30%, transparent);
}

.contribution-breakdown .edit-breakdown {
  background: color-mix(in srgb, var(--color-moderation-edit) 30%, var(--color-surface));
}

.contribution-breakdown b {
  color: var(--color-heading);
}

.article-content {
  display: grid;
  grid-template-columns: minmax(300px, 0.75fr) minmax(0, 2fr);
  align-items: stretch;
  gap: 26px;
  padding: 24px 28px 28px;
}

.profile-summary {
  display: grid;
  gap: 12px;
}

.profile-details {
  display: grid;
  gap: 8px;
  padding: 12px 14px;
  border-radius: var(--radius-lg);
  background: color-mix(in srgb, var(--color-heading) 6%, transparent);
}

.profile-detail {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  font-size: 0.85rem;
  padding-bottom: 8px;
  border-bottom: 1px solid color-mix(in srgb, var(--color-heading) 28%, transparent);
}

.profile-detail:last-child {
  padding-bottom: 0;
  border-bottom: 0;
}

.profile-detail span {
  color: var(--color-muted);
}

.profile-detail strong {
  color: var(--color-heading);
  text-align: right;
}

.profile-summary {
  align-content: start;
  padding-right: 26px;
  border-right: 1px solid var(--color-border);
}

.profile-summary h2,
.activity-column h2 {
  margin: 0;
  color: var(--color-heading);
  font-size: 1.1rem;
}

.profile-summary p {
  margin: 0;
  line-height: 1.55;
}

.contribution-heading {
  margin: 8px 0 -2px;
  font-size: 1.05rem;
}

.activity-column {
  min-width: 0;
}

.activity-column h2 {
  margin-bottom: 12px;
}

.contribution-list {
  display: grid;
  align-content: start;
  gap: 8px;
  max-height: min(52vh, 440px);
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 2px 8px 2px 2px;
  scrollbar-gutter: stable;
}

.contribution-list:focus-visible {
  outline: 2px solid var(--color-accent);
  outline-offset: 2px;
}

.contribution-card {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 14px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  background: var(--color-surface-raised);
  color: inherit;
  text-decoration: none;
  transition:
    transform 0.18s ease,
    border-color 0.18s ease,
    background 0.18s ease;
}

.contribution-card:hover {
  transform: translateY(-2px);
  border-color: var(--color-accent, #6b8de3);
  background: color-mix(in srgb, var(--color-heading) 3%, transparent);
}

.type-icon {
  width: 38px;
  height: 38px;
  flex: 0 0 38px;
  display: grid;
  place-items: center;
  border-radius: 12px;
  background: color-mix(in srgb, #55a782 15%, transparent);
  color: #55a782;
  font-size: 1.25rem;
}

.type-icon :deep(svg) {
  width: 17px;
  height: 17px;
}

.edit-icon {
  background: color-mix(in srgb, var(--color-moderation-edit) 10%, var(--color-surface));
  color: color-mix(in srgb, var(--color-moderation-edit) 82%, var(--color-heading));
}

.contribution-copy {
  display: grid;
  gap: 3px;
  flex: 1;
  min-width: 0;
}

.contribution-copy strong {
  color: var(--color-heading);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.contribution-label,
.date {
  font-size: 0.78rem;
  color: var(--color-text);
  opacity: 0.78;
}

.arrow {
  color: var(--color-text);
  opacity: 0.55;
}

.empty-card,
.state-card {
  display: grid;
  justify-items: center;
  gap: 8px;
  padding: 44px 24px;
  border: 1px solid var(--color-border, rgba(127, 145, 168, 0.2));
  border-radius: 20px;
  text-align: center;
}

.empty-card h3,
.state-card h1 {
  margin: 4px 0 0;
}

.empty-card p,
.state-card p {
  margin: 0;
  max-width: 420px;
}

.empty-icon {
  display: grid;
  place-items: center;
  width: 48px;
  height: 48px;
  border-radius: 16px;
  background: color-mix(in srgb, var(--color-heading) 7%, transparent);
  color: var(--color-accent, #6b8de3);
  font-size: 1.5rem;
}

@media (max-width: 720px) {
  .article-content {
    grid-template-columns: 1fr;
    gap: 20px;
    padding: 20px;
  }

  .profile-summary {
    gap: 8px;
    padding: 0 0 18px;
    border-right: 0;
    border-bottom: 1px solid var(--color-border);
  }

  .contribution-list {
    max-height: 52vh;
  }
}

@media (max-width: 600px) {
  .article-title {
    align-items: flex-start;
    flex-direction: column;
    gap: 16px;
    padding: 18px;
  }

  .article-title :deep(.profile-header-actions) {
    flex: 0 0 auto;
  }

  .article-title :deep(.profile-header-action) {
    width: 38px;
    height: 38px;
  }

  .contribution-total {
    grid-template-columns: minmax(78px, 0.7fr) minmax(0, 1.3fr);
    gap: 8px;
    min-height: 124px;
    padding: 10px;
  }

  .contribution-breakdown span {
    min-width: 0;
    padding: 8px 10px;
    font-size: 0.72rem;
  }

  .avatar {
    width: 58px;
    height: 58px;
    flex-basis: 58px;
  }

  .date {
    display: none;
  }
}
</style>
