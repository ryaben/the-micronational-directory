<script setup>
import { checkIcon } from '../../utils/EntrySourceFunctions';
import EntrySource from '../directory/EntrySource.vue';
import MemberSource from '../directory/MemberSource.vue';
import ProfileArticleActions from '../profile/ProfileArticleActions.vue';
import ProfileArticleNavigation from '../profile/ProfileArticleNavigation.vue';
import ProfileDataCell from '../profile/ProfileDataCell.vue';
import HistoricalTimeline from '../profile/HistoricalTimeline.vue';
import UncertaintyToggle from '../settings/UncertaintyToggle.vue';
import store from '../../store';
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { buildStages, periodsOf } from '../../utils/historicalPeriods.js';

const props = defineProps({
    info: {
        type: Object,
        required: true,
        default: () => ({})
    },
    micronationsDirectory: {
        type: Array,
        required: false,
        default: store.getters.micronations
    },
    preview: {
        type: Boolean,
        default: false
    },
})

const viewingPeriod = ref(null);
const selectedPeriodKey = ref('current');
const route = useRoute();
const router = useRouter();
const articleInfo = computed(() => viewingPeriod.value || props.info);
const hasLineage = computed(() => periodsOf(props.info).length > 0);

function applyStageFromRoute() {
    if (props.preview) return;
    const queryValue = Array.isArray(route.query.stage) ? route.query.stage[0] : route.query.stage;
    if (queryValue == null || queryValue === '') {
        viewingPeriod.value = null;
        selectedPeriodKey.value = 'current';
        return;
    }

    const value = String(queryValue);
    const id = value.startsWith('id:') ? value.slice(3) : null;
    const indexValue = value.startsWith('index:')
        ? value.slice(6)
        : id === null && /^\d+$/.test(value)
            ? value
            : null;
    const stages = buildStages(props.info);
    const card = id !== null
        ? stages.flatMap((stage) => stage.cards).find((item) => String(item.period?.id || item.period?.ref || '') === id)
        : indexValue !== null
            ? stages.find((stage) => stage.stageIndex === Number(indexValue))?.cards?.[0]
            : stages.flatMap((stage) => stage.cards).find((item) => String(item.period?.id || item.period?.ref || '') === value);

    viewingPeriod.value = card?.resolved || null;
    selectedPeriodKey.value = card?.key || 'current';
}

function onPeriodSelect(payload) {
    viewingPeriod.value = payload?.isCurrent ? null : payload?.resolved || null;
    selectedPeriodKey.value = payload?.key || '';
    if (!props.preview) {
        const stage = payload?.isCurrent
            ? undefined
            : payload?.stageIndex != null
                ? `index:${payload.stageIndex}`
                : undefined;
        router.replace({ query: { ...route.query, stage } });
    }
}

function resetToCurrent() {
    onPeriodSelect({ isCurrent: true, key: 'current' });
}

watch(
    () => [props.info?.id, props.info?.periods, route.query.stage],
    applyStageFromRoute,
    { immediate: true, deep: true }
);
</script>

<template>
    <Transition mode="out-in">
        <div class="directory-article-container" :key="selectedPeriodKey">
            <div class="article-title">
                <div class="article-full-name">
                    <p class="article-text article-name">
                        <b>{{ articleInfo.name.main }}</b><UncertaintyToggle v-if="articleInfo.uncertain?.includes('name.main')" :active="true" disabled />&nbsp;({{ articleInfo.name.mainAlt }}<UncertaintyToggle v-if="articleInfo.uncertain?.includes('name.mainAlt')" :active="true" disabled />)
                    </p>
                </div>
                <ProfileArticleActions v-if="!preview" :title="articleInfo.name.main" :entry-id="articleInfo.id" entry-type="organizations" />
            </div>

            <div class="organization-article-content">
                <div class="organization-logo-panel">
                    <UncertaintyToggle v-if="articleInfo.uncertain?.includes('logo')" :active="true" disabled />
                    <img :src="articleInfo.logo" class="article-logo" alt="Logo">
                </div>

                <div class="organization-info-table">
                    <div class="organization-data-grid">
                    <div v-if="hasLineage" class="lineage-row">
                        <div class="lineage-label-cell">
                            <span class="organization-data-label lineage-label">{{ $t('directory.lineage') }}</span>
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
                                entry-type="organization"
                                :selected-key="selectedPeriodKey"
                                @select="onPeriodSelect"
                            />
                        </div>
                    </div>
                    <ProfileDataCell variant="organization">
                        <span class="organization-data-label">{{ $t('organization.motto') }}</span>
                        <span class="organization-data-value" v-if="articleInfo.motto !== ''"><span class="italicized">"{{ articleInfo.motto }}"</span><UncertaintyToggle v-if="articleInfo.uncertain?.includes('motto')" :active="true" disabled /></span>
                        <span class="organization-data-value" v-else>{{ $t('organization.noMotto') }}<UncertaintyToggle v-if="articleInfo.uncertain?.includes('motto')" :active="true" disabled /></span>
                    </ProfileDataCell>
                    <ProfileDataCell variant="organization">
                        <div class="data-labels">
                            <span class="organization-data-label">{{ $t('organization.foundation') }}</span>
                            <span v-if="articleInfo.dissolutionDate" class="organization-data-label">{{ $t('organization.dissolution') }}</span>
                        </div>
                        <div class="data-values">
                            <span class="organization-data-value">{{ cleanTimestamp(articleInfo.foundationDate) }}<UncertaintyToggle v-if="articleInfo.uncertain?.includes('foundationDate')" :active="true" disabled /></span>
                            <span v-if="articleInfo.dissolutionDate" class="organization-data-value">{{ cleanTimestamp(articleInfo.dissolutionDate) }}<UncertaintyToggle v-if="articleInfo.uncertain?.includes('dissolutionDate')" :active="true" disabled /></span>
                        </div>
                    </ProfileDataCell>
                    <ProfileDataCell variant="organization">
                        <span class="organization-data-label">{{ $t('organization.languages') }}</span>
                        <span class="organization-data-value"><span v-for="(language, i) in articleInfo.languages" :key="i">{{ language }}<span v-if="i !== articleInfo.languages.length - 1">, </span><span v-else>.</span></span><UncertaintyToggle v-if="articleInfo.uncertain?.includes('languages')" :active="true" disabled /></span>
                    </ProfileDataCell>
                    <ProfileDataCell variant="organization">
                        <span class="organization-data-label">{{ $t('organization.contact') }}</span>
                        <div class="organization-data-value">
                            <span v-if="!articleInfo.contactInfo.length">{{ $t('organization.na') }}</span>
                            <div v-else class="sources-container">
                                <EntrySource class="entry-source" v-for="(contact, i) in articleInfo.contactInfo" :key="i"
                                    :href="contact" :flag-source="articleInfo.logo" :size="46" :micronation-name="articleInfo.name.main"
                                    :icon="checkIcon(contact, articleInfo.name.main)" />
                            </div>
                            <UncertaintyToggle v-if="articleInfo.uncertain?.includes('contactInfo')" :active="true" disabled />
                        </div>
                    </ProfileDataCell>
                    <ProfileDataCell variant="organization">
                        <span class="organization-data-label">{{ $t('organization.sources') }}</span>
                        <div class="organization-data-value">
                            <div class="sources-container">
                                <EntrySource class="entry-source" v-for="(website, i) in articleInfo.websites" :key="i"
                                    :href="website" :flag-source="articleInfo.logo" :size="46" :micronation-name="articleInfo.name.main"
                                    :icon="checkIcon(website, articleInfo.name.main)" />
                            </div>
                            <UncertaintyToggle v-if="articleInfo.uncertain?.includes('websites')" :active="true" disabled />
                        </div>
                    </ProfileDataCell>
                    <ProfileDataCell variant="organization">
                        <span class="organization-data-label">{{ $t('organization.tryMore') }}</span>
                        <div class="organization-data-value">
                            <div class="sources-container">
                                <EntrySource class="entry-source" :flag-source="articleInfo.logo" :size="46"
                                    :micronation-name="articleInfo.name.main" :icon="'MicroWiki'"
                                    :href="'https://micronations.wiki/wiki/' + articleInfo.name.mainAlt" />
                            </div>
                        </div>
                    </ProfileDataCell>
                    </div>

                    <div class="organization-members-panel">
                        <div class="organization-members-heading">{{ $t('organization.members') }}</div>
                        <div v-if="getMembers.length" class="sources-container members">
                            <MemberSource class="member-source" v-for="(member, i) in getMembers" :key="i"
                                :href="'/directory/' + member.name.main" :flag-source="member.flag" :width="60"
                                :height="40" :micronation-name="member.name.main" :icon="'flag'" />
                        </div>
                        <div v-else class="organization-empty-members">{{ $t('organization.noMembers') }}</div>
                    </div>
                </div>
            </div>

            <ProfileArticleNavigation v-if="!preview" :route-base="'/organizations'" :previous="articleInfo.previous" :next="articleInfo.next"
                :author="articleInfo.author" :creation-date="articleInfo.creationDate" :edit-history="articleInfo.editHistory" />
        </div>
    </Transition>
</template>

<script>
import { formatDate } from '../../i18n.js'

export default {
    name: 'OrganizationArticle',
    components: {
        EntrySource, MemberSource
    },
    computed: {
        getMembers() {
            const that = this;
            return this.micronationsDirectory.filter(element => element.approved && Array.isArray(element.memberships) && element.memberships.some(membership => String(membership) === String(that.info.id)));
        }
    },
    methods: {
        cleanTimestamp(timestamp) {
            return formatDate(timestamp);
        },
    }
}
</script>

<style>
.directory-article-container {
    background: linear-gradient(135deg, var(--directory-entry-background-color) 0%, var(--color-background-mute) 100%);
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
    transition: background-color var(--transition-base) ease, border-color var(--transition-base) ease,
        color var(--transition-base) ease, transform var(--transition-base) ease;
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

.article-text.article-name {
    font-size: 20px;
    font-weight: 700;
    margin: 0;
    color: var(--color-text);
}

.article-text.article-alt-name {
    font-size: 18px;
    font-style: italic;
    color: var(--color-muted);
    margin: 0;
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

.article-text .underlined {
    color: var(--color-accent);
    font-weight: 600;
}

.organization-article-content {
    display: grid;
    grid-template-columns: minmax(180px, 0.65fr) minmax(0, 3fr);
    padding: 28px;
    gap: 24px;
}

.organization-logo-panel {
    display: flex;
    align-self: start;
    align-items: center;
    background: var(--color-surface-raised);
    border-radius: var(--radius-lg);
    padding: 20px;
    border: 1px solid var(--color-border);
}

.organization-info-table {
    display: grid;
    grid-template-columns: minmax(0, 1.5fr) minmax(280px, 1fr);
    align-self: start;
    min-width: 0;
    background: var(--color-surface-raised);
    border: 1px solid var(--color-border);
    border-radius: var(--radius-lg);
    overflow: hidden;
}

.organization-data-grid,
.organization-members-panel {
    min-width: 0;
}

.lineage-row {
    display: grid;
    grid-column: 1 / -1;
    grid-template-columns: max-content minmax(0, 1fr);
    align-items: center;
    gap: 16px;
    padding: 12px 16px;
    border-bottom: 1px solid var(--color-border);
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

.lineage-reset:hover {
    border-color: var(--color-accent);
    background: var(--navbar-tab-background-color-hover);
}

.data-labels,
.data-values {
    display: flex;
    min-width: 0;
    flex-direction: column;
    justify-content: center;
    gap: 4px;
}

.data-labels .organization-data-label {
    line-height: 1.5;
}

@media (max-width: 700px) {
    .lineage-row {
        grid-template-columns: minmax(0, 1fr);
        gap: 8px;
    }
}

.organization-members-heading {
    color: var(--color-accent);
    font-size: 16px;
    font-weight: 600;
}

.organization-members-heading {
    padding: 12px 16px;
    border-bottom: 1px solid var(--color-border);
}

.organization-members-panel .sources-container.members {
    max-height: 420px;
    padding: 14px;
}

.organization-members-panel {
    border-left: 1px solid var(--color-border);
}

.organization-empty-members {
    padding: 14px 16px;
    color: var(--color-text);
}

.article-logo {
    width: 100%;
    height: auto;
    max-height: 280px;
    object-fit: contain;
    border-radius: var(--radius-md);
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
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

.sources-container.members {
    max-height: 200px;
    overflow-y: auto;
    padding-right: 8px;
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
    transition: background-color var(--transition-base) ease, border-color var(--transition-base) ease,
        color var(--transition-base) ease, transform var(--transition-base) ease, box-shadow var(--transition-base) ease;
}

.profile-option:hover {
    background: var(--navbar-tab-background-color-hover);
    border-color: var(--color-accent);
    color: var(--color-accent);
    transform: translateY(-2px);
    box-shadow: var(--shadow-soft);
}

.profile-option-label {
    font-size: 15px;
    font-weight: 700;
}

.profile-option-name {
    max-width: 190px;
    overflow: hidden;
    font-size: 14px;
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
    transition: opacity 0.3s ease, transform 0.3s ease;
}

.v-enter-from,
.v-leave-to {
    opacity: 0;
    transform: translateY(10px);
}

@media (max-width: 1200px) {
    .organization-article-content {
        grid-template-columns: minmax(0, 1fr);
    }

    .organization-logo-panel {
        grid-column: 1 / -1;
        width: min(100%, 520px);
        justify-self: center;
    }
}

@media (max-width: 700px) {
    .organization-info-table {
        grid-template-columns: minmax(0, 1fr);
    }

    .article-title {
        flex-direction: column;
        align-items: flex-start;
        gap: 16px;
    }

    .organization-logo-panel {
        grid-column: auto;
        width: 100%;
        padding: 20px;
    }

    .organization-members-panel {
        border-left: 0;
        border-top: 1px solid var(--color-border);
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
