<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, onUpdated, ref, watch } from 'vue'
import HistoricalPeriodEditor from './HistoricalPeriodEditor.vue'
import HistoricalLineageStageCard from './HistoricalLineageStageCard.vue'
import HistoricalLineageEdges from './HistoricalLineageEdges.vue'
import MultiSelectDropdown from '../settings/MultiSelectDropdown.vue'
import ChevronDownIcon from '../icons/ChevronDownIcon.vue'
import { createFirestoreStyleId } from '../../utils/firestoreStyleId.js'
import { translate, useI18n } from '../../i18n.js'
import { useGraphCanvasNavigation } from '../../composables/useGraphCanvasNavigation.js'
import {
  findPeriodById,
  periodDisplayName,
  periodEnd,
  periodImage,
  periodStart
} from '../../utils/historicalPeriods.js'
import {
  SECONDS_PER_YEAR,
  monthTickSeconds,
  pickYearTickStep,
  yearTickSeconds
} from '../../utils/timelineScale.js'
import {
  DEFAULT_HISTORICAL_LINEAGE_RELATION,
  HISTORICAL_LINEAGE_EVENT_GUIDE_RELATIONS,
  HISTORICAL_LINEAGE_INNER_LINK_RELATIONS,
  HISTORICAL_LINEAGE_LAYOUT,
  HISTORICAL_LINEAGE_RELATIONS_BY_TYPE,
  HISTORICAL_PARENT_CONTAINER_COLORS
} from '../../constants/historicalLineage.js'
import { normalizeConstituentOfList } from '../../utils/constituentOf.js'
import { withConstituentGraphs, withParentGraphs } from '../../utils/constituentGraphs.js'
import {
  buildStateTabMap,
  dateSeconds,
  hasHistoricalLineagePath,
  layoutEndSeconds,
  layoutStartSeconds,
  roundedPolygonPath
} from '../../utils/historicalLineageLayout.js'

const props = defineProps({
  modelValue: { type: Object, required: true },
  currentStageId: { type: String, required: true },
  multiCurrent: { type: Boolean, default: false },
  selectedStageId: { type: String, default: '' },
  readOnly: { type: Boolean, default: false },
  expandedReadOnly: { type: Boolean, default: false },
  currentName: { type: String, default: '' },
  currentTitle: { type: String, default: '' },
  currentDate: { type: [Date, String, null], default: null },
  currentImage: { type: String, default: '' },
  currentEnhancedImage: { type: String, default: '' },
  showEnhancedImage: { type: Boolean, default: false },
  moderationEditor: { type: Boolean, default: false },
  currentStage: { type: Object, default: null },
  entryType: { type: String, default: 'micronation' },
  inheritedValues: { type: Object, default: () => ({}) },
  dark: { type: Boolean, default: true },
  micronationsDirectory: { type: Array, default: () => [] },
  organizationsDirectory: { type: Array, default: () => [] },
  reusableStages: { type: Array, default: () => [] },
  entryContext: { type: Object, default: null }
})
const emit = defineEmits([
  'update:modelValue',
  'update:current-stage',
  'update:current-enhanced-image',
  'set-current',
  'activate-tooltip',
  'current-image-change',
  'select-stage'
])

const graph = ref(props.modelValue)
const { locale } = useI18n()
const selectedId = ref(props.selectedStageId || props.currentStageId)
const pendingLink = ref(null)
const instructionsOpen = ref(false)
const instructionKeys = [
  'stageDefinition',
  'entryScope',
  'addConnectAndEdit',
  'relationshipTypes',
  'branchesAndPositioning',
  'importPromoteAndNavigate'
]
const resizeDrag = ref(null)
const viewport = ref(null)
const world = ref(null)
const { zoom, offset, draggingCanvas, startPan, movePan, endPan, zoomAt, wheelZoom } =
  useGraphCanvasNavigation({
    viewport,
    initialOffset: { x: 20, y: 20 },
    onZoom: updateEdges,
    getBounds: panBounds
  })
const edgePaths = ref([])
const presentPaths = ref([])
const endPaths = ref([])
const cardHeights = ref({})
const currentCardHeight = ref(0)
const cardWidth = computed(() => (props.readOnly ? 340 : 430))
let resizeObserver = null
let initialViewReady = false

const currentNode = computed(() => ({
  lineageId: props.currentStageId,
  current: true,
  nameMain: props.currentName || 'Etapa vigente',
  nameTitle: props.currentTitle,
  from: props.currentStage?.from ?? props.currentStage?.foundationDate ?? props.currentDate,
  to: props.currentStage?.to ?? props.currentStage?.dissolutionDate ?? null,
  dissolutionDate: props.currentStage?.to ?? props.currentStage?.dissolutionDate ?? null,
  flagUrl: props.currentImage
}))
const directories = computed(() => ({
  micronations: props.micronationsDirectory || [],
  organizations: props.organizationsDirectory || []
}))
const renderedGraph = computed(() => {
  if (props.readOnly || !props.entryContext) return graph.value
  const own = {
    nodes: graph.value.nodes,
    links: graph.value.links,
    currentStageId: String(props.currentStageId)
  }
  return withParentGraphs(
    withConstituentGraphs(own, props.entryContext, directories.value),
    props.entryContext,
    directories.value
  )
})
const effectiveNodes = computed(() => renderedGraph.value.nodes)
const effectiveLinks = computed(() => renderedGraph.value.links)
function isForeignStageNode(node) {
  return Boolean(node?.containerParent)
}
const displayNodes = computed(() =>
  effectiveNodes.value.map((node) => {
    if (!node.ref) return node
    const found = findPeriodById(node.ref, null, {
      micronations: props.micronationsDirectory,
      organizations: props.organizationsDirectory
    })
    const period = found?.period
    if (!period) return node
    return {
      ...node,
      nameMain: periodDisplayName(period),
      nameTitle: '',
      from: node.from ?? periodStart(period),
      to: node.to ?? periodEnd(period),
      flagUrl: node.flagUrl || periodImage(period) || found.owner?.flag || found.owner?.logo || ''
    }
  })
)
const insideContainerNodes = computed(() =>
  displayNodes.value.filter((node) => node.containerParent && node.containerInside)
)
const containerGroups = computed(() => {
  const groups = new Map()
  for (const node of insideContainerNodes.value) {
    const key = String(node.containerParent)
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(node)
  }
  return [...groups.entries()]
    .sort(([a], [b]) =>
      a === String(props.currentStageId)
        ? -1
        : b === String(props.currentStageId)
          ? 1
          : a.localeCompare(b)
    )
    .map(([parentId, members], index) => ({
      parentId,
      members,
      color: HISTORICAL_PARENT_CONTAINER_COLORS[index % HISTORICAL_PARENT_CONTAINER_COLORS.length]
    }))
})
const hasContainer = computed(() => containerGroups.value.length > 0)
const containerColorById = computed(() => {
  const map = new Map()
  for (const group of containerGroups.value) map.set(group.parentId, group.color)
  return map
})
const allNodes = computed(() => {
  const currentId = String(currentNode.value.lineageId)
  const nodes = displayNodes.value.map((node) =>
    String(node.lineageId) === currentId && !node.current
      ? { ...node, current: true }
      : node
  )
  const ids = new Set(nodes.map((node) => String(node.lineageId)))
  if (!ids.has(currentId)) nodes.push(currentNode.value)
  return nodes
})
const nodeById = computed(() => new Map(allNodes.value.map((node) => [node.lineageId, node])))
const selectedNode = computed(() => nodeById.value.get(selectedId.value) || currentNode.value)
const selectedHistoricalNode = computed(() => selectedNode.value)
const reusableStageOptions = computed(() => props.reusableStages)
const selectedReusableStageIds = computed(() => [
  ...new Set(graph.value.nodes.map((node) => node.reusableId || node.ref).filter(Boolean))
])
const lockedIds = computed(() => {
  const roots = new Set([
    props.currentStageId,
    ...effectiveNodes.value.filter((node) => node.current).map((node) => node.lineageId)
  ])
  const connected = new Set(roots)
  let frontier = new Set(roots)
  while (frontier.size) {
    const adjacent = effectiveLinks.value
      .filter((link) => frontier.has(link.to))
      .map((link) => link.from)
      .filter((id) => !connected.has(id))
    if (!adjacent.length) break
    adjacent.forEach((id) => connected.add(id))
    frontier = new Set(adjacent)
  }
  return connected
})

const layoutNodes = computed(() => {
  const nodes = displayNodes.value.filter(
    (node) =>
      !(node.containerParent && node.containerInside) &&
      (props.readOnly ||
        node.containerParent ||
        node.current ||
        String(node.lineageId) === String(props.currentStageId) ||
        layoutStartSeconds(node) != null)
  )
  if (!nodes.some((node) => String(node.lineageId) === String(props.currentStageId))) {
    nodes.push(currentNode.value)
  }
  return nodes
})

function isStagedNode(node) {
  return (
    props.readOnly ||
    node.containerParent ||
    node.current ||
    String(node.lineageId) === String(props.currentStageId) ||
    layoutStartSeconds(node) != null
  )
}

const mapNodes = computed(() => allNodes.value.filter(isStagedNode))
const unstagedNodes = computed(() =>
  props.readOnly ? [] : allNodes.value.filter((node) => !isStagedNode(node))
)

const timeAxis = computed(() => {
  const now = Math.floor(Date.now() / 1000)
  let min = Infinity
  let max = -Infinity
  let hasOpenEnded = false
  for (const node of allNodes.value) {
    const start = layoutStartSeconds(node)
    const end = layoutEndSeconds(node)
    if (start != null) min = Math.min(min, start)
    if (end != null) max = Math.max(max, end)
    else hasOpenEnded = true
  }
  if (!Number.isFinite(min)) min = now - 10 * SECONDS_PER_YEAR
  if (hasOpenEnded) max = Math.max(max, now)
  if (!Number.isFinite(max) || max <= min) max = min + 10 * SECONDS_PER_YEAR
  const span = max - min
  const pad = Math.max(span * 0.05, 20 * 24 * 60 * 60)
  const axisMin = min - span * 0.1
  const axisMax = max + pad
  const spanYears = (axisMax - axisMin) / SECONDS_PER_YEAR
  const pxPerYear = Math.max(140, 2400 / Math.max(spanYears, 0.5))
  const timeWidth = spanYears * pxPerYear
  const leftMargin = 60
  const worldWidth =
    leftMargin + timeWidth + cardWidth.value + (hasContainer.value ? cardWidth.value + 140 : 80)
  const xFor = (seconds) =>
    leftMargin + ((seconds - axisMin) / (axisMax - axisMin)) * timeWidth
  const secondsForX = (x) =>
    axisMin + ((x - leftMargin) / timeWidth) * (axisMax - axisMin)
  return {
    axisMin,
    axisMax,
    xFor,
    secondsForX,
    worldWidth,
    timeWidth,
    pxPerSecond: timeWidth / Math.max(axisMax - axisMin, 1),
    now,
    hasOpenEnded
  }
})

const laneIndexById = computed(() => {
  const axis = timeAxis.value
  const items = layoutNodes.value
    .map((node) => {
      const id = String(node.lineageId)
      const rawStart = layoutStartSeconds(node)
      const rawEnd = layoutEndSeconds(node)
      const start = rawStart ?? axis.axisMin
      const end = rawEnd == null ? axis.now : Math.max(rawEnd, start)
      return { node, id, start, end }
    })
    .sort((a, b) => a.start - b.start || a.end - b.end || a.id.localeCompare(b.id))
  const infoById = new Map(items.map((item) => [item.id, item]))
  const predecessorsById = new Map()
  for (const link of effectiveLinks.value) {
    const to = String(link.to)
    if (!predecessorsById.has(to)) predecessorsById.set(to, [])
    predecessorsById.get(to).push({
      id: String(link.from),
      relation: link.relation || 'continuity'
    })
  }
  const lanes = []
  const laneOf = new Map()
  const parentItem = hasContainer.value
    ? items.find((item) => item.id === String(props.currentStageId))
    : null
  const parentSpan = parentItem ? { start: parentItem.start, end: parentItem.end } : null
  const overlapsParent = (item) =>
    parentSpan != null && item.start < parentSpan.end && item.end > parentSpan.start
  for (const item of items) {
    if (parentItem && item.id === parentItem.id) continue
    const blockedTop = overlapsParent(item)
    const predecessors = predecessorsById.get(item.id) || []
    const splitOnly =
      predecessors.length > 0 && predecessors.every((pred) => pred.relation === 'split')
    let preferred = -1
    let bestEnd = -Infinity
    if (!splitOnly) {
      for (const pred of predecessors) {
        if (pred.relation === 'split') continue
        const predecessor = infoById.get(pred.id)
        const predecessorLane = predecessor ? laneOf.get(predecessor.id) : undefined
        if (predecessorLane == null || predecessor.end <= bestEnd) continue
        if (predecessorLane === 0 && blockedTop) continue
        bestEnd = predecessor.end
        preferred = predecessorLane
      }
    }
    const laneFits = (laneIndex) =>
      lanes[laneIndex].lastEnd <= item.start + HISTORICAL_LINEAGE_LAYOUT.laneSuccessionToleranceSeconds
    let lane =
      !splitOnly && preferred >= 0 && laneFits(preferred)
        ? preferred
        : lanes.findIndex(
            (entry, index) => laneFits(index) && !(index === 0 && blockedTop)
          )
    if (lane < 0 || splitOnly) {
      lane = lanes.length
      lanes.push({ lastEnd: -Infinity })
    }
    lanes[lane].lastEnd = Math.max(lanes[lane].lastEnd, item.end)
    laneOf.set(item.id, lane)
  }
  if (parentItem) {
    if (!lanes[0]) lanes.push({ lastEnd: -Infinity })
    laneOf.set(parentItem.id, 0)
  }
  return { laneOf, laneCount: lanes.length }
})

const worldWidth = computed(() => timeAxis.value.worldWidth)

const containerMetrics = computed(() => {
  if (!hasContainer.value) return null
  const cardOffset = Math.round((HISTORICAL_LINEAGE_LAYOUT.rowGap - 150) / 2)
  const parentTop = 30 + cardOffset
  const memberCount = insideContainerNodes.value.length
  const memberTop = parentTop + (currentCardHeight.value || 130) + HISTORICAL_LINEAGE_LAYOUT.containerMemberGap
  const containerBottom =
    memberTop + Math.max(0, memberCount - 1) * HISTORICAL_LINEAGE_LAYOUT.containerRowGap + 124 + 30
  return { parentTop, containerBottom, cardOffset }
})

const worldHeight = computed(() => {
  const axisStrip = 46
  const count = laneIndexById.value.laneCount
  const metrics = containerMetrics.value
  let base
  if (props.readOnly || metrics) {
    if (metrics) {
      const lastLaneTop =
        count > 1 ? metrics.containerBottom + 40 + (count - 2) * HISTORICAL_LINEAGE_LAYOUT.rowGap + metrics.cardOffset : metrics.parentTop
      base = Math.max(380, lastLaneTop + 200 + axisStrip)
    } else {
      base = Math.max(380, count * HISTORICAL_LINEAGE_LAYOUT.rowGap + axisStrip + 80)
    }
  } else {
    base = Math.max(1800, effectiveNodes.value.length * HISTORICAL_LINEAGE_LAYOUT.rowGap + 240)
  }
  return Math.max(base, insideContainerNodes.value.length * HISTORICAL_LINEAGE_LAYOUT.containerRowGap + 400)
})

function panBounds() {
  const el = viewport.value
  if (!el) return null
  const w = el.clientWidth
  const h = el.clientHeight
  const scale = zoom.value || 1
  const worldW = worldWidth.value * scale
  const worldH = worldHeight.value * scale
  return {
    minX: HISTORICAL_LINEAGE_LAYOUT.panMargin - worldW,
    maxX: w - HISTORICAL_LINEAGE_LAYOUT.panMargin,
    minY: HISTORICAL_LINEAGE_LAYOUT.panMargin - worldH,
    maxY: h - HISTORICAL_LINEAGE_LAYOUT.panMargin
  }
}

function stageFallbackName() {
  return translate('entryForm.periods.stageWithoutName')
}

const laneOrigins = computed(() => {
  const count = laneIndexById.value.laneCount
  const metrics = containerMetrics.value
  if (metrics) {
    const origins = [metrics.parentTop]
    for (let index = 1; index < count; index++) {
      origins.push(
        metrics.containerBottom + 40 + (index - 1) * HISTORICAL_LINEAGE_LAYOUT.rowGap + metrics.cardOffset
      )
    }
    return origins
  }
  const available = Math.max(0, worldHeight.value - 46 - 40)
  const startY = Math.max(30, Math.round((available - count * HISTORICAL_LINEAGE_LAYOUT.rowGap) / 2))
  const cardOffset = Math.round((HISTORICAL_LINEAGE_LAYOUT.rowGap - 150) / 2)
  return Array.from({ length: count }, (_, index) => startY + index * HISTORICAL_LINEAGE_LAYOUT.rowGap + cardOffset)
})

const viewportSize = ref({ width: 0, height: 0 })
const fusionRootIds = computed(() => {
  const incoming = new Map()
  const { laneOf } = laneIndexById.value
  for (const link of effectiveLinks.value) {
    if (link.relation !== 'fusion') continue
    const targetId = String(link.to)
    if (!incoming.has(targetId)) incoming.set(targetId, [])
    incoming.get(targetId).push(String(link.from))
  }
  const roots = new Set()
  for (const [targetId, sourceIds] of incoming) {
    const uniqueSources = [...new Set(sourceIds)]
    const target = nodeById.value.get(targetId)
    const targetStart = target ? layoutStartSeconds(target) : null
    if (uniqueSources.length < 2 || targetStart == null) continue
    const sourceLanes = new Set(uniqueSources.map((id) => laneOf.get(id)).filter((lane) => lane != null))
    if (sourceLanes.size < 2) continue
    const allMergeAtFoundation = uniqueSources.every((id) => {
      const source = nodeById.value.get(id)
      const event = source ? layoutEndSeconds(source) : null
      return event == null || Math.abs(event - targetStart) <= HISTORICAL_LINEAGE_LAYOUT.laneSuccessionToleranceSeconds
    })
    if (allMergeAtFoundation) roots.add(targetId)
  }
  return roots
})

const screenGuides = computed(() => {
  const axis = timeAxis.value
  const viewZoom = Math.max(zoom.value || 1, 0.01)
  const viewWidth = viewportSize.value.width || viewport.value?.clientWidth || 800
  const toScreenX = (seconds) => axis.xFor(seconds) * viewZoom + offset.value.x
  const viewStart = Math.max(axis.axisMin, axis.secondsForX(-offset.value.x / viewZoom))
  const viewEnd = Math.min(
    axis.axisMax,
    axis.secondsForX((viewWidth - offset.value.x) / viewZoom)
  )
  const guides = []
  if (viewEnd > viewStart) {
    const visibleSpanYears =
      viewWidth / (viewZoom * axis.pxPerSecond * SECONDS_PER_YEAR)
    const yearStep = pickYearTickStep(visibleSpanYears)
    for (const tick of yearTickSeconds(axis.axisMin, axis.axisMax, { step: yearStep })) {
      guides.push({ ...tick, x: toScreenX(tick.seconds) })
    }
    const pxPerMonth = (axis.pxPerSecond * SECONDS_PER_YEAR * viewZoom) / 12
    if (pxPerMonth >= 14) {
      const monthsInView = ((viewEnd - viewStart) / SECONDS_PER_YEAR) * 12
      const monthStep = Math.max(1, Math.ceil(monthsInView / 36))
      for (const tick of monthTickSeconds(viewStart, viewEnd, {
        maxTicks: 48,
        stepMonths: monthStep,
        locale: locale.value === 'es' ? 'es-419' : 'en-US'
      })) {
        guides.push({ ...tick, x: toScreenX(tick.seconds) })
      }
    }
  }
  const guidedNodeIds = new Set()
  for (const node of allNodes.value) {
    const id = String(node.lineageId)
    if (guidedNodeIds.has(id)) continue
    guidedNodeIds.add(id)
    const start = layoutStartSeconds(node)
    if (start != null && !fusionRootIds.value.has(id)) {
      guides.push({ key: `foundation-${id}`, kind: 'foundation', x: toScreenX(start), label: '' })
    }
    const end = layoutEndSeconds(node)
    const hasSuccessor = effectiveLinks.value.some(
      (link) => String(link.from) === id
    )
    if (end != null && !hasSuccessor) {
      guides.push({ key: `dissolution-${id}`, kind: 'dissolution', x: toScreenX(end), label: '' })
    }
  }
  const seenEvents = new Set()
  for (const link of effectiveLinks.value) {
    const relation = link.relation || 'continuity'
    if (!HISTORICAL_LINEAGE_EVENT_GUIDE_RELATIONS.has(relation)) continue
    const source = nodeById.value.get(link.from)
    const target = nodeById.value.get(link.to)
    const targetStart = target ? layoutStartSeconds(target) : null
    const sourceEnd = source ? layoutEndSeconds(source) : null
    const eventSeconds =
      relation === 'split' ? (targetStart ?? sourceEnd) : (sourceEnd ?? targetStart)
    if (eventSeconds == null) continue
    const key = relation === 'fusion'
      ? `${relation}-${link.to}-${eventSeconds}`
      : `${relation}-${link.from}-${link.to}`
    if (seenEvents.has(key)) continue
    seenEvents.add(key)
    guides.push({
      key: `event-${key}`,
      kind: relation,
      x: toScreenX(eventSeconds),
      targetId: relation === 'fusion' ? String(link.to) : null,
      label: ''
    })
  }
  if (axis.hasOpenEnded) {
    guides.push({
      key: 'present',
      kind: 'present',
      x: toScreenX(axis.now),
      label: translate('directory.present')
    })
  }
  return guides.sort((a, b) => a.x - b.x)
})
const fusionGuideOverlays = computed(() => {
  const scale = Math.max(zoom.value || 1, 0.01)
  return screenGuides.value.flatMap((guide) => {
    if (guide.kind !== 'fusion' || !guide.targetId) return []
    const position = cardPositions.value[guide.targetId]
    if (!position) return []
    const node = nodeById.value.get(guide.targetId)
    const isMini = miniStageInfo.value.has(guide.targetId)
    const cardHeight = isMini
      ? miniStageHeight.value
      : (cardHeights.value[guide.targetId] ||
          (guide.targetId === String(props.currentStageId) ? currentCardHeight.value : 0) || 124) + 2
    return [{
      key: `${guide.key}-overlay`,
      x: (guide.x - offset.value.x) / scale,
      top: position.y,
      height: cardHeight,
      borderWidth: 2 / scale,
      targetId: node?.lineageId || guide.targetId
    }]
  })
})
const screenGuideLines = computed(() => {
  const scale = Math.max(zoom.value || 1, 0.01)
  const viewportHeight = viewportSize.value.height || viewport.value?.clientHeight || 0
  const overlaysByKey = new Map(fusionGuideOverlays.value.map((guide) => [guide.key, guide]))
  const lines = []
  for (const guide of screenGuides.value) {
    if (guide.kind === 'month') continue
    const overlay = guide.kind === 'fusion' ? overlaysByKey.get(`${guide.key}-overlay`) : null
    if (!overlay) {
      lines.push(guide)
      continue
    }
    const cardTop = overlay.top * scale + offset.value.y
    const cardBottom = cardTop + overlay.height * scale
    const upperHeight = Math.min(viewportHeight, Math.max(0, cardTop))
    const lowerTop = Math.min(viewportHeight, Math.max(0, cardBottom))
    if (upperHeight > 0) {
      lines.push({
        ...guide,
        key: `${guide.key}-above-target`,
        segmentTop: 0,
        segmentHeight: upperHeight
      })
    }
    if (lowerTop < viewportHeight) {
      lines.push({
        ...guide,
        key: `${guide.key}-below-target`,
        segmentTop: lowerTop,
        segmentHeight: viewportHeight - lowerTop
      })
    }
  }
  return lines
})

const cardPositions = computed(() => {
  const positions = {}
  const axis = timeAxis.value
  const laneY = laneOrigins.value
  const { laneOf } = laneIndexById.value

  for (const node of layoutNodes.value) {
    const id = String(node.lineageId)
    const lane = laneOf.get(id)
    const rawStart = layoutStartSeconds(node)
    positions[id] = {
      x:
        rawStart == null
          ? 40
          : Math.max(
              40,
              Math.min(axis.worldWidth - cardWidth.value - 40, axis.xFor(rawStart))
            ),
      y: lane != null ? laneY[lane] : 90
    }
  }

  for (const group of containerGroups.value) {
    const parentPosition = positions[group.parentId]
    if (!parentPosition) continue
    const inside = [...group.members].sort((a, b) => {
      const aStart = layoutStartSeconds(a) ?? Infinity
      const bStart = layoutStartSeconds(b) ?? Infinity
      return aStart - bStart || String(a.lineageId).localeCompare(String(b.lineageId))
    })
    const parentHeight =
      cardHeights.value[group.parentId] ||
      (group.parentId === props.currentStageId ? currentCardHeight.value : 0) ||
      130
    let cursorY = parentPosition.y + parentHeight + HISTORICAL_LINEAGE_LAYOUT.containerMemberGap
    inside.forEach((node) => {
      const id = String(node.lineageId)
      const rawStart = layoutStartSeconds(node)
      positions[id] = {
        x:
          rawStart == null
            ? 40
            : Math.max(
                40,
                Math.min(axis.worldWidth - cardWidth.value - 40, axis.xFor(rawStart))
              ),
        y: Math.max(30, Math.min(worldHeight.value - 190, cursorY))
      }
      cursorY += (cardHeights.value[node.lineageId] || 124) + HISTORICAL_LINEAGE_LAYOUT.containerMemberGap
    })
  }
  return positions
})

const stateTabById = computed(() => {
  return buildStateTabMap({
    nodes: allNodes.value,
    links: effectiveLinks.value,
    hasContainer: hasContainer.value,
    isStaged: isStagedNode
  })
})

function stateTabRole(node) {
  return stateTabById.value.get(String(node.lineageId)) || ''
}

const miniStageInfo = computed(() => {
  const map = new Map()
  const axis = timeAxis.value
  const { laneOf } = laneIndexById.value
  const candidates = []
  for (const node of allNodes.value) {
    if (node.current || node.contextOnly || String(node.lineageId) === String(props.currentStageId))
      continue
    const id = String(node.lineageId)
    const start = layoutStartSeconds(node)
    const end = layoutEndSeconds(node)
    if (start == null || end == null || end <= start) continue
    const spanPx = (end - start) * axis.pxPerSecond
    if (spanPx >= cardWidth.value) continue
    candidates.push({ id, start, spanPx, lane: laneOf.get(id) })
  }
  const miniIds = new Set(candidates.map((candidate) => candidate.id))
  for (const { id, start, spanPx, lane } of candidates) {
    let width = Math.max(HISTORICAL_LINEAGE_LAYOUT.miniStageMinWidth, spanPx)
    const posX = cardPositions.value[id]?.x
    if (lane != null && posX != null) {
      let nextX = Infinity
      let nextIsMini = false
      for (const other of allNodes.value) {
        const otherId = String(other.lineageId)
        if (otherId === id || laneOf.get(otherId) !== lane) continue
        const otherX = cardPositions.value[otherId]?.x
        if (otherX != null && otherX > posX + 0.5 && otherX < nextX) {
          nextX = otherX
          nextIsMini = miniIds.has(otherId)
        }
      }
      if (Number.isFinite(nextX) && !nextIsMini) {
        width = Math.min(width, Math.max(spanPx, nextX - posX - 1))
      }
    }
    map.set(id, { width, start })
  }
  return map
})
const miniZIndexById = computed(() => {
  const ids = [...miniStageInfo.value.entries()]
    .sort((a, b) => (a[1].start ?? 0) - (b[1].start ?? 0))
    .map(([id]) => id)
  const zIndex = new Map()
  ids.forEach((id, index) => zIndex.set(id, ids.length - index))
  return zIndex
})
const miniStageHeight = computed(() => {
  const miniIds = miniStageInfo.value
  const cardHeightsOnly = Object.entries(cardHeights.value)
    .filter(([id]) => !miniIds.has(id))
    .map(([, height]) => height)
  const allHeights = Object.values(cardHeights.value)
  const source = cardHeightsOnly.length ? cardHeightsOnly : allHeights
  if (!source.length) return 124
  const average = source.reduce((total, height) => total + height, 0) / source.length
  return Math.round(average) + (cardHeightsOnly.length ? 2 : 0)
})

function cardContentWidth(node) {
  if (props.readOnly || isForeignStageNode(node)) return HISTORICAL_LINEAGE_LAYOUT.stageCardContentWidth
  return cardWidth.value
}

const cardWidths = computed(() => {
  const widths = {}
  const axis = timeAxis.value
  for (const node of allNodes.value) {
    const id = String(node.lineageId)
    if (resizeDrag.value?.id === id) {
      widths[id] = resizeDrag.value.width
      continue
    }
    const contentWidth = cardContentWidth(node)
    if (miniStageInfo.value.has(id)) {
      widths[id] = miniStageInfo.value.get(id).width
      continue
    }
    const position = cardPositions.value[id]
    const start = layoutStartSeconds(node)
    if (!position || start == null) {
      widths[id] = contentWidth
      continue
    }
    const end = layoutEndSeconds(node) ?? axis.now
    const spanPx = (end - start) * axis.pxPerSecond
    const maxWidth = Math.max(contentWidth, axis.worldWidth - position.x - 20)
    widths[id] =
      spanPx > contentWidth + 24 ? Math.min(spanPx, maxWidth) : contentWidth
  }
  return widths
})

const joinedSidesById = computed(() => {
  const joined = { left: new Set(), right: new Set() }
  const { laneOf } = laneIndexById.value
  for (const link of effectiveLinks.value) {
    const relation = link.relation || 'continuity'
    if (relation !== 'continuity' && relation !== 'refoundation') continue
    const fromId = String(link.from)
    const toId = String(link.to)
    if (laneOf.get(fromId) !== laneOf.get(toId)) continue
    const fromPos = cardPositions.value[fromId]
    const toPos = cardPositions.value[toId]
    if (!fromPos || !toPos) continue
    const fromNode = nodeById.value.get(fromId)
    const fromEnd = fromNode ? layoutEndSeconds(fromNode) : null
    if (fromEnd == null) continue
    const fromEndX = timeAxis.value.xFor(fromEnd)
    if (Math.abs(toPos.x - fromEndX) > 2) continue
    joined.right.add(fromId)
    joined.left.add(toId)
  }
  return joined
})

const innerLinkInfoById = computed(() => {
  const map = new Map()
  const { laneOf } = laneIndexById.value
  const styleFor = (id) => {
    const lane = laneOf.get(id)
    const outgoing = effectiveLinks.value.filter((link) => String(link.from) === id)
    const drawable = outgoing.filter((link) =>
      HISTORICAL_LINEAGE_INNER_LINK_RELATIONS.has(link.relation || 'continuity')
    )
    const sameLane =
      lane != null ? drawable.find((link) => laneOf.get(String(link.to)) === lane) : null
    const chosen = sameLane || drawable[0] || null
    const relation = chosen ? chosen.relation || 'continuity' : 'continuity'
    const config =
      HISTORICAL_LINEAGE_RELATIONS_BY_TYPE[relation] || DEFAULT_HISTORICAL_LINEAGE_RELATION
    return {
      color: config.color,
      dash: config.dashArray || '',
      arrow: chosen ? `url(#lineage-arrow-${config.type})` : null
    }
  }
  for (const [id, info] of miniStageInfo.value) {
    const height = miniStageHeight.value
    const midY = height / 2
    const wide = info.width >= 20
    map.set(id, {
      kind: 'mini',
      width: info.width,
      height,
      midY,
      showLine: wide,
      lineX1: 6,
      lineX2: Math.max(6, info.width - 11),
      arrowD: `M ${info.width - 11} ${midY - 4.5} L ${info.width - 2} ${midY} L ${info.width - 11} ${midY + 4.5} Z`,
      link: info.width >= 11 ? styleFor(id) : null
    })
  }
  for (const [id, width] of Object.entries(cardWidths.value)) {
    const node = nodeById.value.get(id)
    const contentWidth = node ? cardContentWidth(node) : HISTORICAL_LINEAGE_LAYOUT.stageCardContentWidth
    if (width <= contentWidth + 24) continue
    const height =
      cardHeights.value[id] ||
      (id === String(props.currentStageId) ? currentCardHeight.value : 0) ||
      124
    const stripWidth = width - contentWidth
    map.set(id, {
      kind: 'extension',
      width: stripWidth,
      height,
      midY: height / 2,
      lineX1: 18,
      lineX2: stripWidth - 11,
      arrowD: `M ${stripWidth - 11} ${height / 2 - 4.5} L ${stripWidth - 2} ${height / 2} L ${stripWidth - 11} ${height / 2 + 4.5} Z`,
      link: stripWidth > 36 ? styleFor(id) : null
    })
  }
  return map
})
const miniTooltip = ref(null)
const miniTooltipEl = ref(null)


async function showMiniTooltip(node, event) {
  const rect = event.currentTarget.getBoundingClientRect()
  const slabCenterX = rect.left + rect.width / 2
  miniTooltip.value = { node, left: -9999, top: -9999 }
  await nextTick()
  const el = miniTooltipEl.value
  if (!el) {
    miniTooltip.value = null
    return
  }
  const w = el.offsetWidth
  const h = el.offsetHeight
  const left = Math.min(
    Math.max(8, slabCenterX - w / 2),
    window.innerWidth - w - 8
  )
  const fitsAbove = rect.top - h - HISTORICAL_LINEAGE_LAYOUT.miniTooltipGap >= 8
  const top = fitsAbove
    ? rect.top - h - HISTORICAL_LINEAGE_LAYOUT.miniTooltipGap
    : Math.min(rect.bottom + HISTORICAL_LINEAGE_LAYOUT.miniTooltipGap, window.innerHeight - h - 8)
  const stemTop = fitsAbove ? top + h : rect.bottom
  const stemHeight = fitsAbove ? rect.top - stemTop : top - rect.bottom
  miniTooltip.value = {
    node,
    left,
    top,
    stemLeft: slabCenterX - 1,
    stemTop,
    stemHeight: Math.max(4, stemHeight)
  }
}
function hideMiniTooltip() {
  miniTooltip.value = null
}

const containerBands = computed(() => {
  const axis = timeAxis.value
  const bands = []
  for (const group of containerGroups.value) {
    const parentNode = nodeById.value.get(group.parentId)
    const parentStart = parentNode ? layoutStartSeconds(parentNode) : null
    const parentEnd = parentNode ? layoutEndSeconds(parentNode) : null
    const parentRight = parentEnd != null ? axis.xFor(parentEnd) : axis.xFor(axis.now)
    const parentPosition = cardPositions.value[group.parentId]
    if (!parentPosition) continue
    const parentCardHeight =
      cardHeights.value[group.parentId] ||
      (group.parentId === props.currentStageId ? currentCardHeight.value : 0) ||
      130

    const memberRows = group.members
      .map((node) => ({ node, position: cardPositions.value[String(node.lineageId)] }))
      .filter((row) => row.position)
      .sort(
        (a, b) =>
          a.position.y - b.position.y ||
          String(a.node.lineageId).localeCompare(String(b.node.lineageId))
      )
      .map((row, index, rows) => {
        const { node, position } = row
        const relation =
          node.containerKind === 'constituent'
            ? node.constituentRelation ||
              normalizeConstituentOfList(
                node.constituentOf ?? node.constituentEntry?.constituentOf
              )[0] ||
              null
            : null
        const memberStart = layoutStartSeconds(node)
        const memberEnd = layoutEndSeconds(node)
        const insideStart = Math.max(
          memberStart ?? -Infinity,
          parentStart ?? -Infinity,
          relation?.from ?? -Infinity
        )
        const insideEnd = Math.min(
          memberEnd ?? Infinity,
          parentEnd ?? axis.now,
          relation?.to ?? Infinity
        )
        const next = rows[index + 1]
        const cardHeight = cardHeights.value[node.lineageId] || 124
        const yTop = position.y - 8
        const yBot = next
          ? next.position.y - 8
          : position.y + cardHeight + 24
        let x1 = Number.isFinite(insideStart) ? axis.xFor(insideStart) : position.x
        let x2 = Number.isFinite(insideEnd) ? axis.xFor(insideEnd) : parentRight
        x1 = Math.min(Math.max(x1, 0), parentRight - 10)
        x2 = Math.min(parentRight, Math.max(x2, x1 + 10))
        return { node, position, x1, x2, yTop, yBot }
      })

    const parentRow = {
      x1: Math.min(
        Math.max(parentStart != null ? axis.xFor(parentStart) : parentPosition.x, 0),
        parentRight - 10
      ),
      x2: parentRight,
      yTop: parentPosition.y,
      yBot:
        memberRows[0]?.yTop ?? parentPosition.y + parentCardHeight + 24
    }

    bands.push({
      key: group.parentId,
      color: group.color,
      parentPosition,
      parentCardHeight,
      parentRow,
      memberRows
    })
  }
  return bands
})

const containerShapes = computed(() => {
  const num = (value) => Math.round(value * 10) / 10
  const shapes = []
  for (const band of containerBands.value) {
    const rows = [band.parentRow, ...band.memberRows]
    const vertices = []
    for (const row of rows) {
      vertices.push([row.x2, row.yTop], [row.x2, row.yBot])
    }
    const lastRow = rows[rows.length - 1]
    vertices.push([lastRow.x1, lastRow.yBot])
    for (let index = rows.length - 1; index >= 0; index--) {
      vertices.push([rows[index].x1, rows[index].yBot], [rows[index].x1, rows[index].yTop])
    }
    const points = []
    for (const point of vertices) {
      const previous = points[points.length - 1]
      if (!previous || previous[0] !== point[0] || previous[1] !== point[1]) points.push(point)
    }
    if (points.length > 1) {
      const first = points[0]
      const tail = points[points.length - 1]
      if (first[0] === tail[0] && first[1] === tail[1]) points.pop()
    }
    const d = roundedPolygonPath(points, 12, num)
    shapes.push({
      key: band.key,
      color: band.color,
      d
    })
  }
  return shapes
})

const containerCoverageById = computed(() => {
  const map = new Map()
  for (const band of containerBands.value) {
    for (const row of band.memberRows) {
      const id = String(row.node.lineageId)
      map.set(id, {
        color: band.color,
        left: row.x1 - row.position.x,
        width: Math.max(0, row.x2 - row.x1)
      })
    }
  }
  return map
})

const worldStyle = computed(() => ({
  width: `${worldWidth.value}px`,
  height: `${worldHeight.value}px`,
  transform: `translate(${offset.value.x}px, ${offset.value.y}px) scale(${zoom.value})`
}))
const zoomLabel = computed(
  () => `${Math.round((Number.isFinite(zoom.value) ? zoom.value : 1) * 100)}%`
)
function commit() {
  emit('update:modelValue', graph.value)
  nextTick(updateEdges)
}

function updateDetails(value) {
  if (selectedId.value === props.currentStageId) {
    emit('update:current-stage', value)
    return
  }
  const index = graph.value.nodes.findIndex((node) => node.lineageId === selectedId.value)
  if (index < 0 || graph.value.nodes[index].contextOnly) return
  graph.value.nodes[index] = { ...value, lineageId: selectedId.value }
  commit()
}

function cardNode(node) {
  if (node.current || node.to || node.dissolutionDate) return node
  const nextStart = effectiveLinks.value
    .filter((link) => link.from === node.lineageId && link.relation !== 'split')
    .map((link) => nodeById.value.get(link.to)?.from ?? nodeById.value.get(link.to)?.foundationDate)
    .filter((value) => value != null && value !== '')
    .sort((a, b) => dateSeconds(a) - dateSeconds(b))[0]
  return nextStart ? { ...node, to: nextStart } : node
}

function containerParentName(node) {
  if (node.containerKind !== 'constituent') return ''
  const parent = nodeById.value.get(String(node.containerParent))
  return parent
    ? [parent.nameMain, parent.nameTitle].filter(Boolean).join(', ')
    : node.constituentEntryName || ''
}

function containerParentColor(node) {
  return node.containerKind === 'constituent'
    ? containerColorById.value.get(String(node.containerParent)) || ''
    : ''
}

function updateCardPositions() {
  if (!world.value) return
  const bounds = world.value.getBoundingClientRect()
  const cardElements = [...world.value.querySelectorAll('[data-lineage-id]')]
  const nextHeights = {}
  for (const element of cardElements) {
    const id = element.dataset.lineageId
    const rect = (element.querySelector('.lineage-stage-card') || element).getBoundingClientRect()
    if (id && rect.height > 0) nextHeights[id] = rect.height / (zoom.value || 1)
  }
  if (JSON.stringify(nextHeights) !== JSON.stringify(cardHeights.value)) {
    cardHeights.value = nextHeights
  }
  const currentElement = cardElements.find(
    (element) => element.dataset.lineageId === props.currentStageId
  )
  if (currentElement) {
    const rect = (currentElement.querySelector('.lineage-stage-card') || currentElement)
      .getBoundingClientRect()
    if (rect.height > 0) currentCardHeight.value = rect.height / (zoom.value || 1)
  }
  const axis = timeAxis.value
  const nextPaths = effectiveLinks.value.flatMap((link, index) => {
    const elements = cardElements
    const source = elements.find((element) => element.dataset.lineageId === link.from)
    const target = elements.find((element) => element.dataset.lineageId === link.to)
    if (!source || !target) return []
    const a = source.getBoundingClientRect()
    const b = target.getBoundingClientRect()
    const toWorldX = (value) => (value - bounds.left) / zoom.value
    const toWorldY = (value) => (value - bounds.top) / zoom.value
    const cardLeft = toWorldX(a.left)
    const cardRight = toWorldX(a.right)
    let x1 = cardRight
    const y1 = toWorldY(a.top + a.height / 2)
    const worldLeft = toWorldX(b.left)
    const worldRight = toWorldX(b.right)
    const top = toWorldY(b.top)
    const bottom = toWorldY(b.bottom)
    const centerY = toWorldY(b.top + b.height / 2)
    const sourceNode = nodeById.value.get(link.from)
    const targetNode = nodeById.value.get(link.to)
    const linkSeconds =
      (sourceNode && layoutEndSeconds(sourceNode)) ??
      (targetNode && layoutStartSeconds(targetNode))
    const eventSeconds =
      link.relation === 'split'
        ? (targetNode && layoutStartSeconds(targetNode)) ?? linkSeconds
        : linkSeconds
    if (link.relation === 'split' || link.relation === 'fusion') {
      const inner = innerLinkInfoById.value.get(String(link.from))
      const sourceContentWidth = sourceNode ? cardContentWidth(sourceNode) : 0
      const innerStart = inner?.kind === 'mini'
        ? cardLeft + inner.lineX1
        : inner?.kind === 'extension'
          ? cardLeft + sourceContentWidth + inner.lineX1
          : eventSeconds != null
            ? axis.xFor(eventSeconds)
            : cardRight
      x1 = Math.min(cardRight - 2, Math.max(cardLeft + 2, innerStart))
    }
    const contactX =
      eventSeconds != null
        ? Math.min(worldRight - 6, Math.max(worldLeft + 6, axis.xFor(eventSeconds)))
        : worldLeft
    const laneOffset = centerY - y1
    const linkLabel = HISTORICAL_LINEAGE_EVENT_GUIDE_RELATIONS.has(link.relation || 'continuity')
      ? translate(`entryForm.periods.relationEvent.${link.relation}`, {
          a: nodeById.value.get(link.from)?.nameMain || stageFallbackName(),
          b: nodeById.value.get(link.to)?.nameMain || stageFallbackName()
        })
      : null
    let d
    let guideX = null
    if (link.relation === 'split' || link.relation === 'fusion') {
      const branchTargetX = link.relation === 'fusion' ? contactX : worldLeft
      if (![x1, y1, branchTargetX, centerY].every(Number.isFinite)) return []
      d = `M ${x1} ${y1} L ${branchTargetX} ${centerY}`
      guideX = eventSeconds != null
        ? Math.min(axis.worldWidth, Math.max(0, axis.xFor(eventSeconds)))
        : contactX
      return [{
        id: `${link.from}-${link.to}-${index}`,
        relation: link.relation || 'continuity',
        label: linkLabel,
        d,
        guideX
      }]
    } else if (Math.abs(laneOffset) < 40) {
      if (worldLeft <= x1 + 2) return []
      const bend = Math.max(35, Math.abs(worldLeft - x1) * 0.45, Math.abs(centerY - y1) * 0.4)
      if (![x1, y1, worldLeft, centerY].every(Number.isFinite)) return []
      d = `M ${x1} ${y1} C ${x1 + bend} ${y1}, ${worldLeft - bend} ${centerY}, ${worldLeft} ${centerY}`
      if (HISTORICAL_LINEAGE_EVENT_GUIDE_RELATIONS.has(link.relation || 'continuity') && eventSeconds != null) {
        guideX = Math.min(axis.worldWidth, Math.max(0, axis.xFor(eventSeconds)))
      }
    } else {
      const s = laneOffset > 0 ? 1 : -1
      const edgeY = s > 0 ? top : bottom
      const run = Math.abs(edgeY - y1)
      const k1 = Math.min(140, Math.max(36, Math.abs(contactX - x1) * 0.35))
      const k2 = Math.min(120, Math.max(24, run * 0.35))
      const c1x = x1 + k1
      const c1y = y1 + s * k1 * 0.5
      const c2y = edgeY - s * k2
      if (![x1, y1, contactX, edgeY, c1x, c1y, c2y].every(Number.isFinite)) return []
      d = `M ${x1} ${y1} C ${c1x} ${c1y}, ${contactX} ${c2y}, ${contactX} ${edgeY}`
      guideX =
        eventSeconds != null
          ? Math.min(axis.worldWidth, Math.max(0, axis.xFor(eventSeconds)))
          : contactX
      return [
        {
          id: `${link.from}-${link.to}-${index}`,
          relation: link.relation || 'continuity',
          label: linkLabel,
          d,
          guideX
        }
      ]
    }
    return [
      {
        id: `${link.from}-${link.to}-${index}`,
        relation: link.relation || 'continuity',
        label: linkLabel,
        d,
        guideX
      }
    ]
  })
  if (JSON.stringify(nextPaths) !== JSON.stringify(edgePaths.value)) edgePaths.value = nextPaths

  const nextPresent = []
  const seenPresentIds = new Set()
  for (const node of allNodes.value) {
    const id = String(node.lineageId)
    if (seenPresentIds.has(id)) continue
    seenPresentIds.add(id)
    if (layoutEndSeconds(node) != null) continue
    const element = cardElements.find((item) => item.dataset.lineageId === node.lineageId)
    if (!element) continue
    const rect = element.getBoundingClientRect()
    const x1 = (rect.right - bounds.left) / zoom.value
    const y = (rect.top + rect.height / 2 - bounds.top) / zoom.value
    const x2 = axis.xFor(axis.now)
    if (![x1, y, x2].every(Number.isFinite) || x2 <= x1 + 8) continue
    nextPresent.push({ id: `present-${id}`, d: `M ${x1} ${y} L ${x2} ${y}` })
  }
  if (JSON.stringify(nextPresent) !== JSON.stringify(presentPaths.value))
    presentPaths.value = nextPresent

  const nextEnds = []
  const linkedFrom = new Set(effectiveLinks.value.map((link) => String(link.from)))
  const seenEndIds = new Set()
  for (const node of allNodes.value) {
    const id = String(node.lineageId)
    if (seenEndIds.has(id)) continue
    seenEndIds.add(id)
    if (miniStageInfo.value.has(id) || linkedFrom.has(id)) continue
    const end = layoutEndSeconds(node)
    if (end == null) continue
    const element = cardElements.find((item) => item.dataset.lineageId === node.lineageId)
    if (!element) continue
    const rect = element.getBoundingClientRect()
    const x1 = (rect.right - bounds.left) / zoom.value
    const y = (rect.top + rect.height / 2 - bounds.top) / zoom.value
    const x2 = axis.xFor(end)
    if (![x1, y, x2].every(Number.isFinite) || x2 <= x1 + 8) continue
    nextEnds.push({ id: `end-${id}`, d: `M ${x1} ${y} L ${x2} ${y}`, x: x2, y })
  }
  if (JSON.stringify(nextEnds) !== JSON.stringify(endPaths.value)) endPaths.value = nextEnds
}

function updateEdges() {
  nextTick(updateCardPositions)
}

function startStageDraft(draft) {
  const id = draft.lineageId || createFirestoreStyleId()
  graph.value.nodes.push({ ...draft, id, lineageId: id })
  selectedId.value = id
  pendingLink.value = null
  commit()
  nextTick(centerView)
}

function blankStage() {
  return {
    nameMain: 'Nueva etapa',
    nameTitle: '',
    nameAlt: '',
    altNames: [],
    from: null,
    to: null,
    flagMode: 'inherit',
    flagUrl: '',
    uncertain: [],
    inheritAdditional: true,
    advanced: false,
    motto: '',
    capital: '',
    currency: '',
    location: { latitude: 0, longitude: 0 },
    languages: [],
    memberships: [],
    contactInfo: [],
    websites: [],
    typePhysical: false,
    typeDigital: false,
    typeFictional: false
  }
}

function addStage() {
  startStageDraft({ ...blankStage(), nameMain: translate('entryForm.periods.newStage') })
}

function addReusableStage(id) {
  const option = reusableStageOptions.value.find((item) => item.value === id)
  if (!option) return
  if (option.sourceEntryId && option.period) {
    const period = option.period
    startStageDraft({
      ...blankStage(),
      lineageId: option.value,
      reusableId: option.value,
      nameMain: period.name?.main || option.displayName || option.label,
      nameTitle: period.name?.title || '',
      nameAlt: period.name?.mainAlt || '',
      altNames: Array.isArray(period.name?.alt) ? period.name.alt.map((name) => ({ ...name })) : [],
      from: period.foundationDate?._seconds || period.foundationDate?.seconds
        ? new Date((period.foundationDate._seconds || period.foundationDate.seconds) * 1000)
        : null,
      to: period.dissolutionDate?._seconds || period.dissolutionDate?.seconds
        ? new Date((period.dissolutionDate._seconds || period.dissolutionDate.seconds) * 1000)
        : null,
      flagMode: period.flag || period.logo ? 'url' : 'inherit',
      flagUrl: period.flag || period.logo || '',
      inheritAdditional: false,
      advanced: true,
      motto: period.motto || '',
      capital: period.capital || '',
      currency: period.currency || '',
      location: period.location || { latitude: 0, longitude: 0 },
      languages: [...(period.languages || [])],
      memberships: [...(period.memberships || [])],
      contactInfo: [...(period.contactInfo || [])],
      websites: [...(period.websites || [])],
      uncertain: [...(period.uncertain || [])],
      type: [...(period.type || [])],
      sourceEntryId: option.sourceEntryId
    })
    return
  }
  startStageDraft({
    ...blankStage(),
    ref: option.value,
    nameMain: option.displayName || option.label,
    flagUrl: option.image || '',
    from: option.from != null ? new Date(option.from * 1000) : null,
    to: option.to != null ? new Date(option.to * 1000) : null
  })
}

function updateReusableStages(values) {
  const nextIds = new Set(values || [])
  const currentNodes = graph.value.nodes.filter((node) => node.ref || node.reusableId)
  const previousIds = new Set(currentNodes.map((node) => node.reusableId || node.ref))
  for (const node of currentNodes) {
    if (!nextIds.has(node.reusableId || node.ref)) removeSelected(node)
  }
  for (const id of nextIds) {
    if (!previousIds.has(id)) addReusableStage(id)
  }
}

function chooseLinkSource(node, relation) {
  pendingLink.value = { source: node.lineageId, relation }
  selectedId.value = node.lineageId
}

function clearOutgoingLinks(node) {
  const before = graph.value.links.length
  graph.value.links = graph.value.links.filter((link) => link.from !== node.lineageId)
  if (graph.value.links.length === before) return
  if (pendingLink.value?.source === node.lineageId) pendingLink.value = null
  commit()
}

function setCurrentStage(node) {
  if (props.multiCurrent) {
    if (!graph.value.nodes.some((item) => item.lineageId === node.lineageId)) return
    if (!node.current && node.ref) return
    const hasSuccessor = effectiveLinks.value.some((link) => link.from === node.lineageId)
    if (!node.current && hasSuccessor) return
    emit('set-current', node)
    selectedId.value = node.lineageId
    return
  }
  if (!lockedIds.value.has(node.lineageId)) {
    const hasSuccessor = effectiveLinks.value.some((link) => link.from === node.lineageId)
    if (!hasSuccessor && !node.ref) emit('set-current', node)
    return
  }
  emit('set-current', node)
  selectedId.value = props.currentStageId
}

function selectNode(node) {
  if (props.readOnly) {
    selectedId.value = node.lineageId
    emit('select-stage', node)
    return
  }
  if (isForeignStageNode(node)) {
    emit('select-stage', node)
    return
  }
  if (node.contextOnly && !pendingLink.value) return
  if (pendingLink.value && node.lineageId !== pendingLink.value.source) {
    const { source, relation } = pendingLink.value
    if (hasHistoricalLineagePath(graph.value.links, node.lineageId, source)) return
    const promotesSuccessor = source === props.currentStageId
    const linkFrom = promotesSuccessor ? node.lineageId : source
    const linkTo = promotesSuccessor ? props.currentStageId : node.lineageId
    const existing = graph.value.links.find(
      (link) => link.from === linkFrom && link.to === linkTo
    )
    if (existing) existing.relation = relation
    else graph.value.links.push({ from: linkFrom, to: linkTo, relation })
    if (!promotesSuccessor) {
      const sourceIndex = graph.value.nodes.findIndex((item) => item.lineageId === linkFrom)
      const target = nodeById.value.get(linkTo)
      const targetStart = target?.from ?? target?.foundationDate
      if (relation !== 'split' && sourceIndex >= 0 && targetStart != null && targetStart !== '') {
        const sourceNode = graph.value.nodes[sourceIndex]
        if (sourceNode.to == null && sourceNode.dissolutionDate == null) {
          graph.value.nodes[sourceIndex] = { ...sourceNode, to: targetStart }
        }
      }
    }
    pendingLink.value = null
    if (!node.contextOnly) selectedId.value = node.lineageId
    commit()
    if (node.contextOnly) return
    if (promotesSuccessor) {
      emit('set-current', { ...node, promoteSuccessor: true })
      selectedId.value = props.currentStageId
      return
    }
    emit('select-stage', node)
    return
  }
  if (node.contextOnly) return
  selectedId.value = node.lineageId
  emit('select-stage', node)
}

function removeSelected(node) {
  if (node.current) return
  const id = node.lineageId
  const incoming = graph.value.links.filter((link) => link.to === id)
  const outgoing = graph.value.links.filter((link) => link.from === id)
  graph.value.links = graph.value.links.filter((link) => link.from !== id && link.to !== id)
  for (const before of incoming) {
    for (const after of outgoing) {
      graph.value.links.push({
        from: before.from,
        to: after.to,
        relation: after.relation || before.relation || 'continuity'
      })
    }
  }
  graph.value.links = graph.value.links.filter(
    (link, index, list) =>
      list.findIndex((item) => item.from === link.from && item.to === link.to) === index
  )
  graph.value.nodes = graph.value.nodes.filter((item) => item.lineageId !== id)
  if (selectedId.value === id) selectedId.value = outgoing[0]?.to || props.currentStageId
  if (pendingLink.value?.source === id) pendingLink.value = null
  commit()
}

function startCanvasPan(event) {
  startPan(event, { ignore: '[data-canvas-card], button, input, select' })
}

function stageNodeIndex(id) {
  return graph.value.nodes.findIndex((item) => String(item.lineageId) === String(id))
}

function daySeconds(seconds) {
  return Math.round(seconds / HISTORICAL_LINEAGE_LAYOUT.secondsPerDay) * HISTORICAL_LINEAGE_LAYOUT.secondsPerDay
}

function startResize(event, node) {
  if (props.readOnly) return
  if (isForeignStageNode(node)) return
  if (lockedIds.value.has(node.lineageId) || node.contextOnly || event.button !== 0) return
  if (stageNodeIndex(node.lineageId) < 0) return
  event.preventDefault()
  event.stopPropagation()
  const position = cardPositions.value[node.lineageId]
  const width = cardWidths.value[node.lineageId] ?? cardWidth.value
  resizeDrag.value = {
    id: node.lineageId,
    pointerX: event.clientX,
    startRightX: position.x + width,
    width
  }
  event.currentTarget.setPointerCapture(event.pointerId)
}

function movePointer(event) {
  if (movePan(event)) return
  if (resizeDrag.value) {
    const dx = (event.clientX - resizeDrag.value.pointerX) / zoom.value
    const position = cardPositions.value[resizeDrag.value.id]
    if (position) {
      const rightX = Math.max(
        position.x + cardWidth.value,
        Math.min(worldWidth.value - 20, resizeDrag.value.startRightX + dx)
      )
      resizeDrag.value = { ...resizeDrag.value, width: rightX - position.x }
    }
  }
}

function endPointer() {
  endPan()
  if (resizeDrag.value) commitStageTo(resizeDrag.value)
  resizeDrag.value = null
}

function commitStageTo(drag) {
  const axis = timeAxis.value
  const position = cardPositions.value[drag.id]
  if (!position) return
  const index = stageNodeIndex(drag.id)
  if (index < 0) return
  const node = graph.value.nodes[index]
  const seconds = daySeconds(axis.secondsForX(position.x + drag.width))
  const startSeconds = dateSeconds(node.from ?? node.foundationDate ?? node.start)
  const clamped = startSeconds != null ? Math.max(seconds, startSeconds) : seconds
  const currentEnd = dateSeconds(
    node.to ?? node.dissolutionDate ?? node.defunctionDate ?? node.end
  )
  if (currentEnd === clamped) return
  graph.value.nodes[index] = { ...node, to: new Date(clamped * 1000) }
  commit()
}

function centerView(initialZoom) {
  if (!Number.isFinite(zoom.value) || zoom.value <= 0) zoom.value = 1
  if (!Number.isFinite(offset.value.x) || !Number.isFinite(offset.value.y))
    offset.value = { x: 0, y: 0 }
  const positions = Object.values(cardPositions.value).filter(
    (position) => Number.isFinite(position?.x) && Number.isFinite(position?.y)
  )
  if (!positions.length || !viewport.value) return
  const minX = Math.min(...positions.map((position) => position.x))
  const minY = Math.min(...positions.map((position) => position.y))
  const maxX = Math.max(...positions.map((position) => position.x + cardWidth.value))
  const maxY = Math.max(...positions.map((position) => position.y + 170))
  const bounds = viewport.value.getBoundingClientRect()
  const width = maxX - minX
  const height = maxY - minY
  if (
    ![bounds.width, bounds.height, width, height].every(Number.isFinite) ||
    bounds.width <= 0 ||
    bounds.height <= 0 ||
    width <= 0 ||
    height <= 0
  )
    return
  const fitZoom = Math.min(
    1.15,
    Math.max(0.3, Math.min((bounds.width - 80) / width, (bounds.height - 80) / height))
  )
  const nextZoom = Number.isFinite(initialZoom) ? initialZoom : fitZoom
  const nextOffset = {
    x: (bounds.width - width * nextZoom) / 2 - minX * nextZoom,
    y: (bounds.height - height * nextZoom) / 2 - minY * nextZoom
  }
  if (
    !Number.isFinite(nextZoom) ||
    nextZoom <= 0 ||
    !Number.isFinite(nextOffset.x) ||
    !Number.isFinite(nextOffset.y)
  )
    return
  zoom.value = nextZoom
  offset.value = nextOffset
  updateEdges()
}

function validateGraph() {
  const stageIds = new Set(graph.value.nodes.map((node) => node.lineageId))
  const knownIds = new Set([...stageIds, props.currentStageId])
  const links = graph.value.links
  if (links.some((link) => !knownIds.has(link.from) || !knownIds.has(link.to))) return false
  const currentIds = new Set([
    props.currentStageId,
    ...graph.value.nodes.filter((node) => node.current).map((node) => node.lineageId)
  ])
  const connected = new Set(currentIds)
  let frontier = new Set(currentIds)
  while (frontier.size) {
    const adjacent = links
      .filter((link) => frontier.has(link.to))
      .map((link) => link.from)
      .filter((id) => !connected.has(id))
    if (!adjacent.length) break
    adjacent.forEach((id) => connected.add(id))
    frontier = new Set(adjacent)
  }
  return [...stageIds].every((id) => connected.has(id))
}

onMounted(() => {
  updateEdges()
  nextTick(() => {
    centerView()
    initialViewReady = true
  })
  if (typeof ResizeObserver !== 'undefined' && viewport.value) {
    const measureViewport = () => {
      if (viewport.value) {
        viewportSize.value = {
          width: viewport.value.clientWidth,
          height: viewport.value.clientHeight
        }
      }
    }
    measureViewport()
    resizeObserver = new ResizeObserver(() => {
      measureViewport()
      if (props.readOnly && props.expandedReadOnly && initialViewReady) {
        nextTick(() => centerView(zoom.value))
      } else updateEdges()
    })
    resizeObserver.observe(viewport.value)
  }
})
watch(
  () => props.selectedStageId,
  (id) => {
    if (id) selectedId.value = id
  }
)
watch([zoom, () => offset.value.x, () => offset.value.y], hideMiniTooltip)
watch(
  () => props.modelValue,
  (value) => {
    if (!value) return
    if (props.readOnly || value !== graph.value) {
      graph.value = value
      nextTick(() => {
        updateEdges()
        if (props.readOnly && props.expandedReadOnly && initialViewReady)
          centerView(zoom.value)
      })
    }
  },
  { deep: true }
)
onUpdated(updateEdges)
onBeforeUnmount(() => resizeObserver?.disconnect())

defineExpose({ validateGraph })
</script>

<template>
  <section
    class="lineage-workspace"
    :class="{
      'lineage-workspace--read-only': readOnly,
      'lineage-workspace--expanded-read-only': expandedReadOnly
    }"
    :aria-label="$t('entryForm.periods.title')"
  >
    <div class="lineage-toolbar" role="toolbar" :aria-label="$t('entryForm.periods.canvasTools')">
      <button
        v-if="!readOnly"
        class="lineage-toolbar-button lineage-add-button"
        type="button"
        @click="addStage"
      >
        ＋ <span>{{ $t('entryForm.periods.addStage') }}</span>
      </button>
      <MultiSelectDropdown
        v-if="!readOnly && reusableStageOptions.length"
        :options="reusableStageOptions"
        :model-value="selectedReusableStageIds"
        :placeholder="$t('entryForm.periods.importStage')"
        :searchable="true"
        :search-placeholder="$t('entryForm.periods.importStage')"
        :selected-count-label="$t('entryForm.selectedCount')"
        :no-options-label="$t('entryForm.noResults')"
        :aria-label="$t('entryForm.periods.importStage')"
        class="lineage-import-stages"
        @update:model-value="updateReusableStages"
      />
      <div class="lineage-toolbar-spacer"></div>
      <div class="lineage-zoom-actions">
        <button
          class="lineage-toolbar-button lineage-zoom-button"
          type="button"
          :aria-label="$t('entryForm.periods.zoomOut')"
          @click="zoomAt(1 / 1.12)"
        >
          −
        </button>
        <span class="lineage-zoom-label">{{ zoomLabel }}</span>
        <button
          class="lineage-toolbar-button lineage-zoom-button"
          type="button"
          :aria-label="$t('entryForm.periods.zoomIn')"
          @click="zoomAt(1.12)"
        >
          +
        </button>
        <span class="lineage-toolbar-divider" aria-hidden="true"></span>
        <button class="lineage-toolbar-button" type="button" @click="centerView">
          {{ $t('entryForm.periods.centerView') }}
        </button>
      </div>
    </div>
    <div v-if="!readOnly && pendingLink" class="lineage-pending-link" role="status">
      {{ $t(`entryForm.periods.relation.${pendingLink.relation}`) }} ·
      {{ $t('entryForm.periods.selectNext') }}
      <button type="button" @click="pendingLink = null">
        {{ $t('entryForm.periods.cancelLink') }}
      </button>
    </div>
    <div class="lineage-map-body">
      <aside
        v-if="!readOnly && unstagedNodes.length"
        class="lineage-unstaged"
        :aria-label="$t('entryForm.periods.unstagedTitle')"
      >
        <div class="lineage-unstaged-header">{{ $t('entryForm.periods.unstagedTitle') }}</div>
        <div class="lineage-unstaged-list">
          <HistoricalLineageStageCard
            v-for="node in unstagedNodes"
            :key="node.lineageId"
            :node="cardNode(node)"
            :selected="selectedId === node.lineageId"
            :image="node.flagUrl || currentImage"
            :read-only="true"
            :sidebar="true"
            :context-only="Boolean(node.contextOnly)"
            @select="selectNode(node)"
            @remove="removeSelected(node)"
          />
        </div>
      </aside>
      <div
        ref="viewport"
        class="lineage-viewport graph-canvas-viewport dot-grid-canvas"
        :class="{ 'is-panning': draggingCanvas }"
        @pointerdown="startCanvasPan($event)"
        @pointermove="movePointer"
        @pointerup="endPointer"
        @pointercancel="endPointer"
        @wheel="wheelZoom($event)"
        @dragstart.prevent
        @selectstart.prevent
      >
      <div class="lineage-screen-guides" aria-hidden="true">
        <div
          v-for="guide in screenGuideLines"
          :key="guide.key"
          class="lineage-screen-guide"
          :class="[
            `is-${guide.kind}`,
            { 'is-year-start': guide.isYearStart, 'is-segment': guide.segmentHeight != null }
          ]"
          :style="{
            left: `${guide.x}px`,
            top: guide.segmentTop == null ? undefined : `${guide.segmentTop}px`,
            height: guide.segmentHeight == null ? undefined : `${guide.segmentHeight}px`
          }"
        ></div>
      </div>
      <div ref="world" class="lineage-world" :style="worldStyle">
        <HistoricalLineageEdges
          :edges="edgePaths"
          :present="presentPaths"
          :ends="endPaths"
          :containers="containerShapes"
          :width="worldWidth"
          :height="worldHeight"
        />
        <div
          v-for="node in mapNodes"
          :key="node.lineageId"
          data-canvas-card
          :data-lineage-id="node.lineageId"
          class="lineage-card-position"
          :class="{
            'is-selected': selectedId === node.lineageId,
            'has-container-color': containerColorById.has(String(node.lineageId)),
            'has-state-tab': Boolean(stateTabRole(node)),
            'joined-left': joinedSidesById.left.has(String(node.lineageId)),
            'joined-right': joinedSidesById.right.has(String(node.lineageId))
          }"
          :style="{
            left: `${cardPositions[node.lineageId]?.x || 0}px`,
            top: `${cardPositions[node.lineageId]?.y || 0}px`,
            width: `${cardWidths[node.lineageId] ?? cardWidth}px`,
            zIndex: miniZIndexById.get(String(node.lineageId)),
            '--container-color':
              containerColorById.get(String(node.lineageId)) ||
              containerColorById.get(String(node.containerParent)) ||
              undefined
          }"
        >
          <button
            v-if="miniStageInfo.has(String(node.lineageId))"
            type="button"
            class="lineage-stage-mini"
            :class="{ 'is-current': node.current, 'is-selected': selectedId === node.lineageId }"
            :style="{ height: `${miniStageHeight}px` }"
            :aria-label="node.nameMain || $t('entryForm.periods.stageWithoutName')"
            @click="selectNode(node)"
            @mouseenter="showMiniTooltip(node, $event)"
            @mouseleave="hideMiniTooltip"
          >
            <svg
              v-if="
                innerLinkInfoById.get(String(node.lineageId))?.kind === 'mini' &&
                innerLinkInfoById.get(String(node.lineageId))?.link
              "
              class="lineage-stage-mini-link"
              preserveAspectRatio="none"
              :viewBox="`0 0 ${innerLinkInfoById.get(String(node.lineageId)).width} ${innerLinkInfoById.get(String(node.lineageId)).height}`"
            >
              <line
                v-if="innerLinkInfoById.get(String(node.lineageId)).showLine"
                :x1="innerLinkInfoById.get(String(node.lineageId)).lineX1"
                :y1="innerLinkInfoById.get(String(node.lineageId)).midY"
                :x2="innerLinkInfoById.get(String(node.lineageId)).lineX2"
                :y2="innerLinkInfoById.get(String(node.lineageId)).midY"
                :stroke="innerLinkInfoById.get(String(node.lineageId)).link.color"
                stroke-width="3"
                :stroke-dasharray="
                  innerLinkInfoById.get(String(node.lineageId)).link.dash || undefined
                "
                vector-effect="non-scaling-stroke"
              />
              <path
                v-if="innerLinkInfoById.get(String(node.lineageId)).link.arrow"
                :d="innerLinkInfoById.get(String(node.lineageId)).arrowD"
                :fill="innerLinkInfoById.get(String(node.lineageId)).link.color"
              />
            </svg>
          </button>
          <HistoricalLineageStageCard
            v-else
            :node="cardNode(node)"
            :selected="selectedId === node.lineageId"
            :locked="lockedIds.has(node.lineageId)"
            :target-mode="Boolean(pendingLink && pendingLink.source !== node.lineageId)"
            :image="node.flagUrl || currentImage"
            :read-only="readOnly || isForeignStageNode(node)"
            :context-only="Boolean(node.contextOnly)"
            :project-current="
              multiCurrent && effectiveNodes.some((item) => item.lineageId === node.lineageId)
            "
            :parent-state="stateTabRole(node) === 'sovereign'"
            :container-color="containerColorById.get(String(node.lineageId)) || ''"
            :container-parent-name="stateTabRole(node) === 'constituent' ? containerParentName(node) : ''"
            :container-parent-color="containerParentColor(node)"
            :embedded="true"
            :can-set-project-current="
              Boolean(node.current) || !effectiveLinks.some((link) => link.from === node.lineageId)
            "
            :can-clear-links="effectiveLinks.some((link) => link.from === node.lineageId)"
            @select="selectNode(node)"
            @link="chooseLinkSource(node, $event)"
            @clear-links="clearOutgoingLinks(node)"
            @set-current="setCurrentStage(node)"
            @remove="removeSelected(node)"
          />
          <div
            v-if="innerLinkInfoById.get(String(node.lineageId))?.kind === 'extension'"
            class="lineage-stage-extension"
            :style="{
              left: `${cardContentWidth(node)}px`,
              width: `${innerLinkInfoById.get(String(node.lineageId)).width}px`
            }"
            @click.stop="selectNode(node)"
          >
            <svg
              v-if="innerLinkInfoById.get(String(node.lineageId))?.link"
              class="lineage-stage-extension-link"
              preserveAspectRatio="none"
              :viewBox="`0 0 ${innerLinkInfoById.get(String(node.lineageId)).width} ${innerLinkInfoById.get(String(node.lineageId)).height}`"
            >
              <line
                :x1="innerLinkInfoById.get(String(node.lineageId)).lineX1"
                :y1="innerLinkInfoById.get(String(node.lineageId)).midY"
                :x2="innerLinkInfoById.get(String(node.lineageId)).lineX2"
                :y2="innerLinkInfoById.get(String(node.lineageId)).midY"
                :stroke="innerLinkInfoById.get(String(node.lineageId)).link.color"
                stroke-width="3"
                :stroke-dasharray="
                  innerLinkInfoById.get(String(node.lineageId)).link.dash || undefined
                "
                vector-effect="non-scaling-stroke"
              />
              <path
                v-if="innerLinkInfoById.get(String(node.lineageId)).link.arrow"
                :d="innerLinkInfoById.get(String(node.lineageId)).arrowD"
                :fill="innerLinkInfoById.get(String(node.lineageId)).link.color"
              />
            </svg>
          </div>
          <div
            v-if="containerCoverageById.has(String(node.lineageId))"
            class="lineage-container-coverage"
            :style="{
              left: `${containerCoverageById.get(String(node.lineageId)).left}px`,
              width: `${containerCoverageById.get(String(node.lineageId)).width}px`,
              '--container-color': containerCoverageById.get(String(node.lineageId)).color
            }"
          ></div>
          <div
            v-if="
              !readOnly &&
              !isForeignStageNode(node) &&
              !lockedIds.has(String(node.lineageId)) &&
              !node.contextOnly &&
              (cardWidths[node.lineageId] ?? cardWidth) > cardContentWidth(node) + 1
            "
            class="lineage-resize-handle"
            :style="{ left: `${(cardWidths[node.lineageId] ?? cardWidth) - 7}px` }"
            :title="$t('entryForm.periods.resizeDissolution')"
            :aria-label="$t('entryForm.periods.resizeDissolution')"
            @pointerdown="startResize($event, node)"
          ></div>
        </div>
        <HistoricalLineageEdges
          class="lineage-edges-foreground"
          :edges="edgePaths"
          :width="worldWidth"
          :height="worldHeight"
          foreground
        />
        <div class="lineage-fusion-guide-overlays" aria-hidden="true">
          <div
            v-for="guide in fusionGuideOverlays"
            :key="guide.key"
            class="lineage-fusion-guide-overlay"
            :style="{
              left: `${guide.x}px`,
              top: `${guide.top}px`,
              height: `${guide.height}px`,
              borderLeftWidth: `${guide.borderWidth}px`
            }"
          ></div>
        </div>
      </div>
        <div class="lineage-time-axis" aria-hidden="true">
          <div
            v-for="guide in screenGuides"
            :key="guide.key"
            class="lineage-axis-tick"
            :class="[`is-${guide.kind}`, { 'is-year-start': guide.isYearStart }]"
            :style="{ left: `${guide.x}px` }"
          >
            <span v-if="guide.label" class="lineage-axis-tick-label">{{ guide.label }}</span>
          </div>
        </div>
      </div>
    </div>
    <Teleport to="body">
      <div
        v-if="miniTooltip"
        class="lineage-mini-tooltip-stem"
        :style="{
          left: `${miniTooltip.stemLeft}px`,
          top: `${miniTooltip.stemTop}px`,
          height: `${miniTooltip.stemHeight}px`
        }"
        aria-hidden="true"
      ></div>
      <div
        v-if="miniTooltip"
        ref="miniTooltipEl"
        class="lineage-mini-tooltip"
        :style="{ left: `${miniTooltip.left}px`, top: `${miniTooltip.top}px` }"
        aria-hidden="true"
      >
        <HistoricalLineageStageCard
          :node="cardNode(miniTooltip.node)"
          :image="miniTooltip.node.flagUrl || currentImage"
          :read-only="true"
          :context-only="Boolean(miniTooltip.node.contextOnly)"
        />
      </div>
    </Teleport>
    <section v-if="!readOnly" class="lineage-footer">
      <button
        type="button"
        class="lineage-instructions-toggle"
        :aria-expanded="instructionsOpen"
        @click="instructionsOpen = !instructionsOpen"
      >
        <span>{{ $t('entryForm.periods.instructionsTitle') }}</span>
        <ChevronDownIcon
          class="lineage-instructions-chevron"
          :class="{ 'is-open': instructionsOpen }"
          aria-hidden="true"
        />
      </button>
      <Transition name="grid-expand">
        <div v-if="instructionsOpen" class="lineage-instructions-content grid-expand-transition">
          <ul>
            <li v-for="key in instructionKeys" :key="key">
              {{ $t(`entryForm.periods.instructions.${key}`) }}
            </li>
          </ul>
        </div>
      </Transition>
    </section>
    <div
      v-if="!readOnly && selectedHistoricalNode"
      class="lineage-stage-details"
      :class="{ 'has-preview': $slots.preview }"
    >
      <HistoricalPeriodEditor
        :model-value="selectedId === currentStageId ? currentStage : selectedHistoricalNode"
        :heading="
          $t('entryForm.periods.stageData', {
            name: selectedHistoricalNode.nameMain || $t('entryForm.periods.stageWithoutName')
          })
        "
        :entry-type="entryType"
        :inherited-values="inheritedValues"
        :show-enhanced-image="showEnhancedImage"
        :moderation-editor="moderationEditor"
        :enhanced-image="
          selectedId === currentStageId
            ? currentEnhancedImage
            : selectedHistoricalNode.flagEnhanced || ''
        "
        :stage-number="0"
        :is-current-stage="Boolean(selectedHistoricalNode.current)"
        :dark="dark"
        :micronations-directory="micronationsDirectory"
        :organizations-directory="organizationsDirectory"
        :removable="false"
        @update:model-value="updateDetails"
        @update:enhanced-image="
          selectedId === currentStageId && emit('update:current-enhanced-image', $event)
        "
        @image-change="selectedId === currentStageId && emit('current-image-change', $event)"
        @activate-tooltip="(...args) => emit('activate-tooltip', ...args)"
      />
      <slot name="preview" />
    </div>
  </section>
</template>

<style scoped src="../../styles/components/HistoricalLineageCanvas.css"></style>
