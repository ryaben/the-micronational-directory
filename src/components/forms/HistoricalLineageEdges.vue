<script setup>
import { computed, ref, useAttrs } from 'vue'
import {
  DEFAULT_HISTORICAL_LINEAGE_RELATION,
  HISTORICAL_LINEAGE_RELATIONS,
  HISTORICAL_LINEAGE_RELATIONS_BY_TYPE
} from '../../constants/historicalLineage.js'
import CancelIcon from '../icons/CancelIcon.vue'

const props = defineProps({
  edges: { type: Array, default: () => [] },
  present: { type: Array, default: () => [] },
  ends: { type: Array, default: () => [] },
  containers: { type: Array, default: () => [] },
  foreground: { type: Boolean, default: false },
  width: { type: Number, required: true },
  height: { type: Number, required: true }
})
defineOptions({ inheritAttrs: false })
const attrs = useAttrs()

const renderedEdges = computed(() =>
  props.edges.map((edge) => ({
    ...edge,
    relationConfig:
      HISTORICAL_LINEAGE_RELATIONS_BY_TYPE[edge.relation] || DEFAULT_HISTORICAL_LINEAGE_RELATION
  }))
)

const guidedEdges = computed(() => renderedEdges.value.filter((edge) => edge.guideX != null))

const linkTip = ref(null)
// Teleported overlays must live inside the fullscreen element: the browser
// top layer hides anything teleported to body while fullscreen is active.
const linkTipTeleportTarget = ref('body')
const TIP_WIDTH = 280

function showLinkTip(event, label) {
  if (!label) return
  linkTipTeleportTarget.value = document.fullscreenElement || 'body'
  moveLinkTip(event, label)
}

function moveLinkTip(event, label = linkTip.value?.label) {
  if (!label) return
  const x = event.clientX
  const y = event.clientY
  linkTip.value = {
    label,
    left: Math.min(x + 14, window.innerWidth - TIP_WIDTH - 8),
    top: y + 18 > window.innerHeight - 44 ? y - 46 : y + 18
  }
}

function hideLinkTip() {
  linkTip.value = null
}
</script>

<template>
  <svg
    v-bind="attrs"
    class="lineage-edges"
    :class="{ 'is-foreground': foreground }"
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
    <g v-if="containers.length" class="lineage-containers">
      <g
        v-for="container in containers"
        :key="container.key"
        class="lineage-container"
      >
        <path
          class="lineage-container-shape"
          :d="container.d"
          :style="{ '--container-color': container.color }"
        />
      </g>
    </g>
    <g v-if="present.length" class="lineage-present-links">
      <path
        v-for="link in present"
        :key="link.id"
        :d="link.d"
        :stroke="DEFAULT_HISTORICAL_LINEAGE_RELATION.color"
        :stroke-width="DEFAULT_HISTORICAL_LINEAGE_RELATION.strokeWidth"
        :marker-end="`url(#lineage-arrow-${DEFAULT_HISTORICAL_LINEAGE_RELATION.type})`"
      />
    </g>
    <g v-if="ends.length" class="lineage-end-links">
      <g v-for="end in ends" :key="end.id">
        <path
          :d="end.d"
          :stroke="DEFAULT_HISTORICAL_LINEAGE_RELATION.color"
          :stroke-width="DEFAULT_HISTORICAL_LINEAGE_RELATION.strokeWidth"
        />
        <CancelIcon
          class="lineage-end-mark"
          :x="end.x - 10"
          :y="end.y - 10"
          width="20"
          height="20"
        />
      </g>
    </g>
    <g v-if="guidedEdges.length" class="lineage-edge-guides">
      <g v-for="edge in guidedEdges" :key="`${edge.id}-guide`">
                <line
          v-if="edge.label"
          class="lineage-guide-hit"
          :x1="edge.guideX"
          :x2="edge.guideX"
          y1="-10000"
          :y2="height + 10000"
          stroke="transparent"
          stroke-width="14"
          vector-effect="non-scaling-stroke"
          @mouseenter="showLinkTip($event, edge.label)"
          @mousemove="moveLinkTip($event)"
          @mouseleave="hideLinkTip"
        />
      </g>
    </g>
    <g
      v-for="edge in renderedEdges"
      :key="edge.id"
      class="lineage-edge"
      :class="{ 'is-labeled': edge.label }"
      @mouseenter="showLinkTip($event, edge.label)"
      @mousemove="moveLinkTip($event)"
      @mouseleave="hideLinkTip"
    >
      <title v-if="!edge.label">{{ $t(edge.relationConfig.translationKey) }}</title>
      <path
        :d="edge.d"
        :stroke="edge.relationConfig.color"
        :stroke-width="edge.relationConfig.strokeWidth"
        :stroke-dasharray="edge.relationConfig.dashArray || undefined"
        fill="none"
        stroke-linecap="round"
        :marker-end="edge.showArrow === false ? undefined : `url(#lineage-arrow-${edge.relationConfig.type})`"
      />
    </g>
  </svg>
  <Teleport :to="linkTipTeleportTarget">
    <div
      v-if="linkTip"
      class="lineage-link-tooltip"
      :style="{ left: `${linkTip.left}px`, top: `${linkTip.top}px` }"
    >
      {{ linkTip.label }}
    </div>
  </Teleport>
</template>

<style scoped src="../../styles/components/HistoricalLineageEdges.css"></style>
