<script setup>
import { computed, defineAsyncComponent } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import Sectionbar from '../components/navigation/Sectionbar.vue';
import LoadingSpinner from '../components/icons/LoadingSpinner.vue';
import store from '../store';
import { useDirectoryData } from '../composables/useDirectoryData.js';

const Moderation = defineAsyncComponent(() => import('./Moderation.vue'));
const MediaWikiReader = defineAsyncComponent(() => import('./MediaWikiReader.vue'));
const MicronationalMapReader = defineAsyncComponent(() => import('./MicronationalMapReader.vue'));
const SourceResearchConsole = defineAsyncComponent(() => import('../components/moderation/SourceResearchConsole.vue'));

const { userIsModerator } = useDirectoryData();
const authReady = computed(() => store.getters.authReady);

const route = useRoute();
const router = useRouter();
const sections = [
  { textKey: 'sectionTabs.submissions', target: 'submissions', display: true },
  { textKey: 'sectionTabs.sourceResearch', target: 'source-research', display: true },
  { textKey: 'sectionTabs.mediaWiki', target: 'mediawiki', display: true },
  { textKey: 'sectionTabs.googleMaps', target: 'google-maps', display: true }
];
const allowedSections = new Set(sections.map(section => section.target));
const selectedSection = computed(() => allowedSections.has(route.query.section) ? route.query.section : 'submissions');

function navigateToSection(target) {
  router.replace({
    name: 'ModerationHub',
    query: { ...route.query, section: target === 'submissions' ? undefined : target }
  });
}
</script>

<template>
  <div class="moderation-hub">
    <div v-if="!authReady" class="moderation-access-loading" role="status" aria-live="polite">
      <LoadingSpinner :label="$t('moderation.checkingAccess')" />
      <span>{{ $t('moderation.checkingAccess') }}</span>
    </div>
    <p v-else-if="!userIsModerator" class="moderation-access-denied">
      {{ $t('moderation.noAccess') }}
    </p>
    <Sectionbar v-else :sections="sections" :initial-selected-section="selectedSection"
      @section-change="navigateToSection">
      <template #submissions>
        <Moderation />
      </template>

      <template #mediawiki>
        <MediaWikiReader />
      </template>

      <template #google-maps>
        <MicronationalMapReader />
      </template>

      <template #source-research>
        <section class="site-section site-section--flush site-section--flat-top">
          <SourceResearchConsole />
        </section>
      </template>
    </Sectionbar>
  </div>
</template>

<script>
export default { name: 'ModerationHub' };
</script>

<style scoped>
.moderation-hub {
  min-width: 0;
}

.moderation-access-denied {
  margin: 20px;
  padding: 12px 16px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  color: var(--color-muted);
  background: var(--color-surface-raised);
  line-height: 1.5;
}

.moderation-access-loading {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  margin: 20px;
  padding: 16px;
  color: var(--color-muted);
}
</style>
