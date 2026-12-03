<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, onUpdated, ref, watch } from 'vue'
import HistoricalPeriodEditor from './HistoricalPeriodEditor.vue'
import HistoricalLineageStageCard from './HistoricalLineageStageCard.vue'
import HistoricalLineageEdges from './HistoricalLineageEdges.vue'
import MultiSelectDropdown from '../settings/MultiSelectDropdown.vue'
import ChevronDownIcon from '../icons/ChevronDownIcon.vue'
import { createFirestoreStyleId } from '../../utils/firestoreStyleId.js'
import { translate } from '../../i18n.js'
import { useGraphCanvasNavigation } from '../../composables/useGraphCanvasNavigation.js'
import {
  findPeriodById,
  periodDisplayName,
  periodEnd,
  periodImage,
  periodStart
} from '../../utils/historicalPeriods.js'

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
  reusableStages: { type: Array, default: () => [] }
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
const cardDrag = ref(null)
const freePositions = ref({})
const viewport = ref(null)
const world = ref(null)
const { zoom, offset, draggingCanvas, startPan, movePan, endPan, zoomAt, wheelZoom } =
  useGraphCanvasNavigation({
    viewport,
    initialOffset: { x: 20, y: 20 },
    onZoom: updateEdges
  })
const edgePaths = ref([])
const currentCardHeight = ref(0)
const cardWidth = computed(() => (props.readOnly ? 340 : 430))
const columnGap = computed(() => (props.readOnly ? 430 : 510))
const rowGap = 230
let resizeObserver = null
let initialViewReady = false

const currentNode = computed(() => ({
  lineageId: props.currentStageId,
  current: true,
  nameMain: props.currentName || 'Etapa vigente',
  nameTitle: props.currentTitle,
  from: props.currentDate,
  flagUrl: props.currentImage
}))
const effectiveNodes = computed(() => graph.value.nodes)
const effectiveLinks = computed(() => graph.value.links)
const containerNodes = computed(() =>
  effectiveNodes.value.filter((node) => node.containerParent === props.currentStageId)
)
const insideContainerNodes = computed(() =>
  containerNodes.value.filter((node) => node.containerInside)
)
const hasContainer = computed(() => props.readOnly && insideContainerNodes.value.length > 0)
const containerColumnOffset = computed(() => (hasContainer.value ? 1 : 0))

function constituentGroupKey(node) {
  const parts = String(node.lineageId || '').split(':')
  return parts.length > 2 ? parts[1] : String(node.constituentEntryName || node.lineageId)
}

/**
 * Constituent cards that fall outside the container are layered by their
 * distance (in lineage links) to the nearest inside card, so each child's
 * own timeline keeps flowing leftwards into the container.
 */
const outsideContainerLayers = computed(() => {
  const groups = new Map()
  for (const node of containerNodes.value) {
    if (node.containerInside) continue
    const key = constituentGroupKey(node)
    if (!groups.has(key)) groups.set(key, { inside: [], outside: [] })
    groups.get(key).outside.push(node)
  }
  for (const node of insideContainerNodes.value) {
    const key = constituentGroupKey(node)
    if (groups.has(key)) groups.get(key).inside.push(node)
  }
  const layerById = new Map()
  let maxLayer = 0
  for (const { inside, outside } of groups.values()) {
    const insideIds = new Set(inside.map((node) => node.lineageId))
    const distance = new Map([...insideIds].map((id) => [id, 0]))
    const predecessors = new Map()
    for (const link of effectiveLinks.value) {
      if (!predecessors.has(link.to)) predecessors.set(link.to, [])
      predecessors.get(link.to).push(link.from)
    }
    const queue = [...insideIds]
    while (queue.length) {
      const id = queue.shift()
      for (const from of predecessors.get(id) || []) {
        if (distance.has(from)) continue
        distance.set(from, distance.get(id) + 1)
        queue.push(from)
      }
    }
    let groupMax = 0
    for (const node of outside) {
      const layer = distance.has(node.lineageId) ? distance.get(node.lineageId) : null
      if (layer != null) {
        layerById.set(node.lineageId, layer)
        groupMax = Math.max(groupMax, layer)
      }
    }
    // Cards downstream of the container (e.g. after a secession) have no path
    // back to an inside card; park them one extra column to the left.
    for (const node of outside) {
      if (!layerById.has(node.lineageId)) {
        layerById.set(node.lineageId, groupMax + 1)
        groupMax += 1
      }
    }
    maxLayer = Math.max(maxLayer, groupMax)
  }
  return { layerById, maxLayer }
})
const maxOutsideLayer = computed(() => outsideContainerLayers.value.maxLayer)
const containerParentNode = computed(() =>
  insideContainerNodes.value.find((node) => node.containerKind === 'parent')
)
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
const allNodes = computed(() => [...displayNodes.value, currentNode.value])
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

const rankById = computed(() => {
  const cache = new Map([
    [props.currentStageId, 0],
    ...effectiveNodes.value.filter((node) => node.current).map((node) => [node.lineageId, 0])
  ])
  function rank(id, path = new Set()) {
    if (cache.has(id)) return cache.get(id)
    if (path.has(id)) return 1
    const nextPath = new Set(path).add(id)
    const successors = effectiveLinks.value.filter(
      (link) => link.from === id && nodeById.value.has(link.to)
    )
    const value = successors.length
      ? Math.max(...successors.map((link) => 1 + rank(link.to, nextPath)))
      : 1
    cache.set(id, value)
    return value
  }
  lockedIds.value.forEach((id) => rank(id))
  return cache
})
const maxRank = computed(() =>
  Math.max(
    0,
    ...[...rankById.value.entries()]
      .filter(([id]) => lockedIds.value.has(id))
      .map(([, rank]) => rank)
  )
)
const maxColumnCount = computed(() => {
  const counts = new Map([[0, 1]])
  for (const node of effectiveNodes.value) {
    const rank = rankById.value.get(node.lineageId) ?? 1
    counts.set(rank, (counts.get(rank) || 0) + 1)
  }
  return Math.max(1, ...counts.values())
})
const worldWidth = computed(() =>
  props.readOnly
    ? Math.max(
        cardWidth.value + 120,
        (maxRank.value + containerColumnOffset.value + maxOutsideLayer.value) * columnGap.value +
          cardWidth.value +
          120
      )
    : Math.max(3000, (maxRank.value + 1) * columnGap.value + cardWidth.value + 120)
)
const worldHeight = computed(() =>
  Math.max(
    props.readOnly
      ? Math.max(380, maxColumnCount.value * rowGap + 150)
      : Math.max(1800, effectiveNodes.value.length * rowGap + 240),
    insideContainerNodes.value.length * rowGap * 2 + 400
  )
)

const cardPositions = computed(() => {
  const positions = {}
  const centerY = Math.round((worldHeight.value - 160) / 2)
  const currentX = worldWidth.value - cardWidth.value - 80
  const additionalCurrent = effectiveNodes.value.filter((node) => node.current)
  const currentGroupHeight = additionalCurrent.length * rowGap + 170
  const currentGroupStart = props.readOnly
    ? Math.max(30, Math.round((worldHeight.value - currentGroupHeight) / 2))
    : centerY
  positions[props.currentStageId] = { x: currentX, y: currentGroupStart }
  additionalCurrent.forEach((node, index) => {
    positions[node.lineageId] = freePositions.value[node.lineageId] || {
      x: currentX,
      y: currentGroupStart + (index + 1) * rowGap
    }
  })

  for (let rank = 1; rank <= maxRank.value; rank++) {
    const columnNodes = effectiveNodes.value
      .filter(
        (node) => lockedIds.value.has(node.lineageId) && rankById.value.get(node.lineageId) === rank
      )
      .map((node) => {
        const successors = effectiveLinks.value
          .filter((link) => link.from === node.lineageId && positions[link.to])
          .map((link) => positions[link.to].y)
        return {
          node,
          anchor: successors.length
            ? successors.reduce((a, b) => a + b, 0) / successors.length
            : centerY
        }
      })
      .sort((a, b) => a.anchor - b.anchor || a.node.lineageId.localeCompare(b.node.lineageId))
    let nextY = -Infinity
    const placedNodes = columnNodes.map(({ node, anchor }) => {
      const y = Math.max(anchor, nextY + rowGap)
      nextY = y
      return { node, y }
    })
    const overflow = placedNodes.length
      ? Math.max(0, placedNodes[placedNodes.length - 1].y - (worldHeight.value - 190))
      : 0
    placedNodes.forEach(({ node, y }) => {
      positions[node.lineageId] = {
        x: Math.max(
          40,
          currentX - (rank + containerColumnOffset.value) * columnGap.value
        ),
        y: Math.max(30, y - overflow)
      }
    })
  }

  if (containerNodes.value.length) {
    const insideX = currentX - columnGap.value
    const currentY = positions[props.currentStageId]?.y ?? centerY
    // The parent card straddles the container's top border, so member cards
    // stack in a column just below that border line.
    const borderTop = currentY + (currentCardHeight.value || 95) / 2
    const inside = [...insideContainerNodes.value].sort((a, b) =>
      String(a.lineageId).localeCompare(String(b.lineageId))
    )
    inside.forEach((node, index) => {
      positions[node.lineageId] = {
        x: insideX,
        y: Math.max(
          30,
          Math.min(
            worldHeight.value - 190,
            borderTop + 46 + index * rowGap
          )
        )
      }
    })

    const { layerById } = outsideContainerLayers.value
    const layers = new Map()
    for (const node of containerNodes.value) {
      if (node.containerInside) continue
      const layer = layerById.get(node.lineageId) ?? 1
      if (!layers.has(layer)) layers.set(layer, [])
      layers.get(layer).push(node)
    }
    for (const layer of [...layers.keys()].sort((a, b) => a - b)) {
      const layerNodes = layers.get(layer)
        .map((node) => {
          const successors = effectiveLinks.value
            .filter((link) => link.from === node.lineageId && positions[link.to])
            .map((link) => positions[link.to].y)
          return {
            node,
            anchor: successors.length
              ? successors.reduce((a, b) => a + b, 0) / successors.length
              : centerY
          }
        })
        .sort((a, b) => a.anchor - b.anchor || String(a.node.lineageId).localeCompare(String(b.node.lineageId)))
      let nextY = -Infinity
      const placed = layerNodes.map(({ node, anchor }) => {
        const y = Math.max(anchor, nextY + rowGap)
        nextY = y
        return { node, y }
      })
      const overflow = placed.length
        ? Math.max(0, placed[placed.length - 1].y - (worldHeight.value - 190))
        : 0
      const x = Math.max(
        40,
        currentX - (maxRank.value + containerColumnOffset.value + layer) * columnGap.value
      )
      placed.forEach(({ node, y }) => {
        positions[node.lineageId] = { x, y: Math.max(30, y - overflow) }
      })
    }
  }

  effectiveNodes.value
    .filter(
      (node) =>
        !lockedIds.value.has(node.lineageId) &&
        node.containerParent !== props.currentStageId
    )
    .forEach((node, index) => {
      positions[node.lineageId] = freePositions.value[node.lineageId] || {
        x: Math.max(30, currentX - columnGap.value),
        y: 90 + index * rowGap
      }
    })
  return positions
})

const containerBounds = computed(() => {
  if (!hasContainer.value) return null
  const ids = [
    props.currentStageId,
    ...insideContainerNodes.value.map((node) => node.lineageId)
  ]
  const placed = ids.map((id) => cardPositions.value[id]).filter(Boolean)
  const currentPosition = cardPositions.value[props.currentStageId]
  if (!placed.length || !currentPosition) return null
  const pad = 30
  // The top border crosses the parent card at its vertical middle; since the
  // container renders below the cards, the line is hidden behind the card and
  // appears to emerge from its left and right sides.
  const topY = currentPosition.y + (currentCardHeight.value || 95) / 2
  const minX = Math.min(...placed.map((position) => position.x)) - pad
  const maxX = Math.max(...placed.map((position) => position.x + cardWidth.value)) + pad
  const maxY = Math.max(...placed.map((position) => position.y + 195)) + pad
  return {
    left: `${minX}px`,
    top: `${topY - 1}px`,
    width: `${maxX - minX}px`,
    height: `${maxY - topY + 1}px`
  }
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
    .filter((link) => link.from === node.lineageId)
    .map((link) => nodeById.value.get(link.to)?.from ?? nodeById.value.get(link.to)?.foundationDate)
    .filter((value) => value != null && value !== '')
    .sort((a, b) => dateSeconds(a) - dateSeconds(b))[0]
  return nextStart ? { ...node, to: nextStart } : node
}

function dateSeconds(value) {
  if (value instanceof Date) return Math.floor(value.getTime() / 1000)
  if (value?._seconds != null) return Number(value._seconds)
  if (value?.seconds != null) return Number(value.seconds)
  if (value == null || value === '') return null
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : Math.floor(date.getTime() / 1000)
}

function updateCardPositions() {
  if (!world.value) return
  const bounds = world.value.getBoundingClientRect()
  const cardElements = [...world.value.querySelectorAll('[data-lineage-id]')]
  const currentElement = cardElements.find(
    (element) => element.dataset.lineageId === props.currentStageId
  )
  if (currentElement) {
    const rect = (currentElement.querySelector('.lineage-stage-card') || currentElement)
      .getBoundingClientRect()
    if (rect.height > 0) currentCardHeight.value = rect.height / (zoom.value || 1)
  }
  const nextPaths = effectiveLinks.value.flatMap((link, index) => {
    const elements = cardElements
    const source = elements.find((element) => element.dataset.lineageId === link.from)
    const target = elements.find((element) => element.dataset.lineageId === link.to)
    if (!source || !target) return []
    const a = (source.querySelector('.lineage-stage-card') || source).getBoundingClientRect()
    const b = (target.querySelector('.lineage-stage-card') || target).getBoundingClientRect()
    const sourceCenter = a.left + a.width / 2
    const targetCenter = b.left + b.width / 2
    const direction = targetCenter >= sourceCenter ? 1 : -1
    const x1 = ((direction > 0 ? a.right : a.left) - bounds.left) / zoom.value
    const y1 = (a.top + a.height / 2 - bounds.top) / zoom.value
    const x2 = ((direction > 0 ? b.left : b.right) - bounds.left) / zoom.value
    const y2 = (b.top + b.height / 2 - bounds.top) / zoom.value
    if (![x1, y1, x2, y2].every(Number.isFinite)) return []
    const bend = Math.max(35, Math.abs(x2 - x1) * 0.45)
    return [
      {
        id: `${link.from}-${link.to}-${index}`,
        relation: link.relation || 'continuity',
        d: `M ${x1} ${y1} C ${x1 + direction * bend} ${y1}, ${
          x2 - direction * bend
        } ${y2}, ${x2} ${y2}`
      }
    ]
  })
  if (JSON.stringify(nextPaths) !== JSON.stringify(edgePaths.value)) edgePaths.value = nextPaths
}

function updateEdges() {
  nextTick(updateCardPositions)
}

function startStageDraft(draft) {
  const id = draft.lineageId || createFirestoreStyleId()
  graph.value.nodes.push({ ...draft, id, lineageId: id })
  const selected =
    cardPositions.value[selectedId.value] || cardPositions.value[props.currentStageId]
  const occupied = Object.values(cardPositions.value)
  const anchorX = Math.max(30, selected.x - columnGap.value)
  const anchorY = Math.min(worldHeight.value - 190, selected.y + rowGap)
  let placement = { x: anchorX, y: anchorY }
  for (let step = 0; step < 40; step++) {
    const row = step === 0 ? 0 : Math.ceil(step / 2) * (step % 2 ? 1 : -1)
    const candidate = {
      x: Math.max(
        30,
        Math.min(
          worldWidth.value - cardWidth.value - 30,
          anchorX - (step >= 10 ? Math.floor((step - 1) / 10) * columnGap.value : 0)
        )
      ),
      y: Math.max(30, Math.min(worldHeight.value - 190, anchorY + row * rowGap))
    }
    const overlaps = occupied.some(
      (position) =>
        candidate.x < position.x + cardWidth.value + 24 &&
        candidate.x + cardWidth.value + 24 > position.x &&
        candidate.y < position.y + 190 &&
        candidate.y + 190 > position.y
    )
    if (!overlaps) {
      placement = candidate
      break
    }
  }
  freePositions.value = {
    ...freePositions.value,
    [id]: placement
  }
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
    if (!node.current && cardPositions.value[node.lineageId]) {
      freePositions.value = {
        ...freePositions.value,
        [node.lineageId]: cardPositions.value[node.lineageId]
      }
    }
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

function pathExists(fromId, toId) {
  const visited = new Set()
  const stack = [fromId]
  while (stack.length) {
    const id = stack.pop()
    if (id === toId) return true
    if (visited.has(id)) continue
    visited.add(id)
    graph.value.links.filter((link) => link.from === id).forEach((link) => stack.push(link.to))
  }
  return false
}

function selectNode(node) {
  if (props.readOnly) {
    selectedId.value = node.lineageId
    emit('select-stage', node)
    return
  }
  if (node.contextOnly && !pendingLink.value) return
  if (pendingLink.value && node.lineageId !== pendingLink.value.source) {
    const { source, relation } = pendingLink.value
    if (pathExists(node.lineageId, source)) return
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
      if (sourceIndex >= 0 && targetStart != null && targetStart !== '') {
        const sourceNode = graph.value.nodes[sourceIndex]
        if (sourceNode.to == null && sourceNode.dissolutionDate == null) {
          graph.value.nodes[sourceIndex] = { ...sourceNode, to: targetStart }
        }
      }
    }
    pendingLink.value = null
    if (!node.contextOnly) selectedId.value = node.lineageId
    for (const id of Object.keys(freePositions.value)) {
      if (lockedIds.value.has(id)) {
        const copy = { ...freePositions.value }
        delete copy[id]
        freePositions.value = copy
      }
    }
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
  const nextPositions = { ...freePositions.value }
  delete nextPositions[id]
  freePositions.value = nextPositions
  if (selectedId.value === id) selectedId.value = outgoing[0]?.to || props.currentStageId
  if (pendingLink.value?.source === id) pendingLink.value = null
  commit()
}

function startCanvasPan(event) {
  startPan(event, { ignore: '[data-canvas-card], button, input, select' })
}

function startCardDrag(event, node) {
  if (props.readOnly) return
  if (lockedIds.value.has(node.lineageId) || event.button !== 0) return
  event.preventDefault()
  event.stopPropagation()
  const position = cardPositions.value[node.lineageId]
  cardDrag.value = {
    id: node.lineageId,
    pointerX: event.clientX,
    pointerY: event.clientY,
    x: position.x,
    y: position.y
  }
  event.currentTarget.setPointerCapture(event.pointerId)
}

function movePointer(event) {
  if (movePan(event)) return
  if (cardDrag.value) {
    const dx = (event.clientX - cardDrag.value.pointerX) / zoom.value
    const dy = (event.clientY - cardDrag.value.pointerY) / zoom.value
    freePositions.value = {
      ...freePositions.value,
      [cardDrag.value.id]: {
        x: Math.max(0, Math.min(worldWidth.value - cardWidth.value, cardDrag.value.x + dx)),
        y: Math.max(0, Math.min(worldHeight.value - 190, cardDrag.value.y + dy))
      }
    }
  }
}

function endPointer() {
  endPan()
  cardDrag.value = null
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
  const stageIds = new Set(effectiveNodes.value.map((node) => node.lineageId))
  const knownIds = new Set([...stageIds, props.currentStageId])
  const links = effectiveLinks.value
  if (links.some((link) => !knownIds.has(link.from) || !knownIds.has(link.to))) return false
  // Walk backwards from every current stage. This rejects unlinked cards while
  // allowing historical projects to finish in several independent branches.
  const currentIds = new Set([
    props.currentStageId,
    ...effectiveNodes.value.filter((node) => node.current).map((node) => node.lineageId)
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
    resizeObserver = new ResizeObserver(() => {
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
    <div
      ref="viewport"
      class="lineage-viewport graph-canvas-viewport dot-grid-canvas"
      :class="{ 'is-panning': draggingCanvas || !!cardDrag }"
      @pointerdown="startCanvasPan($event)"
      @pointermove="movePointer"
      @pointerup="endPointer"
      @pointercancel="endPointer"
      @wheel="wheelZoom($event)"
      @dragstart.prevent
      @selectstart.prevent
    >
      <div ref="world" class="lineage-world" :style="worldStyle">
        <div
          v-if="containerBounds"
          class="lineage-constituent-container"
          :style="containerBounds"
          aria-hidden="true"
        >
          <span class="lineage-constituent-container-label">{{
            containerParentNode
              ? $t('directory.partOfState', { name: containerParentNode.constituentEntryName })
              : $t('directory.constituentStates')
          }}</span>
        </div>
        <HistoricalLineageEdges
          :edges="edgePaths"
          :width="worldWidth"
          :height="worldHeight"
        />
        <div
          v-for="node in allNodes"
          :key="node.lineageId"
          data-canvas-card
          :data-lineage-id="node.lineageId"
          class="lineage-card-position"
          :class="{
            'is-dragging': cardDrag?.id === node.lineageId,
            'is-selected': selectedId === node.lineageId
          }"
          :style="{
            left: `${cardPositions[node.lineageId]?.x || 0}px`,
            top: `${cardPositions[node.lineageId]?.y || 0}px`,
            width: `${cardWidth}px`
          }"
        >
          <HistoricalLineageStageCard
            :node="cardNode(node)"
            :selected="selectedId === node.lineageId"
            :locked="lockedIds.has(node.lineageId)"
            :target-mode="Boolean(pendingLink && pendingLink.source !== node.lineageId)"
            :image="node.flagUrl || currentImage"
            :read-only="readOnly"
            :context-only="Boolean(node.contextOnly)"
            :project-current="
              multiCurrent && effectiveNodes.some((item) => item.lineageId === node.lineageId)
            "
            :can-set-project-current="
              Boolean(node.current) || !effectiveLinks.some((link) => link.from === node.lineageId)
            "
            :can-clear-links="effectiveLinks.some((link) => link.from === node.lineageId)"
            @select="selectNode(node)"
            @drag-start="startCardDrag($event, node)"
            @link="chooseLinkSource(node, $event)"
            @clear-links="clearOutgoingLinks(node)"
            @set-current="setCurrentStage(node)"
            @remove="removeSelected(node)"
          />
        </div>
      </div>
    </div>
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
