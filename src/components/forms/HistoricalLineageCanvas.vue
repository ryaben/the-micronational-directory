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
import { createFirestoreStyleId } from '../../utils/firestoreStyleId.js'
import { calculateTooltipPosition } from '../../utils/tooltipPosition.js'
import { translate, useI18n } from '../../i18n.js'
import { notify } from '@kyvg/vue3-notification'
import { createLineageMapImage } from '../../utils/lineageMapExport.js'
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
import {
  constituentOfDraftList,
  constituentOfMatchesEntry,
  constituentRelationPhases,
  entryIdentityKeys,
  entryLevelConstituentOf,
  normalizeConstituentOfList,
  rangesOverlap
} from '../../utils/constituentOf.js'
import { withConstituentGraphs, withParentGraphs } from '../../utils/constituentGraphs.js'
import { connectedLineageIds, historicalLineageTerminalIds } from '../../utils/historicalLineageGraph.js'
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
      current: terminalIds.value.has(String(node.lineageId))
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
const containerGroups = computed(() => {
  const groups = new Map()
  for (const node of displayNodes.value.filter((item) =>
    item.containerParent && item.containerInside && item.containerKind === 'constituent'
  )) {
    const key = String(node.containerParent)
    if (!groups.has(key)) groups.set(key, { members: [], embedded: true })
    groups.get(key).members.push(node)
  }
  const sovereignNodes = displayNodes.value.filter((node) =>
    node.containerKind === 'parent' && node.containerInside && node.constituentEntry
  )
  const sovereignEntries = new Map()
  for (const node of sovereignNodes) {
    const key = String(node.constituentEntry.id || node.constituentEntry.directoryId || node.constituentEntryName)
    if (!sovereignEntries.has(key)) sovereignEntries.set(key, [])
    sovereignEntries.get(key).push(node)
  }
  for (const parentStages of sovereignEntries.values()) {
    const parentStage = parentStages.find((node) => node.current || node.constituentIsCurrent) || parentStages[0]
    // The current stage is synthesized into `allNodes`; it is not part of the
    // persisted historical graph nodes. Include it so live edits can contribute
    // membership phases before the entry is saved.
    const members = allNodes.value.flatMap((node) => {
      if (node.containerParent || node.containerKind || !node.constituentOf) return []
      const relation = normalizeConstituentOfList(node.constituentOf).find((item) =>
        constituentOfMatchesEntry(item, parentStage.constituentEntry)
      )
      if (!relation) return []
      const range = { start: layoutStartSeconds(node), end: layoutEndSeconds(node) }
      const phases = constituentRelationPhases(relation).filter((phase) =>
        rangesOverlap(range.start, range.end, phase.from, phase.to)
      )
      return phases.length ? [{ ...node, constituentRelation: { ...relation, phases } }] : []
    })
    if (members.length) groups.set(String(parentStage.lineageId), { members, embedded: false })
  }
  // In-map sovereigns (a stage/occurrence of this project that is sovereign
  // over a stage of another branch) get the same container treatment as
  // imported sovereigns: a band around sovereign and members plus phased
  // coverage painted on each constituent card.
  for (const [sovereignId, constIds] of inMapSovereignTargetsById.value) {
    const sovereignNode = nodeById.value.get(sovereignId)
    if (!sovereignNode) continue
    const existing = groups.get(sovereignId)
    const sovereignStart = layoutStartSeconds(sovereignNode)
    const sovereignEnd = layoutEndSeconds(sovereignNode)
    const members = []
    for (const constId of constIds) {
      const member = allNodes.value.find((node) => String(node.lineageId) === constId)
      if (!member || (existing && existing.members.some((item) => String(item.lineageId) === constId))) continue
      const memberStart = layoutStartSeconds(member)
      const memberEnd = layoutEndSeconds(member)
      const phases = normalizeConstituentOfList(member.constituentOf)
        .flatMap((relation) => constituentRelationPhases(relation))
        .map((phase) => ({
          from: phase.from == null ? null : Math.max(phase.from, memberStart ?? -Infinity, sovereignStart ?? -Infinity),
          to: phase.to == null ? null : Math.min(phase.to, memberEnd ?? Infinity, sovereignEnd ?? Infinity)
        }))
        .filter((phase) =>
          (phase.from ?? -Infinity) < (phase.to ?? Infinity)
        )
      if (!phases.length) continue
      members.push({ ...member, constituentRelation: { phases } })
    }
    if (!members.length) continue
    if (existing) existing.members.push(...members)
    else groups.set(sovereignId, { members, embedded: false })
  }
  return [...groups.entries()]
    .sort(([a], [b]) =>
      a === String(props.currentStageId)
        ? -1
        : b === String(props.currentStageId)
          ? 1
          : a.localeCompare(b)
    )
    .map(([parentId, group], index) => ({
      parentId,
      ...group,
      color: HISTORICAL_PARENT_CONTAINER_COLORS[index % HISTORICAL_PARENT_CONTAINER_COLORS.length]
    }))
})
const insideContainerNodes = computed(() =>
  containerGroups.value.filter((group) => group.embedded).flatMap((group) => group.members)
)
const hasContainer = computed(() => containerGroups.value.length > 0)
const containerColorById = computed(() => {
  const map = new Map()
  for (const group of containerGroups.value) {
    map.set(group.parentId, group.color)
    if (group.parentId === String(props.currentStageId)) {
      for (const node of displayNodes.value) {
        if (!node.containerParent && !node.containerKind) {
          map.set(String(node.lineageId), group.color)
        }
      }
    }
  }
  for (const node of displayNodes.value) {
    if (node.containerKind === 'parent' && node.constituentEntry) {
      const relationGroup = containerGroups.value.find((group) =>
        group.members.some((member) =>
          normalizeConstituentOfList(member.constituentOf).some((relation) =>
            constituentOfMatchesEntry(relation, node.constituentEntry)
          )
        )
      )
      if (relationGroup) map.set(String(node.lineageId), relationGroup.color)
    }
  }
  return map
})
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

// Stage-level `constituentOf` can reference another branch of the merged
// project graph — an entryId (like the primary entry's) or a stage id — rather
// than a directory entry. Resolve each relation to the overlapping node so the
// map can order the sovereign's lane above its constituents, mirroring the
// imported-sovereign container layout.
const inMapConstituentSovereignById = computed(() => {
  const candidates = allNodes.value.filter(
    (node) => !node.containerParent && !node.containerKind && !node.contextOnly && !node.system
  )
  const byId = new Map(candidates.map((node) => [String(node.lineageId), node]))
  const ownerEntryId = (node) => {
    if (node.entryId) return String(node.entryId)
    if (node.occurrence) {
      return String(byId.get(String(node.occurrenceStageId))?.entryId || '')
    }
    return ''
  }
  const identityKeysOf = (node) => {
    const keys = new Set([String(node.lineageId || ''), ownerEntryId(node)])
    keys.delete('')
    return keys
  }
  const overlapSeconds = (startA, endA, startB, endB) =>
    Math.max(0, Math.min(endA ?? Infinity, endB ?? Infinity) - Math.max(startA ?? -Infinity, startB ?? -Infinity))
  const resolved = new Map()
  for (const node of candidates) {
    const relations = normalizeConstituentOfList(node.constituentOf)
    if (!relations.length) continue
    const nodeEntryId = ownerEntryId(node)
    const nodeStart = layoutStartSeconds(node)
    const nodeEnd = layoutEndSeconds(node)
    for (const relation of relations) {
      let best = null
      let bestOverlap = 0
      for (const candidate of candidates) {
        if (candidate === node || String(candidate.lineageId) === String(node.lineageId)) continue
        if (nodeEntryId && ownerEntryId(candidate) === nodeEntryId) continue
        if (![...identityKeysOf(candidate)].some((key) => key === relation.id)) continue
        const candidateStart = layoutStartSeconds(candidate)
        const candidateEnd = layoutEndSeconds(candidate)
        // Only phases that overlap both the constituent stage and the
        // candidate sovereign stage count toward the match.
        const overlap = constituentRelationPhases(relation).reduce((total, phase) => {
          const memberFrom = Math.max(phase.from ?? -Infinity, nodeStart ?? -Infinity)
          const memberTo = Math.min(phase.to ?? Infinity, nodeEnd ?? Infinity)
          return total + overlapSeconds(memberFrom, memberTo, candidateStart, candidateEnd)
        }, 0)
        if (overlap <= bestOverlap) continue
        best = candidate
        bestOverlap = overlap
      }
      if (best) {
        const id = String(node.lineageId)
        const previous = resolved.get(id)
        if (!previous || bestOverlap > previous.overlap) {
          resolved.set(id, { sovereignId: String(best.lineageId), overlap: bestOverlap })
        }
      }
    }
  }
  return new Map([...resolved.entries()].map(([id, value]) => [id, value.sovereignId]))
})

// In-map sovereign -> constituent stage ids, for container rendering and
// lane ordering. The sovereign node is whichever overlapping node the
// relation resolved to (an occurrence when phases line up with it).
const inMapSovereignTargetsById = computed(() => {
  const map = new Map()
  for (const [constId, sovereignId] of inMapConstituentSovereignById.value) {
    if (!nodeById.value.has(constId) || !nodeById.value.has(sovereignId)) continue
    if (!map.has(sovereignId)) map.set(sovereignId, new Set())
    map.get(sovereignId).add(constId)
  }
  return map
})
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
  const id = String(node.lineageId)
  const isEntryRoot = id === String(props.currentStageId)
  const hasFoundation = layoutStartSeconds(node) != null
  const hasDissolution = layoutEndSeconds(node) != null
  const hasEndState = hasDissolution || terminalIds.value.has(id)
  return Boolean(
    hasFoundation &&
    hasEndState &&
    (isEntryRoot || hasLineageLink(node))
  )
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
    !node.containerParent && !node.containerKind && !node.contextOnly
  )
)
const unstagedNodes = computed(() =>
  props.readOnly
    ? []
    : allNodes.value.filter((node) => !isOnTimeline(node) || isFreeAgent(node))
)

const timeAxis = computed(() => {
  const now = Math.floor(Date.now() / 1000)
  let min = Infinity
  let max = -Infinity
  let hasOpenEnded = false
  // External sovereign and constituent stages are context for this entry;
  // their lifespans must not expand the entry's timeline.
  for (const node of timelineRangeNodes.value) {
    const start = layoutStartSeconds(node)
    const end = layoutEndSeconds(node)
    if (start != null) min = Math.min(min, start)
    if (end != null) max = Math.max(max, end)
    else if (start != null || node.current || String(node.lineageId) === String(props.currentStageId)) {
      hasOpenEnded = true
    }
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
    contentMin: min,
    contentMax: max,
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
  const laneAnchorById = new Map()
  for (const link of effectiveLinks.value) {
    const to = String(link.to)
    if (!predecessorsById.has(to)) predecessorsById.set(to, [])
    predecessorsById.get(to).push({
      id: String(link.from),
      relation: link.relation || 'continuity'
    })
    if ((link.relation || 'continuity') === 'split' && link.laneAnchor != null && link.laneAnchor !== '') {
      laneAnchorById.set(to, String(link.laneAnchor))
    }
  }
  const lanes = []
  const laneOf = new Map()
  const parentSovereignItems = items.filter((item) => item.node.containerKind === 'parent')
  const hasConstituentBranch = hasContainer.value ||
    items.some((item) => item.node.containerKind === 'constituent')
  const sovereignItems = parentSovereignItems.length
    ? parentSovereignItems
    : hasConstituentBranch
      ? items.filter((item) => !item.node.containerParent && !item.node.containerKind)
      : []
  const sovereignGroups = new Map()
  const sovereignEntryKey = (node) =>
    node.constituentEntry?.id || node.constituentEntry?.directoryId ||
    node.constituentEntryName || 'own-entry'
  for (const item of sovereignItems) {
    const key = item.node.containerKind === 'parent' ? sovereignEntryKey(item.node) : 'own-entry'
    if (!sovereignGroups.has(key)) sovereignGroups.set(key, [])
    sovereignGroups.get(key).push(item)
  }
  for (const group of sovereignGroups.values()) {
    const lane = lanes.length
    lanes.push({ lastEnd: Math.max(...group.map((item) => item.end)) })
    for (const item of group) laneOf.set(item.id, lane)
  }
  const sovereignLaneCount = lanes.length
  const pinnedIds = new Set(sovereignItems.map((item) => item.id))
  for (const item of items) {
    if (pinnedIds.has(item.id)) continue
    const predecessors = predecessorsById.get(item.id) || []
    const splitOnly =
      predecessors.length > 0 && predecessors.every((pred) => pred.relation === 'split')
    const fusionTarget = predecessors.some((pred) => pred.relation === 'fusion')
    const startsSeparateLane = splitOnly || fusionTarget
    // Repeated appearances belong to the same historical branch as the stage
    // they mirror. Their incoming split edge describes the event, not their lane.
    const occurrenceOwner = item.node.occurrence
      ? infoById.get(String(item.node.occurrenceStageId))
      : null
    const occurrenceLane = occurrenceOwner
      ? laneOf.get(occurrenceOwner.id)
      : undefined
    const occurrenceLaneIsSovereign = occurrenceLane != null && occurrenceLane < sovereignLaneCount
    let preferred = -1
    let bestEnd = -Infinity
    if (occurrenceLane == null && !startsSeparateLane) {
      for (const pred of predecessors) {
        if (pred.relation === 'split') continue
        const predecessor = infoById.get(pred.id)
        const predecessorLane = predecessor ? laneOf.get(predecessor.id) : undefined
        if (predecessorLane == null || predecessor.end <= bestEnd) continue
        if (predecessorLane != null && predecessorLane < sovereignLaneCount) continue
        bestEnd = predecessor.end
        preferred = predecessorLane
      }
    }
    const laneFits = (laneIndex) =>
      lanes[laneIndex].lastEnd <= item.start + HISTORICAL_LINEAGE_LAYOUT.laneSuccessionToleranceSeconds
    let lane =
      occurrenceLane != null && (occurrenceLaneIsSovereign || laneFits(occurrenceLane))
        ? occurrenceLane
        : !startsSeparateLane && preferred >= 0 && laneFits(preferred)
        ? preferred
        : lanes.findIndex(
            (entry, index) => index >= sovereignLaneCount && laneFits(index)
          )
    // A split target pinned to a user-chosen lane joins that lane instead of
    // always starting a new one. Sovereign lanes are never valid anchors.
    const anchorLane = splitOnly && laneAnchorById.has(item.id)
      ? laneOf.get(laneAnchorById.get(item.id))
      : undefined
    if (lane < 0 || (startsSeparateLane && occurrenceLane == null)) {
      if (
        anchorLane != null &&
        anchorLane >= sovereignLaneCount &&
        laneFits(anchorLane)
      ) {
        lane = anchorLane
      } else {
        lane = lanes.length
        lanes.push({ lastEnd: -Infinity })
      }
    }
    lanes[lane].lastEnd = Math.max(lanes[lane].lastEnd, item.end)
    laneOf.set(item.id, lane)
  }

  // In-map constituent relations order lanes like imported sovereign
  // containers: the sovereign stage sits above its constituents. When the
  // constituent's whole lane sits on or above the sovereign's lane, the
  // entire lane moves below the sovereign lane so the branch (and its links)
  // stays intact. Constituents sharing the sovereign's lane move to a shelf
  // lane right below it.
  const relocateLane = (src, dst) => {
    const [moved] = lanes.splice(src, 1)
    lanes.splice(dst, 0, moved)
    const next = new Map()
    for (const [id, lane] of laneOf) {
      let nextLane = lane === src ? dst : lane > src ? lane - 1 : lane
      if (lane !== src && nextLane >= dst) nextLane += 1
      next.set(id, nextLane)
    }
    laneOf.clear()
    for (const [id, lane] of next) laneOf.set(id, lane)
  }
  const sovereignTargets = new Map()
  for (const [sovereignId, constIds] of inMapSovereignTargetsById.value) {
    if (![...constIds].some((id) => laneOf.has(id)) || !laneOf.has(sovereignId)) continue
    sovereignTargets.set(sovereignId, constIds)
  }
  let laneRepairGuard = 0
  let laneRepairChanged = true
  while (laneRepairChanged && laneRepairGuard++ < 100) {
    laneRepairChanged = false
    for (const [sovereignId, constIds] of sovereignTargets) {
      const sovereignLane = laneOf.get(sovereignId)
      if (sovereignLane == null) continue
      const above = [...constIds].filter((id) => {
        const lane = laneOf.get(id)
        return lane != null && lane < sovereignLane
      })
      if (above.length) {
        // dst is the post-removal index: the moved lane lands immediately
        // below the sovereign lane (which shifts down by one on removal).
        relocateLane(laneOf.get(above[0]), sovereignLane)
        laneRepairChanged = true
        continue
      }
      const sameLane = [...constIds].filter((id) => laneOf.get(id) === sovereignLane)
      if (!sameLane.length) continue
      const shelfLane = sovereignLane + 1
      lanes.splice(shelfLane, 0, { lastEnd: -Infinity })
      for (const [id, lane] of laneOf) {
        if (lane >= shelfLane) laneOf.set(id, lane + 1)
      }
      for (const id of sameLane) laneOf.set(id, shelfLane)
      lanes[shelfLane].lastEnd = Math.max(
        ...sameLane.map((id) => infoById.get(id)?.end ?? -Infinity)
      )
      laneRepairChanged = true
    }
  }
  return { laneOf, laneCount: lanes.length, sovereignLaneCount }
})

// Lanes the user can pin a split branch to. Sovereign lanes (foreign parent
// stages and the entry's own sovereign branch) are excluded: their first
// `sovereignLaneCount` lanes are pinned before regular branches are assigned.
const laneOptions = computed(() => {
  const { laneOf, sovereignLaneCount } = laneIndexById.value
  const byLane = new Map()
  for (const node of layoutNodes.value) {
    if (node.contextOnly || node.system || node.containerParent) continue
    const lane = laneOf.get(String(node.lineageId))
    if (lane == null || lane < sovereignLaneCount) continue
    if (!byLane.has(lane)) byLane.set(lane, [])
    byLane.get(lane).push(node)
  }
  return [...byLane.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([lane, nodes]) => {
      const representative = [...nodes].sort((a, b) => {
        const rank = (node) =>
          (node.occurrence ? 2 : 0) + (node.contextOnly || node.system ? 1 : 0)
        return (
          rank(a) - rank(b) ||
          (layoutStartSeconds(a) ?? Infinity) - (layoutStartSeconds(b) ?? Infinity) ||
          String(a.lineageId).localeCompare(String(b.lineageId))
        )
      })[0]
      return {
        lane,
        anchorId: String(representative.lineageId),
        label: [representative.nameMain || stageFallbackName(), representative.nameTitle]
          .filter(Boolean)
          .join(', ')
      }
    })
})

const worldWidth = computed(() => timeAxis.value.worldWidth)

const containerMetrics = computed(() => {
  if (!hasContainer.value) return null
  const cardOffset = Math.round((HISTORICAL_LINEAGE_LAYOUT.rowGap - 150) / 2)
  const parentTop = 30 + cardOffset
  const memberCount = insideContainerNodes.value.length
  const sovereignRowsBottom = parentTop +
    laneIndexById.value.sovereignLaneCount * HISTORICAL_LINEAGE_LAYOUT.rowGap
  const memberTop = Math.max(
    parentTop + (currentCardHeight.value || 130) + HISTORICAL_LINEAGE_LAYOUT.containerMemberGap,
    sovereignRowsBottom
  )
  const containerBottom = memberCount
    ? memberTop + (memberCount - 1) * HISTORICAL_LINEAGE_LAYOUT.containerRowGap + 124 + 30
    : null
  return { parentTop, containerBottom, memberCount, cardOffset }
})

const worldHeight = computed(() => {
  const axisStrip = 46
  const count = laneIndexById.value.laneCount
  const sovereignCount = laneIndexById.value.sovereignLaneCount
  const metrics = containerMetrics.value
  let base
  if (props.readOnly || metrics || sovereignCount) {
    if (metrics) {
      const lowerLanes = Math.max(0, count - sovereignCount)
      const lowerStart = Math.max(
        metrics.containerBottom == null
          ? 0
          : metrics.containerBottom + HISTORICAL_LINEAGE_LAYOUT.rowGap - 154,
        metrics.parentTop + sovereignCount * HISTORICAL_LINEAGE_LAYOUT.rowGap
      )
      const lastLaneTop = lowerLanes
        ? lowerStart + (lowerLanes - 1) * HISTORICAL_LINEAGE_LAYOUT.rowGap
        : Math.max(metrics.parentTop, metrics.containerBottom || metrics.parentTop)
      base = Math.max(380, lastLaneTop + 200 + axisStrip)
    } else if (sovereignCount) {
      base = Math.max(
        380,
        (count - 1) * HISTORICAL_LINEAGE_LAYOUT.rowGap + 30 + axisStrip + 200
      )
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

const laneOrigins = computed(() => {
  const count = laneIndexById.value.laneCount
  const sovereignCount = laneIndexById.value.sovereignLaneCount
  const metrics = containerMetrics.value
  if (metrics || sovereignCount) {
    const cardOffset = metrics?.cardOffset ?? Math.round((HISTORICAL_LINEAGE_LAYOUT.rowGap - 150) / 2)
    const parentTop = metrics?.parentTop ?? 30 + cardOffset
    const lowerStart = Math.max(
      metrics?.containerBottom == null
        ? 0
        : metrics.containerBottom + HISTORICAL_LINEAGE_LAYOUT.rowGap - 154,
      parentTop + sovereignCount * HISTORICAL_LINEAGE_LAYOUT.rowGap
    )
    return Array.from({ length: count }, (_, index) =>
      index < sovereignCount
        ? parentTop + index * HISTORICAL_LINEAGE_LAYOUT.rowGap
        : lowerStart + (index - sovereignCount) * HISTORICAL_LINEAGE_LAYOUT.rowGap
    )
  }
  const available = Math.max(0, worldHeight.value - 46 - 40)
  const startY = Math.max(30, Math.round((available - count * HISTORICAL_LINEAGE_LAYOUT.rowGap) / 2))
  const cardOffset = Math.round((HISTORICAL_LINEAGE_LAYOUT.rowGap - 150) / 2)
  return Array.from({ length: count }, (_, index) => startY + index * HISTORICAL_LINEAGE_LAYOUT.rowGap + cardOffset)
})

// Subtle alternating background bands, one per lane, so adjacent lanes are
// easier to tell apart. Lane origins sit `cardOffset` below each band top.
const laneBands = computed(() => {
  const origins = laneOrigins.value
  if (!origins.length) return []
  const axis = timeAxis.value
  const leftOverhang = Math.max(0, axis.xFor(axis.contentMin))
  let contentRight = axis.xFor(axis.contentMax)
  for (const node of mapNodes.value) {
    const id = String(node.lineageId)
    const pos = cardPositions.value[id]
    if (!pos) continue
    const width = cardWidths.value[id] ?? cardWidth.value
    contentRight = Math.max(contentRight, pos.x + width)
  }
  const bandWidth = Math.min(worldWidth.value, Math.round(contentRight + leftOverhang))
  const cardOffset = containerMetrics.value?.cardOffset ??
    Math.round((HISTORICAL_LINEAGE_LAYOUT.rowGap - 150) / 2)
  const tops = origins.map((origin) => Math.max(0, origin - cardOffset))
  return tops
    .map((top, index) => ({
      index,
      top,
      height: (index + 1 < tops.length ? tops[index + 1] : worldHeight.value) - top,
      width: bandWidth
    }))
    .filter((band) => band.height > 0)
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
    if (node.containerKind === 'parent') continue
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

  let embeddedGroupsBottom = 0
  for (const group of containerGroups.value) {
    if (!group.embedded) continue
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
    const sovereignRowsBottom =
      (containerMetrics.value?.parentTop ?? parentPosition.y) +
      laneIndexById.value.sovereignLaneCount * HISTORICAL_LINEAGE_LAYOUT.rowGap
    let cursorY = Math.max(
      parentPosition.y + parentHeight + HISTORICAL_LINEAGE_LAYOUT.containerMemberGap,
      sovereignRowsBottom,
      embeddedGroupsBottom
    )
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
      if (props.readOnly) {
        const transitionStart = layoutStartSeconds(node)
        for (const link of effectiveLinks.value) {
          const predecessorId = String(link.from)
          if (
            String(link.to) !== id ||
            !['continuity', 'refoundation'].includes(link.relation || 'continuity') ||
            group.members.some((member) => String(member.lineageId) === predecessorId)
          ) continue
          const predecessor = nodeById.value.get(predecessorId)
          const predecessorEnd = predecessor ? layoutEndSeconds(predecessor) : null
          const predecessorPosition = positions[predecessorId]
          if (
            predecessorPosition && predecessorEnd != null && transitionStart != null &&
            Math.abs(predecessorEnd - transitionStart) <= HISTORICAL_LINEAGE_LAYOUT.laneSuccessionToleranceSeconds
          ) {
            positions[predecessorId] = { ...predecessorPosition, y: positions[id].y }
          }
        }
      }
      cursorY += (cardHeights.value[node.lineageId] || 124) + HISTORICAL_LINEAGE_LAYOUT.containerMemberGap
    })
    embeddedGroupsBottom = cursorY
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
    isStaged: isOnTimeline
  })
})

function stateTabRole(node) {
  return stateTabById.value.get(String(node.lineageId)) || ''
}

function miniContainerColor(node) {
  // A sovereign mini takes its own container color; the constituent parent
  // color only styles the constituent tab/strip.
  if (stateTabRole(node) === 'sovereign') {
    return containerColorById.value.get(String(node.lineageId)) ||
      containerColorById.value.get(String(node.containerParent)) || ''
  }
  return containerParentColor(node) ||
    containerColorById.value.get(String(node.lineageId)) ||
    containerColorById.value.get(String(node.containerParent)) || ''
}

const MINI_DUAL_TAB_MIN_WIDTH = 150
// Coverage strips are opaque so they fully replace whatever container color
// the card/mini background carries underneath. Full cards are transparent, so
// their strips render below the card; minis have an opaque background, so
// theirs render on top.
function underCoverages(node) {
  return miniStageInfo.value.has(String(node.lineageId))
    ? []
    : (containerCoverageById.value.get(String(node.lineageId)) || [])
}
function overCoverages(node) {
  return miniStageInfo.value.has(String(node.lineageId))
    ? (containerCoverageById.value.get(String(node.lineageId)) || [])
    : []
}
function miniContainerParent(node) {
  const name = containerParentName(node)
  if (!name || stateTabRole(node) !== 'sovereign') return { name: '', color: '' }
  const width = miniStageInfo.value.get(String(node.lineageId))?.width || 0
  return width >= MINI_DUAL_TAB_MIN_WIDTH
    ? { name, color: containerParentColor(node) }
    : { name: '', color: '' }
}

function showMiniStateTab(node) {
  const id = String(node.lineageId)
  return Boolean(
    stateTabRole(node) &&
    (miniStageInfo.value.get(id)?.width || 0) >= 112
  )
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

function continuityMarkStyle(node, side) {
  const id = String(node.lineageId)
  const link = innerLinkInfoById.value.get(id)
  const x = link?.kind === 'mini'
    ? (side === 'before' ? link.lineX1 : link.lineX2)
    : cardContentWidth(node) + (
        side === 'before'
          ? link?.lineX1 ?? 18
          : link?.lineX2 ?? Math.max(18, (cardWidths.value[id] || cardWidth.value) - cardContentWidth(node) - 11)
      )
  return { left: `${x}px` }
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
    const maxRight = isForeignStageNode(node) ? axis.xFor(axis.axisMax) : axis.worldWidth - 20
    const maxWidth = Math.max(contentWidth, maxRight - position.x)
    widths[id] =
      spanPx > contentWidth + 24 ? Math.min(spanPx, maxWidth) : contentWidth
  }
  return widths
})

const clippedSovereignContinuityById = computed(() => {
  const axis = timeAxis.value
  const marks = new Map()
  for (const node of allNodes.value) {
    if (!isForeignStageNode(node) || node.containerKind !== 'parent') continue
    const start = layoutStartSeconds(node)
    const end = layoutEndSeconds(node)
    // An open-ended sovereign ends at "present"; the mark only applies when
    // that effective end (or an absolute one) falls beyond the right edge.
    const before = start != null && start < axis.axisMin && (end == null || end > axis.axisMin)
    const effectiveEnd = end ?? axis.now
    const after = effectiveEnd > axis.axisMax && (start == null || start < axis.axisMax)
    if (before || after) marks.set(String(node.lineageId), { before, after })
  }
  return marks
})

const joinedSidesById = computed(() => {
  const joined = { left: new Set(), right: new Set() }
  const { laneOf } = laneIndexById.value
  for (const link of effectiveLinks.value) {
    const relation = link.relation || 'continuity'
    if (!HISTORICAL_LINEAGE_INNER_LINK_RELATIONS.has(relation)) continue
    const fromId = String(link.from)
    const toId = String(link.to)
    if (laneOf.get(fromId) !== laneOf.get(toId)) continue
    const fromPos = cardPositions.value[fromId]
    const toPos = cardPositions.value[toId]
    if (!fromPos || !toPos) continue
    const fromNode = nodeById.value.get(fromId)
    const toNode = nodeById.value.get(toId)
    const fromEnd = fromNode ? layoutEndSeconds(fromNode) : null
    const toStart = toNode ? layoutStartSeconds(toNode) : null
    if (fromEnd == null || toStart == null) continue
    const axis = timeAxis.value
    if (Math.abs(axis.xFor(toStart) - axis.xFor(fromEnd)) > 2) continue
    const fromRight = fromPos.x + (cardWidths.value[fromId] ?? cardWidth.value)
    if (Math.abs(toPos.x - fromRight) > 3) continue
    joined.right.add(fromId)
    joined.left.add(toId)
  }
  return joined
})

const innerLinkInfoById = computed(() => {
  const map = new Map()
  const { laneOf } = laneIndexById.value
  const joined = joinedSidesById.value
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
    // The inner arrow only marks a fully interior link: when the next stage is
    // not immediately sequential the edge leaves the card and gets its own
    // arrowhead, so drawing one inside the strip too is redundant.
    const isJoined = Boolean(
      chosen && joined.right.has(id) && joined.left.has(String(chosen.to))
    )
    return {
      color: config.color,
      dash: config.dashArray || '',
      arrow: chosen && isJoined ? `url(#lineage-arrow-${config.type})` : null
    }
  }
  for (const [id, info] of miniStageInfo.value) {
    const height = miniStageHeight.value
    const midY = height / 2
    const wide = info.width >= 20
    const link = info.width >= 11 ? styleFor(id) : null
    map.set(id, {
      kind: 'mini',
      width: info.width,
      height,
      midY,
      showLine: wide,
      lineX1: 6,
      // Without an arrowhead the line must reach the card edge so the external
      // edge continues seamlessly instead of leaving a visible gap.
      lineX2: link?.arrow ? Math.max(6, info.width - 11) : info.width,
      arrowD: `M ${info.width - 11} ${midY - 4.5} L ${info.width - 2} ${midY} L ${info.width - 11} ${midY + 4.5} Z`,
      link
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
    const link = stripWidth > 36 ? styleFor(id) : null
    map.set(id, {
      kind: 'extension',
      width: stripWidth,
      height,
      midY: height / 2,
      lineX1: 18,
      lineX2: link?.arrow ? stripWidth - 11 : stripWidth,
      arrowD: `M ${stripWidth - 11} ${height / 2 - 4.5} L ${stripWidth - 2} ${height / 2} L ${stripWidth - 11} ${height / 2 + 4.5} Z`,
      link
    })
  }
  return map
})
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

const containerBands = computed(() => {
  const axis = timeAxis.value
  const timelineRight = axis.xFor(axis.axisMax)
  const bands = []
  for (const group of containerGroups.value) {
    const parentNode = nodeById.value.get(group.parentId)
    const parentStart = parentNode ? layoutStartSeconds(parentNode) : null
    const parentEnd = parentNode ? layoutEndSeconds(parentNode) : null
    const parentRight = Math.min(
      parentEnd != null ? axis.xFor(parentEnd) : axis.xFor(axis.now),
      timelineRight
    )
    const parentPosition = cardPositions.value[group.parentId]
    if (!parentPosition) continue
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
        const relation = node.constituentRelation || (
          node.containerKind === 'constituent'
            ? normalizeConstituentOfList(node.constituentOf ?? node.constituentEntry?.constituentOf)[0] || null
            : null
        )
        const memberStart = layoutStartSeconds(node)
        const memberEnd = layoutEndSeconds(node)
        const next = rows[index + 1]
        const cardHeight = cardHeights.value[node.lineageId] || 124
        const yTop = position.y - 8
        const yBot = next
          ? next.position.y - 8
          : position.y + cardHeight + 24
        const intervals = (relation ? constituentRelationPhases(relation) : [{ from: null, to: null }])
          .flatMap((phase) => {
          const insideStart = Math.max(
            memberStart ?? -Infinity,
            group.embedded ? parentStart ?? -Infinity : -Infinity,
            phase.from ?? -Infinity
          )
          const insideEnd = Math.min(
            memberEnd ?? Infinity,
            group.embedded ? parentEnd ?? axis.now : axis.now,
            phase.to ?? Infinity
          )
          if (insideStart >= insideEnd) return []
          let x1 = Number.isFinite(insideStart) ? axis.xFor(insideStart) : position.x
          let x2 = Number.isFinite(insideEnd) ? axis.xFor(insideEnd) : (group.embedded ? parentRight : timelineRight)
          const rightLimit = group.embedded ? parentRight : timelineRight
          x1 = Math.min(Math.max(x1, 0), rightLimit - 10)
          x2 = Math.min(rightLimit, Math.max(x2, x1 + 10))
          return [{ x1, x2 }]
        })
        if (!intervals.length) return null
        return {
          node,
          position,
          intervals,
          x1: Math.min(...intervals.map((interval) => interval.x1)),
          x2: Math.max(...intervals.map((interval) => interval.x2)),
          yTop,
          yBot
        }
      })
      .filter(Boolean)

    if (!memberRows.length) continue

    bands.push({
      key: group.parentId,
      color: group.color,
      parentPosition,
      memberRows
    })
  }
  return bands
})

const containerShapes = computed(() => {
  const num = (value) => Math.round(value * 10) / 10
  return containerBands.value.flatMap((band) => {
    const parentCardRight = band.parentPosition.x + (cardWidths.value[band.key] ?? cardWidth.value)
    const rows = [
      {
        x1: Math.min(band.parentPosition.x, ...band.memberRows.map((row) => row.x1)),
        x2: Math.max(parentCardRight, ...band.memberRows.map((row) => row.x2)),
        yTop: band.parentPosition.y - 8,
        yBot: band.memberRows[0].yTop
      },
      ...band.memberRows
    ]
    const vertices = []
    for (const row of rows) vertices.push([row.x2, row.yTop], [row.x2, row.yBot])
    const last = rows[rows.length - 1]
    vertices.push([last.x1, last.yBot])
    for (let index = rows.length - 1; index >= 0; index--) {
      vertices.push([rows[index].x1, rows[index].yBot], [rows[index].x1, rows[index].yTop])
    }
    const points = vertices.filter((point, index) =>
      index === 0 || point[0] !== vertices[index - 1][0] || point[1] !== vertices[index - 1][1]
    )
    if (points.length > 1 && points[0][0] === points.at(-1)[0] && points[0][1] === points.at(-1)[1]) points.pop()
    const d = roundedPolygonPath(points, 12, num)
    return d ? [{ key: band.key, color: band.color, d }] : []
  })
})

const containerCoverageById = computed(() => {
  const map = new Map()
  for (const band of containerBands.value) {
    for (const row of band.memberRows) {
      const id = String(row.node.lineageId)
      const coverage = map.get(id) || []
      coverage.push(...row.intervals.map((interval) => ({
        color: band.color,
        left: interval.x1 - row.position.x,
        width: Math.max(0, interval.x2 - interval.x1)
      })))
      map.set(id, coverage)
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

function constituentMembershipActive(node) {
  const start = layoutStartSeconds(node)
  const end = layoutEndSeconds(node)
  return normalizeConstituentOfList(node.constituentOf).some((relation) =>
    constituentRelationPhases(relation).some((phase) =>
      rangesOverlap(start, end, phase.from, phase.to)
    )
  )
}

// Resolves the sovereign a node is constituent of, regardless of which state
// tab role it currently holds: a node can be sovereign over one branch while
// being a constituent of an imported or in-map sovereign during other phases.
function resolveConstituentParent(node) {
  if (node.containerKind === 'constituent') {
    const parent = nodeById.value.get(String(node.containerParent))
    return {
      name: parent
        ? [parent.nameMain, parent.nameTitle].filter(Boolean).join(', ')
        : node.constituentEntryName || '',
      color: containerColorById.value.get(String(node.containerParent)) || ''
    }
  }
  // Foreign container nodes (imported sovereigns/constituents) don't get a
  // constituent tab: their own constituent relations are not rendered as
  // containers on this map.
  if (node.containerKind || node.containerParent) return null
  if (!constituentMembershipActive(node)) return null
  const relationIds = new Set(normalizeConstituentOfList(node.constituentOf).map((relation) => relation.id))
  if (!relationIds.size) return null
  const parent = allNodes.value.find((candidate) =>
    candidate.containerKind === 'parent' &&
    [...entryIdentityKeys(candidate.constituentEntry)].some((key) => relationIds.has(key))
  )
  if (parent) {
    return {
      name: [parent.nameMain, parent.nameTitle].filter(Boolean).join(', '),
      color: containerColorById.value.get(String(parent.lineageId)) || ''
    }
  }
  const sovereignId = inMapConstituentSovereignById.value.get(String(node.lineageId))
  const sovereign = sovereignId ? nodeById.value.get(sovereignId) : null
  return sovereign
    ? {
        name: [sovereign.nameMain, sovereign.nameTitle].filter(Boolean).join(', '),
        color: containerColorById.value.get(sovereignId) || ''
      }
    : null
}

function containerParentName(node) {
  const role = stateTabRole(node)
  if (role !== 'constituent' && role !== 'sovereign') return ''
  return resolveConstituentParent(node)?.name || ''
}

function containerParentColor(node) {
  const role = stateTabRole(node)
  if (role !== 'constituent' && role !== 'sovereign') return ''
  return resolveConstituentParent(node)?.color || ''
}

// A sovereign node that is also a constituent shows both state tabs, but only
// when the card is wide enough to hold them side by side.
const DUAL_STATE_TAB_MIN_WIDTH = 300
function cardContainerParent(node) {
  const name = containerParentName(node)
  if (!name) return { name: '', color: '' }
  if (
    stateTabRole(node) === 'sovereign' &&
    (cardWidths.value[String(node.lineageId)] ?? cardWidth.value) < DUAL_STATE_TAB_MIN_WIDTH
  ) {
    return { name: '', color: '' }
  }
  return { name, color: containerParentColor(node) }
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

function startStageDraft(draft) {
  const id = draft.lineageId || createFirestoreStyleId()
  graph.value.nodes.push({ ...draft, id, lineageId: id })
  selectedId.value = id
  pendingLink.value = null
  commit()
  if (layoutStartSeconds(draft) != null) nextTick(centerView)
}

function blankStage() {
  return {
    nameMain: 'Nueva etapa',
    nameTitle: '',
    nameAlt: '',
    altNames: [],
    from: null,
    to: null,
    flagMode: 'url',
    flagUrl: '',
    uncertain: [],
    inheritAdditional: false,
    advanced: true,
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

function branchFileSlug(name) {
  return (
    String(name || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'stage'
  )
}

// Each terminal node is the current stage of a historical branch; exports
// produce one file per branch, named after that stage's name.main.
const branchExportTargets = computed(() => {
  const targets = []
  const seen = new Set()
  for (const node of allNodes.value) {
    if (!node.current) continue
    const id = String(node.lineageId)
    if (seen.has(id)) continue
    seen.add(id)
    targets.push(node)
  }
  targets.sort((a, b) =>
    String(a.lineageId) === String(props.currentStageId)
      ? -1
      : String(b.lineageId) === String(props.currentStageId)
        ? 1
        : 0
  )
  if (!targets.length) targets.push(currentNode.value)
  return targets
})

// One export per map: the filename composes every branch's current stage
// name.main, hyphen-separated (main branch first).
const exportFileSlug = computed(
  () => branchExportTargets.value.map((target) => branchFileSlug(target.nameMain)).join('-') || 'map'
)

function downloadSnapshotFile(snapshot, fileName) {
  const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: 'text/plain' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = fileName
  anchor.click()
  URL.revokeObjectURL(url)
}

function downloadMap() {
  const currentId = String(props.currentStageId)
  const stageDraft = props.currentStage || {}
  const nodes = graph.value.nodes.map((node) => ({ ...node }))
  const currentIndex = nodes.findIndex((node) => String(node.lineageId) === currentId)
  const existingCurrent = currentIndex >= 0 ? nodes[currentIndex] : null
  // The current stage's editable data lives in the form draft (props), not in
  // the graph nodes. When the current stage is an occurrence, that data
  // belongs to the occurrence's owner stage — the occurrence node itself only
  // carries its own dates/memberships/constituentOf.
  const ownerId = existingCurrent?.occurrence
    ? String(existingCurrent.occurrenceStageId || currentId)
    : currentId
  const ownerIndex = nodes.findIndex((node) => String(node.lineageId) === ownerId)
  const existingOwner = ownerIndex >= 0 ? nodes[ownerIndex] : null
  const mergedOwner = existingCurrent?.occurrence
    ? {
        // Mirrors buildHistoricalLineagePayload: for an occurrence-current the
        // owner stage keeps its own date range; only identity data overlays.
        ...(existingOwner || {}),
        ...stageDraft,
        lineageId: ownerId,
        id: ownerId,
        from: existingOwner?.from ?? existingOwner?.foundationDate ?? stageDraft.from ?? props.currentDate ?? null,
        to: existingOwner?.to ?? existingOwner?.dissolutionDate ?? stageDraft.to ?? null,
        nameMain: props.currentName || stageDraft.nameMain || existingOwner?.nameMain || '',
        nameTitle: props.currentTitle ?? stageDraft.nameTitle ?? existingOwner?.nameTitle ?? '',
        flagUrl: props.currentImage || stageDraft.flagUrl || existingOwner?.flagUrl || ''
      }
    : {
        ...(existingOwner || {}),
        ...stageDraft,
        lineageId: ownerId,
        id: ownerId,
        current: true,
        nameMain: props.currentName || stageDraft.nameMain || existingOwner?.nameMain || '',
        nameTitle: props.currentTitle ?? stageDraft.nameTitle ?? existingOwner?.nameTitle ?? '',
        from: stageDraft.from ?? props.currentDate ?? existingOwner?.from ?? null,
        // The current entity's dissolution is authoritative — never fall back
        // to a previous stage's end date or the range inverts.
        to: stageDraft.to !== undefined ? stageDraft.to : existingOwner?.to ?? null,
        flagUrl: props.currentImage || stageDraft.flagUrl || existingOwner?.flagUrl || ''
      }
  if (ownerIndex >= 0) nodes[ownerIndex] = mergedOwner
  else nodes.push(mergedOwner)
  if (existingCurrent?.occurrence) {
    nodes[currentIndex] = {
      ...existingCurrent,
      nameMain: props.currentName || existingCurrent.nameMain || '',
      nameTitle: props.currentTitle ?? existingCurrent.nameTitle ?? '',
      flagUrl: props.currentImage || existingCurrent.flagUrl || ''
    }
  }
  const snapshot = {
    version: 1,
    entryType: props.entryType,
    currentStageId: currentId,
    currentStage: {
      ...stageDraft,
      nameMain: props.currentName || stageDraft.nameMain || '',
      nameTitle: props.currentTitle ?? stageDraft.nameTitle ?? '',
      from: stageDraft.from ?? props.currentDate ?? null,
      to: stageDraft.to ?? null,
      flagUrl: props.currentImage || stageDraft.flagUrl || ''
    },
    nodes,
    links: graph.value.links
  }
  downloadSnapshotFile(snapshot, `lineage-data_${exportFileSlug.value}.txt`)
}

const exportingImage = ref(false)
const canExportCanvas = computed(() => Boolean(world.value) && mapNodes.value.length > 0)

async function exportCanvasImage() {
  if (!canExportCanvas.value || exportingImage.value) return
  exportingImage.value = true
  try {
    const { saveAs } = await import('file-saver')
    const blob = await createLineageMapImage(viewport.value)
    saveAs(blob, `historical-lineage_${exportFileSlug.value}.png`)
    notify({
      title: translate('entryForm.periods.exportImageSuccess'),
      text: translate('entryForm.periods.exportImageSuccessText'),
      type: 'success'
    })
  } catch (error) {
    console.error('Could not export the historical lineage map:', error)
    notify({
      title: translate('entryForm.periods.exportImageFailed'),
      text: translate('entryForm.periods.exportImageFailedText'),
      type: 'error'
    })
  } finally {
    exportingImage.value = false
  }
}

function addStage() {
  startStageDraft({ ...blankStage(), nameMain: translate('entryForm.periods.newStage') })
}

function addOccurrence(node) {
  if (!node || node.contextOnly) return
  const id = createFirestoreStyleId()
  const occurrence = {
    _key: id,
    lineageId: id,
    occurrence: true,
    occurrenceStageId: String(node.occurrence ? node.occurrenceStageId ?? node.lineageId : node.lineageId),
    nameMain: node.nameMain,
    nameTitle: node.nameTitle,
    flagUrl: node.flagUrl,
    from: null,
    to: null,
    memberships: [],
    constituentOf: [],
    uncertain: [],
    current: false
  }
  graph.value.nodes.push(occurrence)
  selectedId.value = id
  commit()
  nextTick(centerView)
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
  pendingLink.value = {
    source: node.lineageId,
    relation,
    sourceOccurrence: Boolean(node.occurrence),
    step: relation === 'split' ? 'lane' : 'next'
  }
  selectedId.value = node.lineageId
}

function chooseSplitLane(lane) {
  if (!pendingLink.value || pendingLink.value.relation !== 'split') return
  pendingLink.value = {
    ...pendingLink.value,
    laneAnchor: lane == null ? null : laneOptions.value.find((option) => option.lane === lane)?.anchorId ?? null,
    step: 'next'
  }
}

function startSelectedLink(relation) {
  const node = selectedHistoricalNode.value
  if (!node || node.contextOnly || isForeignStageNode(node) || node.system) return
  chooseLinkSource(node, relation || 'continuity')
}

function clearOutgoingLinks(node) {
  const before = graph.value.links.length
  graph.value.links = graph.value.links.filter((link) => link.from !== node.lineageId)
  if (graph.value.links.length === before) return
  if (pendingLink.value?.source === node.lineageId) pendingLink.value = null
  commit()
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
  if (pendingLink.value?.step === 'lane' && node.lineageId !== pendingLink.value.source) {
    return
  }
  if (pendingLink.value && node.lineageId !== pendingLink.value.source) {
    const { source, relation, laneAnchor } = pendingLink.value
    if (hasHistoricalLineagePath(graph.value.links, node.lineageId, source)) return
    // Link direction is the historical direction. Entry terminals are derived
    // from the resulting graph instead of promoting a target into root fields.
    const linkFrom = source
    const linkTo = node.lineageId
    const existing = graph.value.links.some(
      (link) => link.from === linkFrom && link.to === linkTo
    )
    if (existing) {
      graph.value.links = graph.value.links.filter(
        (link) => link.from !== linkFrom || link.to !== linkTo
      )
    }
    graph.value.links.push({
      from: linkFrom,
      to: linkTo,
      relation,
      ...(relation === 'split' && laneAnchor ? { laneAnchor } : {})
    })
    const sourceIndex = graph.value.nodes.findIndex((item) => item.lineageId === linkFrom)
    const target = nodeById.value.get(linkTo)
    const targetStart = target?.from ?? target?.foundationDate
    if (relation !== 'split' && sourceIndex >= 0 && targetStart != null && targetStart !== '') {
      const sourceNode = graph.value.nodes[sourceIndex]
      if (sourceNode.to == null && sourceNode.dissolutionDate == null) {
        graph.value.nodes[sourceIndex] = { ...sourceNode, to: targetStart }
      }
    }
    pendingLink.value = null
    if (!node.contextOnly) selectedId.value = node.lineageId
    commit()
    if (node.contextOnly) return
    emit('select-stage', node)
    return
  }
  if (node.contextOnly) return
  selectedId.value = node.lineageId
  emit('select-stage', node)
}

function removeSelected(node) {
  const id = String(node.lineageId)
  const removingCurrent = id === String(props.currentStageId)
  const removedIds = new Set([String(node.lineageId)])
  if (!node.occurrence) {
    for (const item of graph.value.nodes) {
      if (item.occurrence && String(item.occurrenceStageId) === String(node.lineageId)) {
        removedIds.add(String(item.lineageId))
      }
    }
  }
  const incoming = graph.value.links.filter((link) => removedIds.has(String(link.to)))
  const outgoing = graph.value.links.filter((link) => removedIds.has(String(link.from)))
  const replacementId = removingCurrent ? String(incoming[0]?.from || '') : ''
  graph.value.links = graph.value.links.filter(
    (link) => !removedIds.has(String(link.from)) && !removedIds.has(String(link.to))
  )
  for (const before of incoming) {
    for (const after of outgoing) {
      if (removedIds.has(String(before.from)) || removedIds.has(String(after.to))) continue
      graph.value.links.push({
        from: before.from,
        to: after.to,
        relation: after.relation || before.relation || 'continuity',
        ...(after.laneAnchor != null && after.laneAnchor !== ''
          ? { laneAnchor: after.laneAnchor }
          : {})
      })
    }
  }
  graph.value.links = graph.value.links.filter(
    (link, index, list) =>
      list.findIndex((item) => item.from === link.from && item.to === link.to) === index
  )
  graph.value.nodes = graph.value.nodes.filter((item) => !removedIds.has(String(item.lineageId)))
  if (removingCurrent) {
    selectedId.value = replacementId
    emit('remove-current-stage', replacementId)
  } else if (removedIds.has(String(selectedId.value))) {
    selectedId.value = outgoing.find((link) => !removedIds.has(String(link.to)))?.to || props.currentStageId
  }
  if (removedIds.has(String(pendingLink.value?.source))) pendingLink.value = null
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

function validateGraph() {
  const stages = graph.value.nodes.filter((node) => !node.occurrence)
  const stageIds = new Set(stages.map((node) => String(node.lineageId)))
  const knownIds = new Set([
    ...graph.value.nodes.map((node) => String(node.lineageId)),
    String(props.currentStageId)
  ])
  const links = graph.value.links.filter(
    (link) => knownIds.has(String(link.from)) && knownIds.has(String(link.to))
  )
  const currentIds = historicalLineageTerminalIds(
    graph.value.nodes,
    links,
    props.currentStageId
  )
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
  const rootComponent = connectedLineageIds(props.currentStageId, graph.value.nodes, links)
  return [...stageIds].every((id) => connected.has(id) && rootComponent.has(id))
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
            :container-parent-name="cardContainerParent(node).name"
            :container-parent-color="cardContainerParent(node).color"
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
