<template>
  <p class="lineage-rotate-hint">
    <span aria-hidden="true">↻</span>
    {{ $t('directory.rotateLineageDevice') }}
  </p>
</template>

<style scoped>
.lineage-rotate-hint {
  display: none;
}

@media (max-width: 720px) and (orientation: portrait) {
  .lineage-rotate-hint {
    display: flex;
    align-items: center;
    gap: 9px;
    margin: 12px 14px;
    padding: 10px 12px;
    border: 1px solid var(--color-border);
    border-radius: var(--radius-md);
    color: var(--color-muted);
    background: var(--color-background-soft);
    font-size: 13px;
    line-height: 1.4;
  }

  .lineage-rotate-hint span {
    color: var(--color-accent);
    font-size: 20px;
    line-height: 1;
  }
}
</style>
