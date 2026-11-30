<script setup>
import { computed } from 'vue'
import {
  DEFAULT_HISTORICAL_LINEAGE_RELATION,
  HISTORICAL_LINEAGE_RELATIONS,
  HISTORICAL_LINEAGE_RELATIONS_BY_TYPE
} from '../../constants/historicalLineage.js'

const props = defineProps({
  edges: { type: Array, default: () => [] },
  width: { type: Number, required: true },
  height: { type: Number, required: true }
})

const renderedEdges = computed(() =>
  props.edges.map((edge) => ({
    ...edge,
    relationConfig:
      HISTORICAL_LINEAGE_RELATIONS_BY_TYPE[edge.relation] || DEFAULT_HISTORICAL_LINEAGE_RELATION
  }))
)
</script>

<template>
  <svg
    class="lineage-edges"
    :viewBox="`0 0 ${width} ${height}`"
    aria-hidden="true"
  >
    <defs>
      <marker
        v-for="relation in HISTORICAL_LINEAGE_RELATIONS"
        :id="`lineage-arrow-${relation.type}`"
        :key="relation.type"
        markerWidth="9"
        markerHeight="9"
        refX="9"
        refY="4.5"
        orient="auto"
        markerUnits="userSpaceOnUse"
      >
        <path d="M0,0 L9,4.5 L0,9 z" :fill="relation.color" />
      </marker>
    </defs>
    <g
      v-for="edge in renderedEdges"
      :key="edge.id"
      class="lineage-edge"
    >
      <title>{{ $t(edge.relationConfig.translationKey) }}</title>
      <path
        :d="edge.d"
        :stroke="edge.relationConfig.color"
        :stroke-width="edge.relationConfig.strokeWidth"
        :stroke-dasharray="edge.relationConfig.dashArray || undefined"
        fill="none"
        stroke-linecap="round"
        :marker-end="`url(#lineage-arrow-${edge.relationConfig.type})`"
      />
    </g>
  </svg>
</template>

<style scoped src="../../styles/components/HistoricalLineageEdges.css"></style>
