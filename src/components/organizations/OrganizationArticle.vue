<script setup>
import { checkIcon } from '../../utils/EntrySourceFunctions';
import EntrySource from '../directory/EntrySource.vue';
import MemberSource from '../directory/MemberSource.vue';
import ProfileArticleActions from '../profile/ProfileArticleActions.vue';
import ProfileArticleNavigation from '../profile/ProfileArticleNavigation.vue';
import ProfileDataCell from '../profile/ProfileDataCell.vue';
import HistoricalLineageModal from '../profile/HistoricalLineageModal.vue';
import UncertaintyToggle from '../settings/UncertaintyToggle.vue';
import store from '../../store';
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { buildStages, expandConnectedHistoricalLineage } from '../../utils/historicalPeriods.js';
import { navigateToHistoricalStage } from '../../utils/historicalStageNavigation.js';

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
    organizationsDirectory: {
        type: Array,
        required: false,
        default: store.getters.organizations
    },
    preview: {
        type: Boolean,
        default: false
    },
})

const viewingPeriod = ref(null);
const lineageModalOpen = ref(false);
const selectedPeriodKey = ref('current');
const route = useRoute();
const router = useRouter();
const articleInfo = computed(() => viewingPeriod.value || props.info);
const lineageDirectories = computed(() => ({
    micronations: props.micronationsDirectory,
    organizations: props.organizationsDirectory
}));
const lineageEntry = computed(() => expandConnectedHistoricalLineage(props.info, lineageDirectories.value));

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
    const stages = buildStages(lineageEntry.value, lineageDirectories.value);
    const card = id !== null
        ? stages.flatMap((stage) => stage.cards).find((item) => String(item.lineageId || item.period?.id || item.period?.ref || '') === id)
        : indexValue !== null
            ? stages.find((stage) => stage.stageIndex === Number(indexValue))?.cards?.[0]
            : stages.flatMap((stage) => stage.cards).find((item) => String(item.lineageId || item.period?.id || item.period?.ref || '') === value);

    viewingPeriod.value = card?.resolved || null;
    selectedPeriodKey.value = card?.key || 'current';
    if (card) {
        navigateToHistoricalStage({
            router, route, entry: props.info, resolvedEntry: card.resolved,
            stageId: card.lineageId || card.period?.id || card.period?.ref,
            stageIndex: card.stageIndex, isCurrent: card.key === 'current',
            directories: lineageDirectories.value, routeName: 'OrganizationProfile',
            routeParam: 'organizationName', preview: props.preview
        });
    }
}

function onPeriodSelect(payload) {
    viewingPeriod.value = payload?.isCurrent ? null : payload?.resolved || null;
    selectedPeriodKey.value = payload?.key || '';
    if (!props.preview) {
        const stage = payload?.isCurrent
            ? undefined
            : payload?.stageId
                ? `id:${payload.stageId}`
                : payload?.stageIndex != null
                ? `index:${payload.stageIndex}`
                : undefined;
        navigateToHistoricalStage({
            router, route, entry: props.info, resolvedEntry: payload?.resolved,
            stageId: payload?.stageId, stageIndex: payload?.stageIndex,
            isCurrent: payload?.isCurrent, directories: lineageDirectories.value,
            routeName: 'OrganizationProfile', routeParam: 'organizationName', preview: props.preview
        });
    }
    lineageModalOpen.value = false;
}

function resetToCurrent() {
    onPeriodSelect({ isCurrent: true, key: 'current' });
}

watch(
    () => [props.info?.id, props.info?.periods, props.info?.historicalLineage, route.query.stage],
    applyStageFromRoute,
    { immediate: true, deep: true }
);

watch(
    () => [props.micronationsDirectory, props.organizationsDirectory],
    applyStageFromRoute
);
</script>

<template>
    <Transition mode="out-in">
        <div class="directory-article-container" :key="`${info.id}-${selectedPeriodKey}`">
            <div class="article-title">
                <div class="article-full-name">
                    <p class="article-text article-name">
                        <b>{{ articleInfo.name.main }}</b><UncertaintyToggle v-if="articleInfo.uncertain?.includes('name.main')" :active="true" disabled /><template v-if="articleInfo.name.mainAlt?.trim()">&nbsp;({{ articleInfo.name.mainAlt }}<UncertaintyToggle v-if="articleInfo.uncertain?.includes('name.mainAlt')" :active="true" disabled />)</template>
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
                    <div class="lineage-row">
                        <div class="lineage-label-cell">
                            <span class="organization-data-label lineage-label">{{ $t('directory.lineage') }}</span>
                        </div>
                        <button type="button" class="lineage-map-button" @click="lineageModalOpen = true">
                            {{ $t('directory.seeLineageMap') }}
                        </button>
                    </div>
                    <ProfileDataCell variant="organization">
                        <span class="organization-data-label">{{ $t('organization.motto') }}</span>
                        <span class="organization-data-value" v-if="articleInfo.motto !== ''"><span class="italicized">"{{ articleInfo.motto }}"</span><UncertaintyToggle v-if="articleInfo.uncertain?.includes('motto')" :active="true" disabled /></span>
                        <span class="organization-data-value" v-else>—<UncertaintyToggle v-if="articleInfo.uncertain?.includes('motto')" :active="true" disabled /></span>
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
                            <span v-if="!articleInfo.contactInfo.length">—</span>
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
                            <span v-if="!articleInfo.websites?.length">—</span>
                            <div v-else class="sources-container">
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
                                :href="member.href" :flag-source="member.flag" :width="60"
                                :height="40" :micronation-name="member.name" :icon="'flag'" />
                        </div>
                        <div v-else class="organization-empty-members">—</div>
                    </div>
                </div>
            </div>

            <ProfileArticleNavigation v-if="!preview" :route-base="'/organizations'" :previous="articleInfo.previous" :next="articleInfo.next"
                :author="articleInfo.author" :creation-date="articleInfo.creationDate" :edit-history="articleInfo.editHistory" />
        </div>
    </Transition>
    <HistoricalLineageModal
        v-model:open="lineageModalOpen"
        :entry="lineageEntry"
        :micronations-directory="micronationsDirectory"
        :organizations-directory="organizationsDirectory"
        entry-type="organization"
        :selected-key="selectedPeriodKey"
        :show-back-to-present="Boolean(viewingPeriod)"
        @select="onPeriodSelect"
        @reset-to-current="resetToCurrent"
    />
</template>

<script>
import { formatDate } from '../../i18n.js'
import {
    isPeriodRef,
    periodDisplayName,
    periodImage,
    resolvePeriod
} from '../../utils/historicalPeriods.js'

export default {
    name: 'OrganizationArticle',
    components: {
        EntrySource, MemberSource
    },
    computed: {
        getMembers() {
            const orgId = String(this.info?.id || '')
            if (!orgId) return []
            const directories = {
                micronations: this.micronationsDirectory || [],
                organizations: this.organizationsDirectory || []
            }
            const members = []
            const seenEntries = new Set()
            const seenStageIds = new Set()
            const union = (...lists) => {
                const out = []
                for (const list of lists) {
                    if (!Array.isArray(list)) continue
                    for (const item of list) {
                        if (!out.some((existing) => String(existing) === String(item))) out.push(item)
                    }
                }
                return out
            }
            const isMember = (memberships) =>
                Array.isArray(memberships) && memberships.some((item) => String(item) === orgId)
            const pushMember = ({ key, name, image, href }) => {
                if (seenEntries.has(key)) return
                seenEntries.add(key)
                members.push({ name, flag: image || '', href })
            }
            for (const entry of this.micronationsDirectory || []) {
                const stages = entry?.historicalLineage?.stages
                if (!Array.isArray(stages) || !stages.length) {
                    if (isMember(entry?.memberships)) {
                        pushMember({
                            key: `${entry?.id || ''}:current`,
                            name: periodDisplayName({ name: entry?.name }) || entry?.name?.main || '',
                            image: entry?.flag || '',
                            href: `/directory/${entry?.name?.main || ''}`
                        })
                    }
                    continue
                }
                const currentId = String(entry.historicalLineage.currentId || '')
                const entryHref = `/directory/${entry?.name?.main || ''}`
                let currentCovered = false
                stages.forEach((stage, stageIndex) => {
                    const stageId = String(stage?.id || stage?.period?.id || `historical-${stageIndex}`)
                    const period = stage?.period || {}
                    const occurrences = Array.isArray(stage?.occurrences) ? stage.occurrences : []
                    // Occurrences are eras of the same stage identity: they never
                    // get their own member entry, their memberships fold into the
                    // stage's. A stage is "current" when it (or one of its
                    // occurrences) is the lineage's currentId.
                    const stageIsCurrent =
                        [stage?.id, period?.id].some(
                            (value) => value != null && String(value) === currentId
                        ) ||
                        occurrences.some((occurrence) => String(occurrence?.id || '') === currentId)
                    if (stageIsCurrent) currentCovered = true
                    const resolvedStage = !stageIsCurrent && isPeriodRef(period)
                        ? resolvePeriod(entry, period, directories)
                        : null
                    const baseMemberships = stageIsCurrent
                        ? entry.memberships
                        : isPeriodRef(period)
                            ? resolvedStage?.memberships
                            : period.memberships
                    const memberships = union(
                        baseMemberships,
                        ...occurrences.map((occurrence) => occurrence?.memberships)
                    )
                    if (!isMember(memberships)) return
                    // Shared stages collapse to a single member entry across
                    // the whole directory: when a micronation splits, successor
                    // entries keep the pre-split stages as period refs pointing
                    // at the original stage ids, so any shared identity dedupes.
                    const identities = [stage?.id, period?.id, period?.ref]
                        .filter((value) => value != null && String(value).trim() !== '')
                        .map(String)
                    if (identities.some((id) => seenStageIds.has(id))) return
                    identities.forEach((id) => seenStageIds.add(id))
                    pushMember({
                        key: `${entry?.id || ''}:${stageId}`,
                        name: stageIsCurrent
                            ? periodDisplayName({ name: entry?.name }) || entry?.name?.main || ''
                            : isPeriodRef(period)
                                ? periodDisplayName({ name: resolvedStage?.name }) || '—'
                                : periodDisplayName(period),
                        image: periodImage(period) || resolvedStage?.flag || resolvedStage?.logo || entry?.flag || entry?.logo || '',
                        href: stageIsCurrent ? entryHref : `${entryHref}?stage=id:${stageId}`
                    })
                })
                if (currentId && !currentCovered && isMember(entry?.memberships)) {
                    pushMember({
                        key: `${entry?.id || ''}:current`,
                        name: periodDisplayName({ name: entry?.name }) || entry?.name?.main || '',
                        image: entry?.flag || '',
                        href: entryHref
                    })
                }
            }
            return members
        }
    },
    methods: {
        cleanTimestamp(timestamp) {
            return formatDate(timestamp);
        },
    }
}
</script>

<style src="../../styles/components/OrganizationArticle.css"></style>
