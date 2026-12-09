<template>
  <div class="entry-guidelines-content">
    <p class="guidelines-resource">
      {{ $t('newEntry.resourceIntro') }}
      <a href="https://docs.google.com/spreadsheets/d/1jwekLc1EpbVfznTbMrqiM8KUJW_ra3vywcMpiLTJrEs/edit?usp=sharing" target="_blank" rel="noopener noreferrer">{{ $t('newEntry.resourceLink') }}</a>.
    </p>
    <div class="guidelines-content guidelines-list" v-html="$t('newEntry.content')"></div>
  </div>
</template>

<style scoped>
.guidelines-resource { padding: 13px 16px; border: 1px solid var(--color-border); border-radius: var(--radius-lg); background: color-mix(in srgb, var(--color-background-soft) 72%, transparent); }
.guidelines-content :deep(p) { margin: 16px 0; line-height: 1.65; }
.guidelines-content :deep(ul) { display: grid; gap: 0; margin: 14px 0 18px; padding: 0; list-style: none; counter-reset: guidelines; }
.guidelines-content :deep(li) { position: relative; padding: 12px 10px 12px 38px; border-bottom: 1px solid var(--color-border); line-height: 1.65; counter-increment: guidelines; }
.guidelines-content :deep(li:last-child) { border-bottom: 0; }
.guidelines-content :deep(li::before) { position: absolute; top: 13px; left: 2px; display: grid; width: 23px; height: 23px; place-items: center; border-radius: 50%; background: color-mix(in srgb, var(--color-accent) 13%, var(--color-surface)); color: var(--color-accent); content: counter(guidelines); font-size: .75rem; font-weight: 750; }
.guidelines-content :deep(p:last-child) { margin-bottom: 0; color: var(--color-muted); }
@media (max-width: 600px) { .guidelines-content :deep(li) { padding-right: 0; } }
</style>
