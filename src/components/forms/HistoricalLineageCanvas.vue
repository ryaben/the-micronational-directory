<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import HistoricalPeriodEditor from './HistoricalPeriodEditor.vue'
import HistoricalLineageLinkMenu from './HistoricalLineageLinkMenu.vue'
import HistoricalLineageStageCard from './HistoricalLineageStageCard.vue'
import HistoricalLineageEdges from './HistoricalLineageEdges.vue'
import MultiSelectDropdown from '../settings/MultiSelectDropdown.vue'
import HelpTooltip from '../shared/HelpTooltip.vue'
import AddIcon from '../icons/AddIcon.vue'
import CenterViewIcon from '../icons/CenterViewIcon.vue'
import ChevronDownIcon from '../icons/ChevronDownIcon.vue'
import DownloadIcon from '../icons/DownloadIcon.vue'
import ExportIcon from '../icons/ExportIcon.vue'
import FullscreenToggleIcon from '../icons/FullscreenToggleIcon.vue'
import TrashIcon from '../icons/TrashIcon.vue'
import ZoomInIcon from '../icons/ZoomInIcon.vue'
import ZoomOutIcon from '../icons/ZoomOutIcon.vue'
import { calculateTooltipPosition } from '../../utils/tooltipPosition.js'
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
  HISTORICAL_LINEAGE_EVENT_GUIDE_RELATIONS,
  HISTORICAL_LINEAGE_LAYOUT
} from '../../constants/historicalLineage.js'
import {
  constituentOfDraftList,
  entryLevelConstituentOf
} from '../../utils/constituentOf.js'
import { withConstituentGraphs, withParentGraphs } from '../../utils/constituentGraphs.js'
import {
  buildClippedSovereignContinuityById,
  buildContainerBands,
  buildContainerColorById,
  buildContainerCoverageById,
  buildContainerGroups,
  buildContainerShapes,
  buildInMapConstituentSovereignById,
  buildInMapSovereignTargetsById,
  constituentMembershipActive,
  resolveConstituentParent,
  resolveConstituentParents
} from '../../utils/lineageContainers.js'
import {
  buildLaneBands,
  buildLaneIndexById,
  buildLaneOptions,
  buildLaneOrigins,
  buildTimeAxis,
  containerMetrics as buildContainerMetrics,
  laneCardHeight as computeLaneCardHeight,
  laneCardOffset as computeLaneCardOffset,
  worldHeight as buildWorldHeight
} from '../../utils/lineageLanes.js'
import {
  buildInnerLinkInfoById,
  buildJoinedSidesById,
  buildMiniStageInfo,
  buildMiniZIndexById,
  cardContentWidth as computeCardContentWidth,
  continuityMarkStyle as computeContinuityMarkStyle,
  miniStageHeight as computeMiniStageHeight
} from '../../utils/lineageMinis.js'
import { useLineageStageEditing } from '../../composables/useLineageStageEditing.js'
import { useLineageMapExport } from '../../composables/useLineageMapExport.js'
import { connectedLineageIds, historicalLineageTerminalIds } from '../../utils/historicalLineageGraph.js'
import {
  LINEAGE_DUAL_STATE_TAB_MIN_WIDTH,
  buildStateTabMap,
  coverageLayersFor,
  dateSeconds,
  layoutEndSeconds,
  layoutStartSeconds,
  miniContainerColorFor,
  miniContainerParentFor,
  showMiniStateTabFor,
  stateTabRoleFor
} from '../../utils/historicalLineageLayout.js'

const props = defineProps({
  modelValue: { type: Object, required: true },
  currentStageId: { type: String, required: true },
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
  isPublishedFieldChanged: { type: Function, default: null },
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
  'remove-current-stage',
  'activate-tooltip',
  'current-image-change',
  'select-stage'
])

const graph = ref(props.modelValue)
const { locale } = useI18n()
const selectedId = ref(props.selectedStageId || props.currentStageId)
const pendingLink = ref(null)
const instructionsOpen = ref(false)
const unplacedHelpPosition = ref(null)
const instructionKeys = [
  'stageDefinition',
  'entryScope',
  'addConnectAndEdit',
  'occurrences',
  'relationshipTypes',
  'branchesAndPositioning',
  'importPromoteAndNavigate'
]
const INSTRUCTION_ACTIONS = {
  addStage: { icon: AddIcon, labelKey: 'entryForm.periods.addStage' },
  importStage: { icon: ChevronDownIcon, labelKey: 'entryForm.periods.importStage' },
  link: { glyph: '↗', labelKey: 'entryForm.periods.link' },
  addOccurrence: { icon: AddIcon, labelKey: 'entryForm.periods.addOccurrence' },
  deleteStage: { icon: TrashIcon, labelKey: 'entryForm.periods.deleteStage' },
  zoomIn: { icon: ZoomInIcon, labelKey: 'entryForm.periods.zoomIn' },
  zoomOut: { icon: ZoomOutIcon, labelKey: 'entryForm.periods.zoomOut' },
  center: { icon: CenterViewIcon, labelKey: 'entryForm.periods.center' },
  fullscreen: { icon: FullscreenToggleIcon, labelKey: 'entryForm.periods.fullscreenLabel' },
  downloadMap: { icon: DownloadIcon, labelKey: 'entryForm.periods.downloadMap' }
}
const INSTRUCTION_TOKEN_PATTERN = /\[\[([a-zA-Z]+)\]\]/g

function instructionSegments(key) {
  const text = translate(`entryForm.periods.instructions.${key}`)
  const segments = []
  let cursor = 0
  for (const match of text.matchAll(INSTRUCTION_TOKEN_PATTERN)) {
    const action = INSTRUCTION_ACTIONS[match[1]]
    if (!action) continue
    if (match.index > cursor) segments.push({ text: text.slice(cursor, match.index) })
    segments.push({ action })
    cursor = match.index + match[0].length
  }
  if (cursor < text.length) segments.push({ text: text.slice(cursor) })
  return segments
}
const resizeDrag = ref(null)
const viewport = ref(null)
const world = ref(null)
const workspace = ref(null)
const isFullscreen = ref(false)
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

function syncFullscreenState() {
  isFullscreen.value = document.fullscreenElement === workspace.value
  miniTooltipTeleportTarget.value = document.fullscreenElement || 'body'
}

async function toggleFullscreen() {
  if (!workspace.value) return
  try {
    if (document.fullscreenElement === workspace.value) await document.exitFullscreen()
    else await workspace.value.requestFullscreen()
  } catch (error) {
    console.warn('Could not toggle historical lineage fullscreen:', error)
  }
}

const terminalIds = computed(() => {
  const connected = connectedLineageIds(
    props.currentStageId,
    effectiveNodes.value,
    effectiveLinks.value
  )
  return new Set(
    [...historicalLineageTerminalIds(
      effectiveNodes.value,
      effectiveLinks.value,
      props.currentStageId
    )].filter((id) =>
      connected.has(id) &&
      !effectiveLinks.value.some((link) => String(link.from) === String(id))
    )
  )
})
const currentNode = computed(() => ({
  lineageId: props.currentStageId,
  current: terminalIds.value.has(String(props.currentStageId)),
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
const graphEntryContext = computed(() => props.entryContext ? {
  ...props.entryContext,
  constituentOf: currentConstituentOf.value
} : null)
const renderedGraph = computed(() => {
  if (props.readOnly || !props.entryContext) return graph.value
  const own = {
    nodes: graph.value.nodes,
    links: graph.value.links,
    currentStageId: String(props.currentStageId)
  }
  // Project sibling entries injected into the directory are context for name
  // resolution only — they must not be imported as external sovereign or
  // constituent graphs (a stage can be constituent of another project branch).
  const expansionDirectories = {
    micronations: directories.value.micronations.filter((entry) => !entry.projectPreviewEntry),
    organizations: directories.value.organizations.filter((entry) => !entry.projectPreviewEntry)
  }
  return withParentGraphs(
    withConstituentGraphs(own, props.entryContext, expansionDirectories),
    graphEntryContext.value,
    expansionDirectories
  )
})
const effectiveNodes = computed(() => renderedGraph.value.nodes)
const effectiveLinks = computed(() => renderedGraph.value.links)
function isForeignStageNode(node) {
  return Boolean(node?.containerParent)
}
const currentConstituentOf = computed(() => {
  if (props.currentStage && Object.prototype.hasOwnProperty.call(props.currentStage, 'constituentOf')) {
    return props.currentStage.constituentOf
  }
  const currentPeriod = props.entryContext?.historicalLineage?.stages?.find((stage) => stage.current)?.period
  if (currentPeriod && Object.prototype.hasOwnProperty.call(currentPeriod, 'constituentOf')) {
    return currentPeriod.constituentOf
  }
  return entryLevelConstituentOf(props.entryContext)
})
const displayNodes = computed(() =>
  effectiveNodes.value.map((sourceNode) => {
    const node = !sourceNode.occurrence && String(sourceNode.lineageId) === String(props.currentStageId)
      ? { ...sourceNode, constituentOf: sourceNode.constituentOf ?? currentConstituentOf.value }
      : sourceNode
    const withCurrent = {
      ...node,
      // Injected constituent/parent stages are unreachable from this entry's
      // currentStageId, so terminalIds never marks them — keep the flag the
      // graph builders set (current stage of their own entry).
      current: node.current || terminalIds.value.has(String(node.lineageId))
    }
    if (node.occurrence) {
      const owner = effectiveNodes.value.find((item) =>
        String(item.lineageId) === String(node.occurrenceStageId)
      )
      const ownerReference = owner?.ref
        ? findPeriodById(owner.ref, null, {
            micronations: props.micronationsDirectory,
            organizations: props.organizationsDirectory
          })
        : null
      const ownerPeriod = ownerReference?.period
      return {
        ...withCurrent,
        nameMain: node.nameMain || owner?.nameMain || periodDisplayName(ownerPeriod) || '',
        nameTitle: node.nameTitle || owner?.nameTitle || ownerPeriod?.name?.title || '',
        flagUrl: node.flagUrl || owner?.flagUrl || periodImage(ownerPeriod) || ownerReference?.owner?.flag || ownerReference?.owner?.logo || ''
      }
    }
    if (!node.ref) return withCurrent
    const found = findPeriodById(node.ref, null, {
      micronations: props.micronationsDirectory,
      organizations: props.organizationsDirectory
    })
    const period = found?.period
    if (!period) return withCurrent
    return {
      ...withCurrent,
      nameMain: periodDisplayName(period),
      nameTitle: '',
      from: node.from ?? periodStart(period),
      to: node.to ?? periodEnd(period),
      flagUrl: node.flagUrl || periodImage(period) || found.owner?.flag || found.owner?.logo || ''
    }
  })
)
const containerGroups = computed(() =>
  buildContainerGroups({
    displayNodes: displayNodes.value,
    allNodes: allNodes.value,
    inMapSovereignTargetsById: inMapSovereignTargetsById.value,
    nodeById: nodeById.value,
    currentStageId: props.currentStageId
  })
)
const insideContainerNodes = computed(() => {
  // A constituent answering to several stages of the same sovereign appears
  // in each group's members — dedupe by lineageId for lane packing.
  const seen = new Set()
  return containerGroups.value
    .filter((group) => group.embedded)
    .flatMap((group) => group.members)
    .filter((member) => {
      const id = String(member.lineageId)
      if (seen.has(id)) return false
      seen.add(id)
      return true
    })
})
const hasContainer = computed(() => containerGroups.value.length > 0)
const containerColorById = computed(() =>
  buildContainerColorById({
    containerGroups: containerGroups.value,
    displayNodes: displayNodes.value,
    currentStageId: props.currentStageId
  })
)
const allNodes = computed(() => {
  const currentId = String(currentNode.value.lineageId)
  const nodes = displayNodes.value.map((node) => {
    if (String(node.lineageId) !== currentId) return node
    if (node.occurrence) {
      return {
        ...currentNode.value,
        ...node,
        current: terminalIds.value.has(currentId),
        nameMain: node.nameMain || currentNode.value.nameMain,
        nameTitle: node.nameTitle || currentNode.value.nameTitle,
        flagUrl: currentNode.value.flagUrl || node.flagUrl
      }
    }
    return {
      ...node,
      ...currentNode.value,
      current: terminalIds.value.has(currentId),
      constituentOf: node.constituentOf ?? currentConstituentOf.value
    }
  })
  const ids = new Set(nodes.map((node) => String(node.lineageId)))
  if (!ids.has(currentId)) nodes.push({ ...currentNode.value, current: terminalIds.value.has(currentId), constituentOf: currentConstituentOf.value })
  return nodes
})
const nodeById = computed(() => new Map(allNodes.value.map((node) => [node.lineageId, node])))

const inMapConstituentSovereignById = computed(() =>
  buildInMapConstituentSovereignById({
    allNodes: allNodes.value,
    entries: [...(props.micronationsDirectory || []), ...(props.organizationsDirectory || [])]
  })
)

// In-map sovereign -> constituent stage ids, for container rendering and
// lane ordering. The sovereign node is whichever overlapping node the
// relation resolved to (an occurrence when phases line up with it).
const inMapSovereignTargetsById = computed(() =>
  buildInMapSovereignTargetsById({
    inMapConstituentSovereignById: inMapConstituentSovereignById.value,
    nodeById: nodeById.value
  })
)
const selectedNode = computed(() => nodeById.value.get(selectedId.value) || currentNode.value)
const selectedHistoricalNode = computed(() => selectedNode.value)
const selectedIsCurrentStage = computed(() =>
  String(selectedId.value) === String(props.currentStageId) && !selectedHistoricalNode.value?.occurrence
)
const selectedEditorModel = computed(() =>
  selectedHistoricalNode.value?.occurrence
    ? selectedHistoricalNode.value
    : selectedIsCurrentStage.value
      ? props.currentStage
      : selectedHistoricalNode.value
)
const reusableStageOptions = computed(() => props.reusableStages)
const selectedReusableStageIds = computed(() => [
  ...new Set(graph.value.nodes.map((node) => node.reusableId || node.ref).filter(Boolean))
])
const lockedIds = computed(() => {
  const roots = new Set([...terminalIds.value])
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
      !(node.containerParent && node.containerInside && node.containerKind !== 'parent') &&
      isOnTimeline(node)
  )
  if (
    !nodes.some((node) => String(node.lineageId) === String(props.currentStageId)) &&
    (props.readOnly || layoutStartSeconds(currentNode.value) != null)
  ) {
    nodes.push(currentNode.value)
  }
  return nodes
})

function isOnTimeline(node) {
  if (props.readOnly || node.containerParent) return true
  const hasFoundation = layoutStartSeconds(node) != null
  const hasDissolution = layoutEndSeconds(node) != null
  const hasEndState = hasDissolution || terminalIds.value.has(String(node.lineageId))
  return Boolean(hasFoundation && hasEndState)
}

function hasLineageLink(node) {
  const id = String(node.lineageId)
  return effectiveLinks.value.some(
    (link) => String(link.from) === id || String(link.to) === id
  )
}

function isFreeAgent(node) {
  return (
    String(node.lineageId) !== String(props.currentStageId) &&
    !node.contextOnly &&
    !node.containerParent &&
    !hasLineageLink(node)
  )
}

const mapNodes = computed(() => allNodes.value.filter(isOnTimeline))
const timelineRangeNodes = computed(() =>
  mapNodes.value.filter((node) =>
    // On redirected constituent views the viewed entry's injected stages are
    // the subject of the profile — they bound the time axis together with
    // the borrowed sovereign frame.
    node.isViewedEntry ||
    (!node.containerParent && !node.containerKind && !node.contextOnly)
  )
)
const unstagedNodes = computed(() =>
  props.readOnly
    ? []
    : allNodes.value.filter((node) => !isOnTimeline(node))
)

const timeAxis = computed(() =>
  buildTimeAxis({
    nodes: timelineRangeNodes.value,
    currentStageId: props.currentStageId,
    cardWidth: cardWidth.value,
    hasContainer: hasContainer.value
  })
)

const laneIndexById = computed(() =>
  buildLaneIndexById({
    timeAxis: timeAxis.value,
    layoutNodes: layoutNodes.value,
    insideContainerNodes: insideContainerNodes.value,
    effectiveLinks: effectiveLinks.value,
    inMapSovereignTargetsById: inMapSovereignTargetsById.value,
    hasContainer: hasContainer.value
  })
)

// Lanes the user can pin a split branch to. Sovereign lanes (foreign parent
// stages and the entry's own sovereign branch) are excluded: their first
// `sovereignLaneCount` lanes are pinned before regular branches are assigned.
const laneOptions = computed(() =>
  buildLaneOptions({
    laneIndexById: laneIndexById.value,
    layoutNodes: layoutNodes.value,
    fallbackName: stageFallbackName()
  })
)

const worldWidth = computed(() => timeAxis.value.worldWidth)

const {
  addOccurrence,
  addReusableStage,
  addStage,
  chooseLinkSource,
  chooseSplitLane,
  clearOutgoingLinks,
  removeSelected,
  selectNode,
  startSelectedLink,
  startStageDraft,
  updateReusableStages,
  validateGraph
} = useLineageStageEditing({
  graph,
  selectedId,
  pendingLink,
  selectedHistoricalNode,
  props,
  emit,
  reusableStageOptions,
  laneOptions,
  nodeById,
  commit,
  centerView
})

const laneCardHeight = computed(() => computeLaneCardHeight(cardHeights.value, props.readOnly))
const laneCardOffset = computed(() => computeLaneCardOffset(laneCardHeight.value))

const containerMetrics = computed(() =>
  buildContainerMetrics(hasContainer.value, laneCardOffset.value)
)

const worldHeight = computed(() =>
  buildWorldHeight({
    laneIndexById: laneIndexById.value,
    containerMetrics: containerMetrics.value,
    readOnly: props.readOnly,
    nodeCount: effectiveNodes.value.length
  })
)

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

function showUnplacedHelp(event) {
  const button = event.currentTarget.getBoundingClientRect()
  const tooltipWidth = Math.min(340, window.innerWidth - 24)
  const tooltipHeight = Math.min(window.innerHeight * 0.7, 520)
  unplacedHelpPosition.value = calculateTooltipPosition(
    { x: button.left, y: button.bottom },
    {
      width: tooltipWidth,
      height: tooltipHeight,
      offsetX: 0,
      offsetY: 8
    }
  )
}

const laneOrigins = computed(() =>
  buildLaneOrigins({
    laneIndexById: laneIndexById.value,
    metrics: containerMetrics.value,
    worldHeight: worldHeight.value,
    cardOffset: laneCardOffset.value
  })
)

// Subtle alternating background bands, one per lane, so adjacent lanes are
// easier to tell apart. Lane origins sit `cardOffset` below each band top.
const laneBands = computed(() =>
  buildLaneBands({
    laneOrigins: laneOrigins.value,
    timeAxis: timeAxis.value,
    mapNodes: mapNodes.value,
    cardPositions: cardPositions.value,
    cardWidths: cardWidths.value,
    cardWidth: cardWidth.value,
    worldWidth: worldWidth.value,
    cardOffset: containerMetrics.value?.cardOffset ?? laneCardOffset.value
  })
)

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
  // On redirected constituent views the own (unmarked) nodes are the borrowed
  // sovereign frame — context, not the subject. Temporal guides then come
  // only from the viewed entry's injected branch.
  const hasViewedEntry = allNodes.value.some((node) => node.isViewedEntry)
  const guidedNodeIds = new Set()
  for (const node of allNodes.value) {
    // Externally injected sovereign/constituent stages are partial context —
    // temporal guides only belong to the map's own historical branches. The
    // viewed entry of a redirected profile counts as own: its stages are the
    // subject, not context.
    if (node.containerKind && !node.isViewedEntry) continue
    if (hasViewedEntry && !node.isViewedEntry) continue
    const id = String(node.lineageId)
    if (guidedNodeIds.has(id)) continue
    guidedNodeIds.add(id)
    const start = layoutStartSeconds(node)
    const incomingLinks = effectiveLinks.value.filter(
      (link) => String(link.to) === id
    )
    const beginsHistoricalBranch =
      !node.occurrence &&
      (incomingLinks.length === 0 || incomingLinks.every((link) => link.relation === 'split'))
    if (start != null && beginsHistoricalBranch && !fusionRootIds.value.has(id)) {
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
    if (
      (source?.containerKind && !source?.isViewedEntry) ||
      (target?.containerKind && !target?.isViewedEntry)
    ) continue
    if (hasViewedEntry && !(source?.isViewedEntry && target?.isViewedEntry)) continue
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

  for (const node of [...layoutNodes.value, ...insideContainerNodes.value]) {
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

  return positions
})

const stateTabById = computed(() => {
  return buildStateTabMap({
    nodes: allNodes.value,
    links: effectiveLinks.value,
    hasContainer: hasContainer.value,
    hasInMapSovereign: inMapSovereignTargetsById.value.size > 0,
    inMapSovereignIds: new Set(inMapSovereignTargetsById.value.keys()),
    sovereignStageIds: new Set(containerGroups.value.map((group) => String(group.parentId))),
    isStaged: isOnTimeline
  })
})

function stateTabRole(node) {
  return stateTabRoleFor(stateTabById.value, node)
}

function miniContainerColor(node) {
  return miniContainerColorFor(node, {
    role: stateTabRole(node),
    containerColorById: containerColorById.value,
    containerParentName,
    containerParentColor
  })
}

// Coverage strips are opaque so they fully replace whatever container color
// the card/mini background carries underneath. Full cards are transparent, so
// their strips render below the card; minis have an opaque background, so
// theirs render on top.
function underCoverages(node) {
  return coverageLayersFor(node, {
    isMini: miniStageInfo.value.has(String(node.lineageId)),
    coverages: containerCoverageById.value.get(String(node.lineageId)) || []
  }).under
}
function overCoverages(node) {
  return coverageLayersFor(node, {
    isMini: miniStageInfo.value.has(String(node.lineageId)),
    coverages: containerCoverageById.value.get(String(node.lineageId)) || []
  }).over
}
function miniContainerParent(node) {
  return miniContainerParentFor(node, {
    role: stateTabRole(node),
    containerParentName,
    containerParentColor,
    miniWidth: miniStageInfo.value.get(String(node.lineageId))?.width || 0
  })
}

function showMiniStateTab(node) {
  return showMiniStateTabFor(node, {
    role: stateTabRole(node),
    miniWidth: miniStageInfo.value.get(String(node.lineageId))?.width || 0
  })
}

const miniStageInfo = computed(() =>
  buildMiniStageInfo({
    allNodes: allNodes.value,
    currentStageId: props.currentStageId,
    timeAxis: timeAxis.value,
    laneIndexById: laneIndexById.value,
    cardPositions: cardPositions.value,
    cardWidth: cardWidth.value
  })
)
const miniZIndexById = computed(() => buildMiniZIndexById(miniStageInfo.value))
const miniStageHeight = computed(() =>
  computeMiniStageHeight(cardHeights.value, miniStageInfo.value)
)

function cardContentWidth(node) {
  return computeCardContentWidth(node, { readOnly: props.readOnly, cardWidth: cardWidth.value })
}

function continuityMarkStyle(node, side) {
  return computeContinuityMarkStyle(node, side, {
    innerLinkInfoById: innerLinkInfoById.value,
    cardWidths: cardWidths.value,
    cardWidth: cardWidth.value,
    readOnly: props.readOnly
  })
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
    const spanPx = Math.max(0, axis.xFor(end) - position.x)
    const maxRight = isForeignStageNode(node) ? axis.xFor(axis.axisMax) : axis.worldWidth - 20
    const maxWidth = Math.max(contentWidth, maxRight - position.x)
    widths[id] =
      spanPx > contentWidth + 24 ? Math.min(spanPx, maxWidth) : contentWidth
  }
  return widths
})

const clippedSovereignContinuityById = computed(() =>
  buildClippedSovereignContinuityById({ allNodes: allNodes.value, timeAxis: timeAxis.value })
)

const joinedSidesById = computed(() =>
  buildJoinedSidesById({
    effectiveLinks: effectiveLinks.value,
    laneIndexById: laneIndexById.value,
    cardPositions: cardPositions.value,
    nodeById: nodeById.value,
    timeAxis: timeAxis.value,
    cardWidths: cardWidths.value,
    cardWidth: cardWidth.value
  })
)

const innerLinkInfoById = computed(() =>
  buildInnerLinkInfoById({
    miniStageInfo: miniStageInfo.value,
    miniStageHeight: miniStageHeight.value,
    cardWidths: cardWidths.value,
    cardHeights: cardHeights.value,
    currentStageId: props.currentStageId,
    currentCardHeight: currentCardHeight.value,
    nodeById: nodeById.value,
    effectiveLinks: effectiveLinks.value,
    laneIndexById: laneIndexById.value,
    joinedSides: joinedSidesById.value,
    readOnly: props.readOnly,
    cardWidth: cardWidth.value
  })
)
const miniTooltip = ref(null)
const miniTooltipEl = ref(null)
// Teleported overlays must live inside the fullscreen element: the browser
// top layer hides anything teleported to body while fullscreen is active.
const miniTooltipTeleportTarget = ref('body')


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

const containerBands = computed(() =>
  buildContainerBands({
    containerGroups: containerGroups.value,
    nodeById: nodeById.value,
    cardPositions: cardPositions.value,
    cardHeights: cardHeights.value,
    cardWidths: cardWidths.value,
    cardWidth: cardWidth.value,
    timeAxis: timeAxis.value,
    entryContext: props.entryContext
  })
)

const containerShapes = computed(() =>
  buildContainerShapes({
    containerBands: containerBands.value,
    cardWidths: cardWidths.value,
    cardWidth: cardWidth.value
  })
)

const containerCoverageById = computed(() =>
  buildContainerCoverageById(containerBands.value)
)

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
  const index = graph.value.nodes.findIndex((node) => node.lineageId === selectedId.value)
  const existing = index >= 0 ? graph.value.nodes[index] : null
  if (existing?.contextOnly) return
  if (!existing?.occurrence && selectedId.value === props.currentStageId) {
    emit('update:current-stage', value)
    return
  }
  if (!existing) return
  graph.value.nodes[index] = existing.occurrence
    ? {
        ...existing,
        from: value.from,
        to: value.to,
        uncertain: value.uncertain || [],
        memberships: [...(value.memberships || [])],
        constituentOf: constituentOfDraftList(value.constituentOf)
      }
    : { ...value, lineageId: selectedId.value }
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

const constituentParentContext = () => ({
  nodeById: nodeById.value,
  allNodes: allNodes.value,
  inMapConstituentSovereignById: inMapConstituentSovereignById.value,
  containerColorById: containerColorById.value
})

function containerParentName(node) {
  const role = stateTabRole(node)
  if (role !== 'constituent' && role !== 'sovereign') return ''
  return resolveConstituentParent(node, constituentParentContext())?.name || ''
}

function containerParentColor(node) {
  const role = stateTabRole(node)
  if (role !== 'constituent' && role !== 'sovereign') return ''
  return resolveConstituentParent(node, constituentParentContext())?.color || ''
}

function cardContainerParents(node) {
  const role = stateTabRole(node)
  if (role !== 'constituent' && role !== 'sovereign') return []
  const parents = resolveConstituentParents(node, constituentParentContext())
  if (role === 'sovereign' && (cardWidths.value[String(node.lineageId)] ?? cardWidth.value) < LINEAGE_DUAL_STATE_TAB_MIN_WIDTH) {
    return []
  }
  return parents
}

function updateCardPositions() {
  if (!world.value) return
  const bounds = world.value.getBoundingClientRect()
  const cardElements = [...world.value.querySelectorAll('[data-lineage-id]')]
  const nextHeights = {}
  for (const element of cardElements) {
    const id = element.dataset.lineageId
    const rect = (element.querySelector('.lineage-stage-card') || element).getBoundingClientRect()
    if (id && rect.height > 0) nextHeights[id] = Math.round(rect.height / (zoom.value || 1))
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
    if (rect.height > 0) currentCardHeight.value = Math.round(rect.height / (zoom.value || 1))
  }
  const axis = timeAxis.value
  const { laneOf } = laneIndexById.value
  const branchGroups = new Map()
  for (const link of effectiveLinks.value) {
    if (link.relation === 'split') {
      const key = `split:${String(link.from)}`
      if (!branchGroups.has(key)) branchGroups.set(key, [])
      branchGroups.get(key).push(link)
    } else if (link.relation === 'fusion') {
      const key = `fusion:${String(link.to)}`
      if (!branchGroups.has(key)) branchGroups.set(key, [])
      branchGroups.get(key).push(link)
    }
  }
  const branchOffsets = new Map()
  for (const [key, links] of branchGroups) {
    const relation = key.startsWith('split:') ? 'split' : 'fusion'
    const sorted = [...links].sort((a, b) =>
      String(relation === 'split' ? a.to : a.from)
        .localeCompare(String(relation === 'split' ? b.to : b.from))
    )
    sorted.forEach((link, branchIndex) => {
      branchOffsets.set(
        `${link.from}-${link.to}`,
        (branchIndex - (sorted.length - 1) / 2) * 8
      )
    })
  }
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
    const targetEdgeX = worldLeft - 1.5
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
      const fanOffset = branchOffsets.get(`${link.from}-${link.to}`) || 0
      const sourceY = y1 + (link.relation === 'split' ? fanOffset : 0)
      const targetY = centerY + (link.relation === 'fusion' ? fanOffset : 0)
      const rawEventX = eventSeconds != null ? axis.xFor(eventSeconds) : null
      const eventInsideTarget =
        rawEventX != null &&
        Number.isFinite(rawEventX) &&
        rawEventX > worldLeft + 14 &&
        rawEventX < worldRight - 14
      if (eventInsideTarget) {
        // The event happens while the target stage already exists: contact the
        // card's top/bottom edge at the event's time position instead of the
        // left edge, which would read as the target's foundation date.
        const contactEdgeX = Math.min(
          worldRight - 10,
          Math.max(worldLeft + 10, rawEventX + (link.relation === 'fusion' ? fanOffset : 0))
        )
        const contactEdgeY = sourceY - centerY <= 0 ? top - 1 : bottom + 1
        const direction = contactEdgeX >= x1 ? 1 : -1
        const handle = Math.min(140, Math.abs(contactEdgeX - x1) * 0.45)
        const vHandle = Math.min(60, Math.abs(contactEdgeY - sourceY) * 0.4)
        const c1x = x1 + direction * handle
        const c2y = contactEdgeY + (contactEdgeY < sourceY ? vHandle : -vHandle)
        if (![x1, sourceY, contactEdgeX, contactEdgeY, c1x, c2y].every(Number.isFinite)) return []
        d = `M ${x1} ${sourceY} C ${c1x} ${sourceY}, ${contactEdgeX} ${c2y}, ${contactEdgeX} ${contactEdgeY}`
      } else {
        const branchTargetX = targetEdgeX
        const horizontalGap = branchTargetX - x1
        const direction = horizontalGap >= 0 ? 1 : -1
        const handle = Math.min(140, Math.abs(horizontalGap) * 0.45)
        const c1x = x1 + direction * handle
        const c2x = branchTargetX - direction * handle
        if (![x1, sourceY, branchTargetX, targetY, c1x, c2x].every(Number.isFinite)) return []
        d = `M ${x1} ${sourceY} C ${c1x} ${sourceY}, ${c2x} ${targetY}, ${branchTargetX} ${targetY}`
      }
      guideX = eventSeconds != null
        ? Math.min(axis.worldWidth, Math.max(0, axis.xFor(eventSeconds)))
        : contactX
      return [{
        id: `${link.from}-${link.to}-${index}`,
        relation: link.relation || 'continuity',
        label: linkLabel,
        d,
        showArrow: laneOf.get(String(link.from)) === laneOf.get(String(link.to)),
        guideX
      }]
    } else if (Math.abs(laneOffset) < 40) {
      if (worldLeft <= x1 + 2) return []
      if (targetEdgeX <= x1 + 2) return []
      const horizontalGap = targetEdgeX - x1
      const bend = Math.min(
        horizontalGap * 0.45,
        Math.max(35, Math.abs(centerY - y1) * 0.4)
      )
      if (![x1, y1, worldLeft, centerY].every(Number.isFinite)) return []
      d = `M ${x1} ${y1} C ${x1 + bend} ${y1}, ${targetEdgeX - bend} ${centerY}, ${targetEdgeX} ${centerY}`
      if (HISTORICAL_LINEAGE_EVENT_GUIDE_RELATIONS.has(link.relation || 'continuity') && eventSeconds != null) {
        guideX = Math.min(axis.worldWidth, Math.max(0, axis.xFor(eventSeconds)))
      }
    } else {
      const edgeY = laneOffset > 0 ? top : bottom
      const horizontalGap = targetEdgeX - x1
      const direction = horizontalGap >= 0 ? 1 : -1
      const handle = Math.min(140, Math.abs(horizontalGap) * 0.45)
      const c1x = x1 + direction * handle
      const c2x = targetEdgeX - direction * handle
      if (![x1, y1, targetEdgeX, edgeY, c1x, c2x].every(Number.isFinite)) return []
      d = `M ${x1} ${y1} C ${c1x} ${y1}, ${c2x} ${edgeY}, ${targetEdgeX} ${edgeY}`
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
          showArrow: laneOf.get(String(link.from)) === laneOf.get(String(link.to)),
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
        showArrow: laneOf.get(String(link.from)) === laneOf.get(String(link.to)),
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
    if (isForeignStageNode(node) || node.containerKind || node.contextOnly) continue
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
    if (isForeignStageNode(node) || node.containerKind || node.contextOnly) continue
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

let edgeUpdateQueued = false
function updateEdges() {
  if (edgeUpdateQueued) return
  edgeUpdateQueued = true
  nextTick(() => {
    edgeUpdateQueued = false
    updateCardPositions()
  })
}

const {
  branchExportTargets,
  canExportCanvas,
  downloadMap,
  exportCanvasImage,
  exportFileSlug,
  exportingImage
} = useLineageMapExport({
  allNodes,
  currentNode,
  props,
  graph,
  viewport,
  world,
  mapNodes
})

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

function keepSelectedCardVisible() {
  const id = String(selectedId.value || '')
  const position = cardPositions.value[id]
  const viewportElement = viewport.value
  if (!id || !position || !viewportElement) return

  const width = cardWidths.value[id] ?? cardWidth.value
  const height = cardHeights.value[id] || 170
  const scale = Number.isFinite(zoom.value) && zoom.value > 0 ? zoom.value : 1
  const bounds = viewportElement.getBoundingClientRect()
  const left = position.x * scale + offset.value.x
  const top = position.y * scale + offset.value.y
  const right = left + width * scale
  const bottom = top + height * scale
  const margin = 24
  if (
    left >= margin && top >= margin &&
    right <= bounds.width - margin && bottom <= bounds.height - margin
  ) return

  offset.value = {
    x: (bounds.width - width * scale) / 2 - position.x * scale,
    y: (bounds.height - height * scale) / 2 - position.y * scale
  }
  updateEdges()
}

onMounted(() => {
  document.addEventListener('fullscreenchange', syncFullscreenState)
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
watch(
  () => props.currentStageId,
  (id) => {
    if (id) selectedId.value = String(id)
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
watch([mapNodes, cardPositions, cardWidths], updateEdges, { flush: 'post' })
watch([cardPositions, selectedId], () => nextTick(keepSelectedCardVisible), { flush: 'post' })
onBeforeUnmount(() => {
  resizeObserver?.disconnect()
  document.removeEventListener('fullscreenchange', syncFullscreenState)
})

defineExpose({ validateGraph })
</script>

<template>
  <section
    class="lineage-workspace"
    :class="{
      'lineage-workspace--read-only': readOnly,
      'lineage-workspace--expanded-read-only': expandedReadOnly,
      'lineage-workspace--fullscreen': isFullscreen
    }"
    :aria-label="$t('entryForm.periods.title')"
  >
    <div ref="workspace" class="lineage-canvas-shell" :class="{ 'lineage-canvas-shell--fullscreen': isFullscreen }">
    <div class="lineage-toolbar" role="toolbar" :aria-label="$t('entryForm.periods.canvasTools')">
      <button
        v-if="!readOnly"
        class="lineage-toolbar-button lineage-add-button"
        type="button"
        @click="addStage"
      >
        <AddIcon class="lineage-toolbar-icon" aria-hidden="true" />
        <span>{{ $t('entryForm.periods.addStage') }}</span>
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
      <button
        class="lineage-toolbar-button"
        type="button"
        :title="$t('entryForm.periods.downloadMap')"
        @click="downloadMap"
      >
        <DownloadIcon class="lineage-toolbar-icon" aria-hidden="true" />
        <span>{{ $t('entryForm.periods.downloadMap') }}</span>
      </button>
      <button
        class="lineage-toolbar-button"
        type="button"
        :disabled="!canExportCanvas || exportingImage"
        :title="$t('entryForm.periods.exportImage')"
        @click="exportCanvasImage"
      >
        <ExportIcon class="lineage-toolbar-icon" aria-hidden="true" />
        <span>{{ $t(exportingImage ? 'entryForm.periods.exportingImage' : 'entryForm.periods.exportImage') }}</span>
      </button>
      <div class="lineage-toolbar-spacer"></div>
      <div class="lineage-zoom-actions">
        <button
          class="lineage-toolbar-button lineage-zoom-button"
          type="button"
          :aria-label="$t('entryForm.periods.zoomOut')"
          @click="zoomAt(1 / 1.12)"
        >
          <ZoomOutIcon class="lineage-toolbar-icon" aria-hidden="true" />
        </button>
        <span class="lineage-zoom-label">{{ zoomLabel }}</span>
        <button
          class="lineage-toolbar-button lineage-zoom-button"
          type="button"
          :aria-label="$t('entryForm.periods.zoomIn')"
          @click="zoomAt(1.12)"
        >
          <ZoomInIcon class="lineage-toolbar-icon" aria-hidden="true" />
        </button>
        <span class="lineage-toolbar-divider" aria-hidden="true"></span>
        <button class="lineage-toolbar-button lineage-center-button" type="button" @click="centerView">
          <CenterViewIcon class="lineage-toolbar-icon" aria-hidden="true" />
          {{ $t('entryForm.periods.center') }}
        </button>
        <button
          class="lineage-toolbar-button lineage-fullscreen-button"
          type="button"
          :aria-label="$t(isFullscreen ? 'entryForm.periods.exitFullscreen' : 'entryForm.periods.enterFullscreen')"
          :title="$t(isFullscreen ? 'entryForm.periods.exitFullscreen' : 'entryForm.periods.enterFullscreen')"
          @click="toggleFullscreen"
        >
          <FullscreenToggleIcon class="lineage-toolbar-icon" :fullscreen="isFullscreen" aria-hidden="true" />
          <span>{{ $t('entryForm.periods.fullscreenLabel') }}</span>
        </button>
      </div>
    </div>
    <div v-if="!readOnly && pendingLink" class="lineage-pending-link" role="status">
      <strong>{{ nodeById.get(String(pendingLink.source))?.nameMain || stageFallbackName() }}</strong>
      → {{ $t(`entryForm.periods.relation.${pendingLink.relation}`) }} ·
      {{ $t(pendingLink.step === 'lane' ? 'entryForm.periods.chooseLane' : 'entryForm.periods.selectNext') }}
      <button type="button" @click="pendingLink = null">
        {{ $t('entryForm.periods.cancelLink') }}
      </button>
    </div>
    <div v-if="!readOnly && pendingLink?.step === 'lane'" class="lineage-lane-picker" role="group" :aria-label="$t('entryForm.periods.chooseLane')">
      <button
        v-for="option in laneOptions"
        :key="option.lane"
        type="button"
        class="lineage-lane-option"
        @click="chooseSplitLane(option.lane)"
      >
        {{ option.label }}
      </button>
      <button type="button" class="lineage-lane-option lineage-lane-option--new" @click="chooseSplitLane(null)">
        {{ $t('entryForm.periods.newLane') }}
      </button>
    </div>
    <div class="lineage-map-body">
      <aside
        v-if="!readOnly && unstagedNodes.length"
        class="lineage-unstaged"
        :aria-label="$t('entryForm.periods.unstagedTitle')"
      >
        <div class="lineage-unstaged-header">
          <span>{{ $t('entryForm.periods.unstagedTitle') }}</span>
          <button
            type="button"
            class="lineage-unstaged-help"
            :aria-label="$t('entryForm.periods.unstagedHelpTitle')"
            :title="$t('entryForm.periods.unstagedHelpTitle')"
            @click="showUnplacedHelp"
          >
            <img src="/images/info.png" :alt="$t('entryForm.info')" />
          </button>
        </div>
        <HelpTooltip
          v-if="unplacedHelpPosition"
          :position="unplacedHelpPosition"
          :title="$t('entryForm.periods.unstagedHelpTitle')"
          :help-text="$t('entryForm.periods.unstagedHelp')"
          @closed-tooltip="unplacedHelpPosition = null"
        />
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
            @link="chooseLinkSource(node, $event)"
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
        <div
          v-for="band in laneBands"
          :key="`lane-band-${band.index}`"
          class="lineage-lane-band"
          :class="{ 'is-alt': band.index % 2 === 1 }"
          :style="{ top: `${band.top}px`, height: `${band.height}px`, width: `${band.width}px` }"
        ></div>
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
            'joined-left': joinedSidesById.left.has(String(node.lineageId)),
            'joined-right': joinedSidesById.right.has(String(node.lineageId))
          }"
          :style="{
            left: `${cardPositions[node.lineageId]?.x || 0}px`,
            top: `${cardPositions[node.lineageId]?.y || 0}px`,
            width: `${cardWidths[node.lineageId] ?? cardWidth}px`,
            zIndex:
              selectedId === node.lineageId
                ? 1200
                : isFreeAgent(node)
                  ? 1100
                  : miniZIndexById.get(String(node.lineageId)) || 1,
            '--container-color':
              containerColorById.get(String(node.lineageId)) ||
              containerColorById.get(String(node.containerParent)) ||
              undefined
          }"
        >
          <div
            v-for="(coverage, coverageIndex) in underCoverages(node)"
            :key="`container-coverage-under-${node.lineageId}-${coverageIndex}`"
            class="lineage-container-coverage"
            :style="{
              left: `${coverage.left}px`,
              width: `${coverage.width}px`,
              '--container-color': coverage.color
            }"
          ></div>
          <span
            v-if="node.truncatedBefore"
            class="lineage-external-continuation-mark is-before"
            :style="{ top: `${laneCardHeight / 2}px` }"
            aria-hidden="true"
          >[...]</span>
          <span
            v-if="node.truncatedAfter"
            class="lineage-external-continuation-mark is-after"
            :style="{ top: `${laneCardHeight / 2}px` }"
            aria-hidden="true"
          >[...]</span>
          <button
            v-if="miniStageInfo.has(String(node.lineageId))"
            type="button"
            class="lineage-stage-mini"
            :class="{
              'is-current': node.current,
              'is-selected': selectedId === node.lineageId,
              'has-container': stateTabRole(node) === 'sovereign' && Boolean(miniContainerColor(node))
            }"
            :style="{
              height: `${miniStageHeight}px`,
              '--container-color': miniContainerColor(node) || '#8b5cf6'
            }"
            :aria-label="node.nameMain || $t('entryForm.periods.stageWithoutName')"
            @click="selectNode(node)"
            @mouseenter="showMiniTooltip(node, $event)"
            @mouseleave="hideMiniTooltip"
          >
            <span
              v-if="showMiniStateTab(node)"
              class="lineage-mini-state-tabs"
            >
              <span
                v-if="stateTabRole(node) === 'sovereign'"
                class="lineage-mini-state-tab"
                :style="{ '--container-color': containerColorById.get(String(node.lineageId)) || containerColorById.get(String(node.containerParent)) || '#8b5cf6' }"
                :title="$t('entryForm.periods.sovereignLabel')"
              >{{ $t('entryForm.periods.sovereignLabel') }}</span>
              <span
                v-if="stateTabRole(node) === 'constituent' || miniContainerParent(node).name"
                class="lineage-mini-state-tab"
                :style="{ '--container-color': (stateTabRole(node) === 'constituent' ? containerParentColor(node) : miniContainerParent(node).color) || '#8b5cf6' }"
                :title="stateTabRole(node) === 'constituent'
                  ? $t('entryForm.periods.constituentOf', { name: containerParentName(node) })
                  : $t('entryForm.periods.constituentOf', { name: miniContainerParent(node).name })"
              >{{ $t('entryForm.periods.constituentLabel') }}</span>
            </span>
            <span
              v-for="(coverage, coverageIndex) in overCoverages(node)"
              :key="`container-coverage-${node.lineageId}-${coverageIndex}`"
              class="lineage-container-coverage"
              :style="{
                left: `${coverage.left}px`,
                width: `${coverage.width}px`,
                '--container-color': coverage.color
              }"
            ></span>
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
            :parent-state="stateTabRole(node) === 'sovereign'"
            :container-color="
              containerColorById.get(String(node.lineageId)) ||
              containerColorById.get(String(node.containerParent)) ||
              ''
            "
            :container-parents="cardContainerParents(node)"
            :embedded="true"
            :removable="true"
            :can-clear-links="effectiveLinks.some((link) => link.from === node.lineageId)"
            :can-add-occurrence="!readOnly && !node.contextOnly && !node.containerParent"
            @select="selectNode(node)"
            @link="chooseLinkSource(node, $event)"
            @clear-links="clearOutgoingLinks(node)"
            @remove="removeSelected(node)"
            @add-occurrence="addOccurrence(node)"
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
          <template v-for="side in ['before', 'after']" :key="`sovereign-continuity-${node.lineageId}-${side}`">
            <span
              v-if="clippedSovereignContinuityById.get(String(node.lineageId))?.[side]"
              class="lineage-sovereign-continuity-mark"
              :class="`is-${side}`"
              :style="continuityMarkStyle(node, side)"
              aria-hidden="true"
            >[...]</span>
          </template>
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
    </div>
    <Teleport :to="miniTooltipTeleportTarget">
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
              <template v-for="(segment, index) in instructionSegments(key)" :key="index">
                <span v-if="segment.action" class="lineage-instruction-action">
                  <component :is="segment.action.icon" v-if="segment.action.icon" class="lineage-instruction-icon" aria-hidden="true" />
                  <span v-else class="lineage-instruction-glyph" aria-hidden="true">{{ segment.action.glyph }}</span>
                  {{ $t(segment.action.labelKey) }}
                </span>
                <template v-else>{{ segment.text }}</template>
              </template>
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
        :model-value="selectedEditorModel"
        :heading="
          $t('entryForm.periods.stageData', {
            name: selectedHistoricalNode.nameMain || $t('entryForm.periods.stageWithoutName')
          })
        "
        :entry-type="entryType"
        :inherited-values="inheritedValues"
        :show-enhanced-image="showEnhancedImage"
        :moderation-editor="moderationEditor"
        :is-published-field-changed="isPublishedFieldChanged"
        :enhanced-image="
          selectedIsCurrentStage
            ? currentEnhancedImage
            : selectedHistoricalNode.flagEnhanced || ''
        "
        :stage-number="0"
        :is-current-stage="selectedIsCurrentStage"
        :occurrence-mode="Boolean(selectedHistoricalNode.occurrence)"
        :dark="dark"
        :micronations-directory="micronationsDirectory"
        :organizations-directory="organizationsDirectory"
        :removable="false"
        @update:model-value="updateDetails"
        @update:enhanced-image="
          selectedIsCurrentStage && emit('update:current-enhanced-image', $event)
        "
        @image-change="selectedIsCurrentStage && emit('current-image-change', $event)"
        @activate-tooltip="(...args) => emit('activate-tooltip', ...args)"
      >
        <template #actions>
          <div
            v-if="!selectedHistoricalNode.contextOnly && !isForeignStageNode(selectedHistoricalNode) && !selectedHistoricalNode.system"
            class="lineage-stage-form-actions"
            role="toolbar"
            :aria-label="$t('entryForm.periods.stageActions')"
          >
            <button
              type="button"
              class="lineage-stage-form-action"
              @click="addOccurrence(selectedHistoricalNode)"
            ><AddIcon aria-hidden="true" />{{ $t('entryForm.periods.addOccurrence') }}</button>
            <HistoricalLineageLinkMenu
              :can-clear-links="graph.links.some((link) => String(link.from) === String(selectedHistoricalNode.lineageId))"
              @link="startSelectedLink"
              @clear-links="clearOutgoingLinks(selectedHistoricalNode)"
            />
            <button
              v-if="!selectedHistoricalNode.contextOnly && !isForeignStageNode(selectedHistoricalNode)"
              type="button"
              class="lineage-stage-form-action is-danger"
              @click="removeSelected(selectedHistoricalNode)"
            ><TrashIcon aria-hidden="true" />{{ $t('entryForm.periods.deleteStage') }}</button>
          </div>
        </template>
      </HistoricalPeriodEditor>
      <slot name="preview" />
    </div>
  </section>
</template>

<style scoped src="../../styles/components/HistoricalLineageCanvas.css"></style>
