<script setup>
import OrganizationEntry from '../components/organizations/OrganizationEntry.vue';
import LimitedDirectoryCard from '../components/directory/LimitedDirectoryCard.vue';
import SettingsSubcontainer from '../components/settings/SettingsSubcontainer.vue';
import SettingsSubcontainerTitle from '../components/settings/SettingsSubcontainerTitle.vue';
import SettingsSubcontainerParameter from '../components/settings/SettingsSubcontainerParameter.vue';
import Settingsbar from '../components/settings/Settingsbar.vue';
import { useDirectoryData } from '../composables/useDirectoryData.js';
import { animateDirectoryCardEnter, animateDirectoryCardLeave, positionLeavingDirectoryCard } from '../utils/directoryCardTransitions.js';

const { micronationsDirectory, organizationsDirectory } = useDirectoryData();
</script>

<template>
  <div class="animation-error-avoider">
    <section class="site-section site-section--flush">
      <Settingsbar :store-getter="'organizations'"
        :elements-directory="organizationsDirectory" @loaded-directory="loadPagedOrganizations"
        @updated-entry-width="updateOrganizationEntryWidth" @updated-fixed-height="updateFixedHeight"
        @updated-fixed-height-value="updateFixedHeightValue" @stage-scope-changed="updateStageScope" />
      <div id="organizationsList" class="organizations-list" ref="organizationsList"
        :class="{ 'fixed-height': fixedHeight }">
        <TransitionGroup :css="false" @before-leave="positionLeavingDirectoryCard"
          @enter="animateDirectoryCardEnter" @leave="animateDirectoryCardLeave">
          <template v-for="item in pagedOrganizationsDirectory" :key="item.id || item.name.main">
          <LimitedDirectoryCard v-if="item.limited" entry-type="organization" :entry="item" :width="organizationEntryWidth"
            :logo-height="organizationEntryWidth * 0.6" :profile-url="`/organizations/${encodeURIComponent(item.id || item.name.main)}`"
          />
          <OrganizationEntry v-else :width="organizationEntryWidth"
            :fixed-height="fixedHeight" :fixed-height-value="fixedHeightValue"
            :logo-height="organizationEntryWidth * 0.6" :micronations-directory="micronationsDirectory"
            :show-stage-navigation="stageScope === 'current'" :info="{
        id: item.id,
        historicalEntryOwnerId: item.historicalEntryOwnerId,
        historicalStageId: item.historicalStageId,
        name: {
          main: item.name.main,
          mainAlt: item.name.mainAlt,
        },
        logo: item.logo,
        motto: item.motto,
        languages: item.languages,
        foundationDate: item.foundationDate,
        contactInfo: item.contactInfo,
        websites: item.websites,
        author: item.author,
        periods: item.periods,
        historicalLineage: item.historicalLineage,
        creationDate: item.creationDate
      }" />
          </template>
        </TransitionGroup>
      </div>
    </section>

    <Transition name="opacity">
      <div class="go-to-top-button" v-show="!fixedHeight" @click="scrollToTop">⬆️</div>
    </Transition>
  </div>
</template>

<script>
export default {
  data() {
    return {
      pagedOrganizationsDirectory: [],
      organizationEntryWidth: 180,
      fixedHeight: false,
      fixedHeightValue: 400,
      stageScope: 'current'
    }
  },
  computed: {
  },
  components: {
    OrganizationEntry,
    LimitedDirectoryCard,
    SettingsSubcontainer,
    SettingsSubcontainerTitle,
    SettingsSubcontainerParameter,
    Settingsbar
  },
  methods: {
    updateOrganizationEntryWidth(payload) {
      this.organizationEntryWidth = payload;
    },
    updateFixedHeight(payload) {
      this.fixedHeight = payload;
    },
    updateFixedHeightValue(payload) {
      this.fixedHeightValue = payload;
    },
    updateStageScope(payload) {
      this.stageScope = payload;
    },
    loadPagedOrganizations(payload) {
      this.pagedOrganizationsDirectory = payload;
    },
    scrollToTop() {
      window.scrollTo(0, 0);
    }
  },
}
</script>

<style scoped>
.organizations-list {
  position: relative;
  display: flex;
  justify-content: left;
  flex-wrap: wrap;
  padding: 0 12px 9px 12px;
}

.organizations-list.fixed-height {
  max-height: calc(v-bind('fixedHeightValue') * 1px);
  overflow-y: auto;
}

</style>
