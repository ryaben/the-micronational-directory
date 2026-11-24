<script setup>
defineProps({
  worldWidth: { type: Number, required: true },
  worldHeight: { type: Number, required: true },
  comparisons: { type: Array, default: () => [] },
  organizationPositions: { type: Object, default: () => ({}) },
  comparisonPositions: { type: Object, default: () => ({}) },
  cardWidth: { type: Number, required: true }
})
</script>

<template>
  <svg
    class="connection-lines"
    :viewBox="`0 0 ${worldWidth} ${worldHeight}`"
    aria-hidden="true"
  >
    <g v-for="comparison in comparisons" :key="`links-${comparison.id}`">
      <line
        v-for="id in comparison.ids"
        :key="id"
        :x1="organizationPositions[id].x + cardWidth"
        :y1="organizationPositions[id].y + 60"
        :x2="comparisonPositions[comparison.id].x"
        :y2="comparisonPositions[comparison.id].y + 48"
      />
    </g>
  </svg>
</template>

<style scoped>
.connection-lines {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  overflow: visible;
  pointer-events: none;
}

.connection-lines line {
  stroke: var(--color-accent);
  stroke-width: 2;
  stroke-dasharray: 7 5;
  opacity: 0.72;
}
</style>
