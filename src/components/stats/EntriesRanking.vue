<script setup>
import { ref, watch } from 'vue';
import store from '../../store';
import LoadingSpinner from '../icons/LoadingSpinner.vue';
import ContributorRankingItem from './ContributorRankingItem.vue';

const usersLoading = ref(false);
const DIRECTORY_TEAM_UID_FOR_LOOKUP = '5JLhb5qx24e7oCXjDZfa9Qj3Au83';

const props = defineProps({
    titleKey: {
        type: String,
        required: false,
        default: "ranking.entries"
    },
    title: {
        type: String,
        required: false,
        default: ""
    },
    directory: {
        type: String,
        required: false,
        default: "micronations"
    },
    currentUserId: {
        type: String,
        required: false,
        default: ""
    },
    tmdEntry: {
        type: Boolean,
        required: false,
        default: false
    },
    startTimestamp: {
        type: Number,
        required: false,
        default: 653067132
    },
    endTimestamp: {
        type: Number,
        required: false,
        default: 7280033532
    },
    micronationsApprovedDirectory: {
        type: Array,
        required: false,
        default: store.getters.micronations
    },
    organizationsApprovedDirectory: {
        type: Array,
        required: false,
        default: store.getters.organizations
    }
});

watch(
    () => [
        props.directory,
        props.directory === 'organizations'
            ? props.organizationsApprovedDirectory
            : props.micronationsApprovedDirectory
    ],
    async ([directory, entries]) => {
        const authorIds = [...new Set(entries
            .map((entry) => typeof entry.author === 'string' ? entry.author : entry.author?.uid || entry.author?.id)
            .filter((id) => id && id !== DIRECTORY_TEAM_UID_FOR_LOOKUP))];
        if (!authorIds.length) return;

        usersLoading.value = true;
        try {
            await store.dispatch('getUsers', authorIds);
        } catch (error) {
            console.error(`Unable to load ${directory} contributor names:`, error);
        } finally {
            usersLoading.value = false;
        }
    },
    { immediate: true }
);
</script>

<template>
    <div class="stats-container">
        <h2 class="container-title">{{ title || $t(titleKey) }}</h2>
        <div v-if="usersLoading" class="ranking-loading" role="status" aria-live="polite">
            <LoadingSpinner :label="$t('ranking.loadingContributors')" />
            <span>{{ $t('ranking.loadingContributors') }}</span>
        </div>
        <template v-else>
            <div v-if="tmdEntry" class="contributor-entry interactive-card interactive-card--subtle special">
                <p class="contributor-name">The Micronational Directory Team</p>
                <p class="contributor-contributions">{{ TMDContributions }}&nbsp;({{ TMDContributionsPercentage }}%)</p>
            </div>
            <div class="scrollable-container contributors-ranking">
                <ContributorRankingItem v-for="(contributor, i) in contributorsList.filter(contrib => contrib.contributions > 0)"
                    :key="contributor.id" :contributor="contributor" :rank="i + 1"
                    :current-user="contributor.id === currentUserId"
                    :class="{ 'rank-gold': i === 0, 'rank-silver': i === 1, 'rank-bronze': i === 2 }" />
            </div>
        </template>
    </div>
</template>

<script>
const DIRECTORY_TEAM_UID = '5JLhb5qx24e7oCXjDZfa9Qj3Au83';

export default {
    name: 'EntriesRanking',
    data() {
        return {
            contest: {}
        }
    },
    computed: {
        contributorsList() {
            return this.listContributors(this[`${this.directory}ApprovedDirectory`]);
        },
        TMDContributions() {
            const directory = this[`${this.directory}ApprovedDirectory`];
            const start = new Date(this.startTimestamp * 1000);
            const end = new Date(this.endTimestamp * 1000);
            return this.countContributions(directory, DIRECTORY_TEAM_UID, start, end);
        },
        TMDContributionsPercentage() {
            return ((this.TMDContributions * 100) / this[`${this.directory}ApprovedDirectory`].length).toFixed(2);
        },

    },
    methods: {
        listContributors(array) {
            let contributors = [];
            const startDate = new Date(this.startTimestamp * 1000);
            const endDate = new Date(this.endTimestamp * 1000);
            const that = this;

            array.forEach(function (element) {
                const authorId = typeof element.author === 'string' ? element.author : element.author?.uid || element.author?.id;
                if (authorId && !contributors.some(el => el.id === authorId)) {
                    if (authorId === DIRECTORY_TEAM_UID) return;
                    const author = store.getters.users.find((item) => item.id === authorId);
                    contributors.push({
                        id: authorId,
                        name: author?.displayName || author?.name || authorId,
                        photoURL: author?.photoURL || '',
                        contributions: that.countContributions(array, authorId, startDate, endDate)
                    });
                }
            });

            contributors.sort(function (a, b) {
                return b.contributions - a.contributions;
            });

            return contributors;
        },
        countContributions(array, value, startDate, endDate) {
            let count = 0;

            array.forEach(element => {
                const creationDate = new Date(element.creationDate._seconds * 1000);

                const authorId = typeof element.author === 'string' ? element.author : element.author?.uid || element.author?.id;
                if (authorId === value) {
                    if (creationDate >= startDate && creationDate <= endDate) {
                        count += 1;
                    }
                }
            });

            return count;
        }
    },
}
</script>

<style scoped>
.stats-container {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    width: 100%;
    min-width: 0;
}

.container-title {
    color: var(--color-heading);
    text-align: left;
}

.ranking-loading {
    display: flex;
    min-height: 150px;
    align-items: center;
    justify-content: center;
    gap: 10px;
    color: var(--color-muted);
}

.contributors-ranking {
    display: flex;
    flex-direction: column;
    gap: 7px;
    min-height: 150px;
    padding: 7px;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg);
    background: var(--color-background-soft);
}

.contributor-entry.special {
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 52px;
    justify-content: space-between;
    width: 100%;
    margin: 0 0 9px;
    padding: 10px 13px;
    border: 1px solid;
    border-radius: var(--radius-md);
    border-color: color-mix(in srgb, var(--color-accent) 35%, var(--color-border));
    background: color-mix(in srgb, var(--color-accent) 10%, var(--color-surface));
    color: var(--color-text);
}

.contributor-entry.special .contributor-name {
    flex: 1; min-width: 0; margin: 0; color: inherit; font-size: 15px; font-weight: 650;
}

.contributor-entry.special .contributor-contributions {
    flex: 0 0 auto; min-width: 38px; margin: 0; padding: 4px 10px;
    border-radius: var(--radius-full); background: var(--color-background-mute);
    color: var(--color-heading); font-size: 15px; font-weight: 750; text-align: center;
}

.contributor-entry.special .contributor-name::after { content: none !important; }

.contributors-ranking :deep(.contributor-entry.rank-gold) { border-color: var(--gold-dark); background: linear-gradient(105deg, var(--gold) 0%, var(--gold-dark) 100%); color: #302700; }
.contributors-ranking :deep(.rank-gold .contributor-rank) { background: var(--gold); color: #332800; }
.contributors-ranking :deep(.rank-gold .contributor-contributions) { background: color-mix(in srgb, #302700 12%, transparent); color: #302700; }
.contributors-ranking :deep(.rank-gold .contributor-name::after) { content: "  🥇"; }
.contributors-ranking :deep(.contributor-entry.rank-silver) { border-color: var(--silver-dark); background: linear-gradient(105deg, var(--silver) 0%, var(--silver-dark) 100%); color: #202020; }
.contributors-ranking :deep(.rank-silver .contributor-rank) { background: var(--silver); color: #252525; }
.contributors-ranking :deep(.rank-silver .contributor-contributions) { background: color-mix(in srgb, #202020 12%, transparent); color: #202020; }
.contributors-ranking :deep(.rank-silver .contributor-name::after) { content: "  🥈"; }
.contributors-ranking :deep(.contributor-entry.rank-bronze) { border-color: var(--bronze-dark); background: linear-gradient(105deg, var(--bronze) 0%, var(--bronze-dark) 100%); color: #fff; }
.contributors-ranking :deep(.rank-bronze .contributor-rank) { background: var(--bronze); color: #fff; }
.contributors-ranking :deep(.rank-bronze .contributor-contributions) { background: color-mix(in srgb, #000 20%, transparent); color: #fff; }
.contributors-ranking :deep(.rank-bronze .contributor-name::after) { content: "  🥉"; }

@media (max-width: 500px) {
    .contributors-ranking { gap: 6px; padding: 6px; }
    .contributor-entry.special { gap: 8px; min-height: 48px; padding: 7px 9px; }
}
</style>
