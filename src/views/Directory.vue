<script setup>
import DirectoryEntry from '../components/directory/DirectoryEntry.vue';
import LimitedDirectoryCard from '../components/directory/LimitedDirectoryCard.vue';
import SettingsSubcontainer from '../components/settings/SettingsSubcontainer.vue';
import SettingsSubcontainerTitle from '../components/settings/SettingsSubcontainerTitle.vue';
import SettingsSubcontainerParameter from '../components/settings/SettingsSubcontainerParameter.vue';
import Settingsbar from '../components/settings/Settingsbar.vue';
import { useDirectoryData } from '../composables/useDirectoryData.js';
import { animateDirectoryCardEnter, animateDirectoryCardLeave, positionLeavingDirectoryCard } from '../utils/directoryCardTransitions.js';

const { micronationsDirectory, supranationalMicronations, organizationsDirectory, visibleOrganizations } = useDirectoryData();
</script>

<template>
  <div class="animation-error-avoider">
    <section class="site-section site-section--flush">
      <div class="directory-container">
        <Settingsbar :store-getter="'micronations'"
          :elements-directory="micronationsDirectory" @loaded-directory="loadPagedMicronations"
          @view-mode-changed="updateViewMode" @updated-entry-width="updateEntryWidth"
          @updated-fixed-height="updateFixedHeight" @updated-fixed-height-value="updateFixedHeightValue"
          @stage-scope-changed="updateStageScope" />
        <div id="micronationsList" class="micronations-list" ref="micronationsList"
          :class="{ 'fixed-height': fixedHeight && viewMode !== 'collage' }">
          <TransitionGroup :css="false" @before-leave="positionLeavingDirectoryCard"
            @enter="animateDirectoryCardEnter" @leave="animateDirectoryCardLeave">
            <template v-for="item in pagedMicronationsDirectory" :key="item.id || item.name.main">
            <LimitedDirectoryCard v-if="item.limited" :entry="item" :width="entryWidth"
              :logo-height="entryWidth * 0.6" :profile-url="`/directory/${encodeURIComponent(item.id || item.name.main)}`"
              :view-mode="viewMode" />
            <DirectoryEntry v-else :width="entryWidth"
              :fixed-height="fixedHeight && viewMode !== 'collage'" :fixed-height-value="fixedHeightValue"
              :flag-height="entryWidth * 0.6" :view-mode="viewMode" :micronations-directory="micronationsDirectory"
              :show-stage-navigation="stageScope === 'current'"
              :organizations-directory="organizationsDirectory" :visible-organizations="visibleOrganizations"
              :supranational-micronations="supranationalMicronations" :info="{
          id: item.id,
          historicalEntryOwnerId: item.historicalEntryOwnerId,
          historicalStageId: item.historicalStageId,
          name: item.name,
          flag: item.flag,
          motto: item.motto,
          type: item.type,
          languages: item.languages,
          capital: item.capital,
          currency: item.currency,
          foundationDate: item.foundationDate,
          location: item.location,
          memberships: item.memberships,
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
      </div>
    </section>

    <Transition name="opacity">
      <div class="go-to-top-button" v-show="!fixedHeight" @click="scrollToTop">⬆️</div>
    </Transition>
  </div>
</template>

<script>
export default {
  data: () => {
    return {
      pagedMicronationsDirectory: [],
      entryWidth: 180,
      viewMode: 'micronations',
      fixedHeight: false,
      fixedHeightValue: 400,
      stageScope: 'current'
    };
  },
  components: {
    DirectoryEntry,
    SettingsSubcontainer,
    SettingsSubcontainerTitle,
    SettingsSubcontainerParameter,
    Settingsbar
  },
  computed: {
    cssStyles() {
      return {
        "--micronations-list-width": this.$refs.micronationsList.offsetWidth + "px"
      }
    }
  },
  methods: {
    changeViewMode(newValue) {
      this.viewMode = newValue;
    },
    loadPagedMicronations(payload) {
      this.pagedMicronationsDirectory = payload;
    },
    updateViewMode(payload) {
      this.viewMode = payload;
    },
    updateEntryWidth(payload) {
      this.entryWidth = payload;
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
    scrollToTop() {
      window.scrollTo(0, 0);
    }
  }
}
</script>

<style scoped>
.micronations-list {
  position: relative;
  display: flex;
  justify-content: left;
  flex-wrap: wrap;
  padding: 0 12px 9px 12px;
}

.micronations-list.fixed-height {
  max-height: calc(v-bind('fixedHeightValue') * 1px);
  overflow-y: scroll;
}

@media only screen and (max-width: 960px) {
  .directory-settings>div:not(div:last-of-type) {
    margin-bottom: 12px;
  }
}
</style>
