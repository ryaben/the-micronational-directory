<script setup>
defineProps({
  label: { type: String, default: 'Loading' },
  size: { type: Number, default: 20 }
})
</script>

<template>
  <span class="loading-spinner-icon" role="status" :aria-label="label" :style="{ width: `${size}px`, height: `${size}px` }">
    <svg :width="size" :height="size" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
    </svg>
  </span>
</template>

<style scoped>
.loading-spinner-icon {
  display: inline-flex;
  flex: 0 0 auto;
  color: var(--color-accent);
}

svg {
  display: block;
  overflow: visible;
  animation: loading-spinner-rotate 800ms linear infinite;
}

circle {
  fill: none;
  stroke: currentColor;
  stroke-width: 3;
  stroke-linecap: round;
  stroke-dasharray: 42 16;
}

@keyframes loading-spinner-rotate {
  to { transform: rotate(360deg); }
}
</style>
