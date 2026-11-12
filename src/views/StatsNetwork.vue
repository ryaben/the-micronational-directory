<script setup>
import { useDirectoryData } from '../composables/useDirectoryData.js'
import DiplomaticNetworkComparison from '../components/stats/DiplomaticNetworkComparison.vue'

defineOptions({ name: 'StatsNetwork' })

const { micronationsApprovedDirectory, organizationsApprovedDirectory } = useDirectoryData()
</script>

<template>
  <section class="site-section network-page">
    <header class="network-heading">
      <h1>{{ $t('stats.networkTitle') }}</h1>
      <p>{{ $t('stats.networkIntro') }}</p>
    </header>
    <DiplomaticNetworkComparison
      :organizations="organizationsApprovedDirectory"
      :micronations="micronationsApprovedDirectory"
    />
  </section>
</template>

<style scoped>
.network-page {
  display: flex;
  flex-direction: column;
  gap: 18px;
  min-width: 0;
}
.network-heading {
  display: flex;
  align-items: center;
  flex-direction: column;
  gap: 7px;
  text-align: center;
}
.network-heading h1 {
  margin: 0;
}
.network-heading p {
  margin: 0;
  color: var(--color-muted);
}
.back-link {
  color: var(--color-link);
  font-size: 13px;
  text-decoration: none;
}
.back-link:hover {
  text-decoration: underline;
}
</style>
