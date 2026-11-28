<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, onUpdated, ref, watch } from 'vue'
import HistoricalPeriodEditor from './HistoricalPeriodEditor.vue'
import HistoricalLineageStageCard from './HistoricalLineageStageCard.vue'
import MultiSelectDropdown from '../settings/MultiSelectDropdown.vue'
import ChevronDownIcon from '../icons/ChevronDownIcon.vue'
import { createFirestoreStyleId } from '../../utils/firestoreStyleId.js'
import { translate } from '../../i18n.js'
import { findPeriodById, periodDisplayName, periodEnd, periodImage, periodStart } from '../../utils/historicalPeriods.js'

const props = defineProps({
  modelValue: { type: Object, required: true },
  currentStageId: { type: String, required: true },
  selectedStageId: { type: String, default: '' },
  readOnly: { type: Boolean, default: false },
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
const emit = defineEmits(['update:modelValue', 'update:current-stage', 'update:current-enhanced-image', 'set-current', 'activate-tooltip', 'current-image-change', 'select-stage'])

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
const zoom = ref(1)
const offset = ref({ x: 20, y: 20 })
const draggingCanvas = ref(false)
const canvasPointer = ref({ x: 0, y: 0 })
const cardDrag = ref(null)
const freePositions = ref({})
const viewport = ref(null)
const world = ref(null)
const edgePaths = ref([])
const viewportSize = ref({ width: 0, height: 0 })
const cardWidth = computed(() => props.readOnly ? 340 : 430)
const columnGap = computed(() => props.readOnly ? 430 : 510)
const rowGap = 230
let resizeObserver = null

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
const displayNodes = computed(() => effectiveNodes.value.map((node) => {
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
}))
const allNodes = computed(() => [...displayNodes.value, currentNode.value])
const nodeById = computed(() => new Map(allNodes.value.map((node) => [node.lineageId, node])))
const selectedNode = computed(() => nodeById.value.get(selectedId.value) || currentNode.value)
const selectedHistoricalNode = computed(() => selectedNode.value.current && !props.currentStage ? null : selectedNode.value)
const reusableStageOptions = computed(() => props.reusableStages)
const selectedReusableStageIds = computed(() => [...new Set(graph.value.nodes.map((node) => node.ref).filter(Boolean))])
const lockedIds = computed(() => {
  const connected = new Set([props.currentStageId])
  let frontier = new Set([props.currentStageId])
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
  const cache = new Map([[props.currentStageId, 0]])
  function rank(id, path = new Set()) {
    if (cache.has(id)) return cache.get(id)
    if (path.has(id)) return 1
    const nextPath = new Set(path).add(id)
    const successors = effectiveLinks.value.filter((link) => link.from === id && nodeById.value.has(link.to))
    const value = successors.length
      ? Math.max(...successors.map((link) => 1 + rank(link.to, nextPath)))
      : 1
    cache.set(id, value)
    return value
  }
  lockedIds.value.forEach((id) => rank(id))
  return cache
})
const maxRank = computed(() => Math.max(0, ...[...rankById.value.entries()].filter(([id]) => lockedIds.value.has(id)).map(([, rank]) => rank)))
const maxColumnCount = computed(() => {
  const counts = new Map([[0, 1]])
  for (const node of effectiveNodes.value) {
    const rank = rankById.value.get(node.lineageId) || 1
    counts.set(rank, (counts.get(rank) || 0) + 1)
  }
  return Math.max(1, ...counts.values())
})
const worldWidth = computed(() => props.readOnly
  ? Math.max(viewportSize.value.width, maxRank.value * columnGap.value + cardWidth.value + 120)
  : Math.max(3000, (maxRank.value + 1) * columnGap.value + cardWidth.value + 120))
const worldHeight = computed(() => props.readOnly
  ? Math.max(viewportSize.value.height, maxColumnCount.value * rowGap - 10)
  : Math.max(1800, effectiveNodes.value.length * rowGap + 240))

const cardPositions = computed(() => {
  const positions = {}
  const centerY = Math.round((worldHeight.value - 160) / 2)
  const currentX = worldWidth.value - cardWidth.value - 80
  positions[props.currentStageId] = { x: currentX, y: centerY }

  for (let rank = 1; rank <= maxRank.value; rank++) {
    const columnNodes = effectiveNodes.value
      .filter((node) => lockedIds.value.has(node.lineageId) && rankById.value.get(node.lineageId) === rank)
      .map((node) => {
        const successors = effectiveLinks.value
          .filter((link) => link.from === node.lineageId && positions[link.to])
          .map((link) => positions[link.to].y + 80)
        return { node, anchor: successors.length ? successors.reduce((a, b) => a + b, 0) / successors.length : centerY + 80 }
      })
      .sort((a, b) => a.anchor - b.anchor || a.node.lineageId.localeCompare(b.node.lineageId))
    const spacing = rowGap
    const startY = centerY - ((columnNodes.length - 1) * spacing) / 2
    columnNodes.forEach(({ node }, index) => {
      positions[node.lineageId] = {
        x: Math.max(40, currentX - rank * columnGap.value),
        y: Math.max(30, Math.min(worldHeight.value - 190, startY + index * spacing))
      }
    })
  }

  effectiveNodes.value.filter((node) => !lockedIds.value.has(node.lineageId)).forEach((node, index) => {
    positions[node.lineageId] = freePositions.value[node.lineageId] || {
      x: Math.max(30, currentX - columnGap.value),
      y: 90 + index * rowGap
    }
  })
  return positions
})

const worldStyle = computed(() => ({
  width: `${worldWidth.value}px`,
  height: `${worldHeight.value}px`,
  transform: props.readOnly ? 'none' : `translate(${offset.value.x}px, ${offset.value.y}px) scale(${zoom.value})`
}))
const zoomLabel = computed(() => `${Math.round(zoom.value * 100)}%`)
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
  if (index < 0) return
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
  const nextPaths = effectiveLinks.value.flatMap((link, index) => {
    const elements = [...world.value.querySelectorAll('[data-lineage-id]')]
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
    const bend = Math.max(35, Math.abs(x2 - x1) * 0.45)
    return [{ id: `${link.from}-${link.to}-${index}`, relation: link.relation || 'continuity', d: `M ${x1} ${y1} C ${x1 + direction * bend} ${y1}, ${x2 - direction * bend} ${y2}, ${x2} ${y2}` }]
  })
  if (JSON.stringify(nextPaths) !== JSON.stringify(edgePaths.value)) edgePaths.value = nextPaths
}

function updateEdges() {
  nextTick(updateCardPositions)
}

function startStageDraft(draft) {
  const id = createFirestoreStyleId()
  graph.value.nodes.push({ ...draft, id, lineageId: id })
  const selected = cardPositions.value[selectedId.value] || cardPositions.value[props.currentStageId]
  const occupied = Object.values(cardPositions.value)
  const anchorX = Math.max(30, selected.x - columnGap.value)
  const anchorY = Math.min(worldHeight.value - 190, selected.y + rowGap)
  let placement = { x: anchorX, y: anchorY }
  for (let step = 0; step < 40; step++) {
    const row = step === 0 ? 0 : Math.ceil(step / 2) * (step % 2 ? 1 : -1)
    const candidate = {
      x: Math.max(30, Math.min(worldWidth.value - cardWidth.value - 30, anchorX - (step >= 10 ? Math.floor((step - 1) / 10) * columnGap.value : 0))),
      y: Math.max(30, Math.min(worldHeight.value - 190, anchorY + row * rowGap))
    }
    const overlaps = occupied.some((position) =>
      candidate.x < position.x + cardWidth.value + 24 && candidate.x + cardWidth.value + 24 > position.x &&
      candidate.y < position.y + 190 && candidate.y + 190 > position.y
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
    nameMain: 'Nueva etapa', nameTitle: '', nameAlt: '', altNames: [], from: null, to: null,
    flagMode: 'inherit', flagUrl: '', uncertain: [], inheritAdditional: true,
    advanced: false, motto: '', capital: '', currency: '', location: { latitude: 0, longitude: 0 },
    languages: [], memberships: [], contactInfo: [], websites: [],
    typePhysical: false, typeDigital: false, typeFictional: false
  }
}

function addStage() {
  startStageDraft({ ...blankStage(), nameMain: translate('entryForm.periods.newStage') })
}

function addReusableStage(id) {
  const option = reusableStageOptions.value.find((item) => item.value === id)
  if (!option) return
  startStageDraft({
    ...blankStage(), ref: option.value, nameMain: option.displayName || option.label, flagUrl: option.image || '',
    from: option.from != null ? new Date(option.from * 1000) : null,
    to: option.to != null ? new Date(option.to * 1000) : null
  })
}

function updateReusableStages(values) {
  const nextIds = new Set(values || [])
  const currentNodes = graph.value.nodes.filter((node) => node.ref)
  const previousIds = new Set(currentNodes.map((node) => node.ref))
  for (const node of currentNodes) {
    if (!nextIds.has(node.ref)) removeSelected(node)
  }
  for (const id of nextIds) {
    if (!previousIds.has(id)) addReusableStage(id)
  }
}

function chooseLinkSource(node, relation) {
  if (node.current) return
  pendingLink.value = { source: node.lineageId, relation }
  selectedId.value = node.lineageId
}

function setCurrentStage(node) {
  if (!lockedIds.value.has(node.lineageId)) return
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
  if (pendingLink.value && node.lineageId !== pendingLink.value.source) {
    const { source, relation } = pendingLink.value
    if (pathExists(node.lineageId, source)) return
    const existing = graph.value.links.find((link) => link.from === source && link.to === node.lineageId)
    if (existing) existing.relation = relation
    else graph.value.links.push({ from: source, to: node.lineageId, relation })
    pendingLink.value = null
    selectedId.value = node.lineageId
    for (const id of Object.keys(freePositions.value)) {
      if (lockedIds.value.has(id)) {
        const copy = { ...freePositions.value }
        delete copy[id]
        freePositions.value = copy
      }
    }
    commit()
    return
  }
  selectedId.value = node.lineageId
}

function removeSelected(node) {
  if (node.current) return
  const id = node.lineageId
  const incoming = graph.value.links.filter((link) => link.to === id)
  const outgoing = graph.value.links.filter((link) => link.from === id)
  graph.value.links = graph.value.links.filter((link) => link.from !== id && link.to !== id)
  for (const before of incoming) {
    for (const after of outgoing) {
      graph.value.links.push({ from: before.from, to: after.to, relation: after.relation || before.relation || 'continuity' })
    }
  }
  graph.value.links = graph.value.links.filter((link, index, list) =>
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
  if (props.readOnly) return
  if (event.button !== 0) return
  if (event.target.closest('[data-canvas-card]') || event.target.closest('button, input, select')) return
  draggingCanvas.value = true
  canvasPointer.value = { x: event.clientX, y: event.clientY }
  event.currentTarget.setPointerCapture(event.pointerId)
}

function startCardDrag(event, node) {
  if (props.readOnly) return
  if (lockedIds.value.has(node.lineageId) || event.button !== 0) return
  event.preventDefault()
  event.stopPropagation()
  const position = cardPositions.value[node.lineageId]
  cardDrag.value = { id: node.lineageId, pointerX: event.clientX, pointerY: event.clientY, x: position.x, y: position.y }
  event.currentTarget.setPointerCapture(event.pointerId)
}

function movePointer(event) {
  if (props.readOnly) return
  if (draggingCanvas.value) {
    offset.value = {
      x: offset.value.x + event.clientX - canvasPointer.value.x,
      y: offset.value.y + event.clientY - canvasPointer.value.y
    }
    canvasPointer.value = { x: event.clientX, y: event.clientY }
    return
  }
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
  draggingCanvas.value = false
  cardDrag.value = null
}

function zoomAt(factor, clientX, clientY) {
  const bounds = viewport.value?.getBoundingClientRect()
  if (!bounds) return
  const anchorX = clientX == null ? bounds.width / 2 : clientX - bounds.left
  const anchorY = clientY == null ? bounds.height / 2 : clientY - bounds.top
  const nextZoom = Math.min(2.5, Math.max(0.3, zoom.value * factor))
  const worldX = (anchorX - offset.value.x) / zoom.value
  const worldY = (anchorY - offset.value.y) / zoom.value
  offset.value = { x: anchorX - worldX * nextZoom, y: anchorY - worldY * nextZoom }
  zoom.value = nextZoom
  updateEdges()
}

function wheelZoom(event) {
  if (props.readOnly) return
  event.preventDefault()
  const factor = Math.exp(Math.max(-0.22, Math.min(0.22, -event.deltaY * 0.001)))
  zoomAt(factor, event.clientX, event.clientY)
}

function centerView() {
  const positions = Object.values(cardPositions.value)
  if (!positions.length || !viewport.value) return
  const minX = Math.min(...positions.map((position) => position.x))
  const minY = Math.min(...positions.map((position) => position.y))
  const maxX = Math.max(...positions.map((position) => position.x + cardWidth.value))
  const maxY = Math.max(...positions.map((position) => position.y + 170))
  const bounds = viewport.value.getBoundingClientRect()
  zoom.value = Math.min(1.15, Math.max(0.3, Math.min((bounds.width - 80) / (maxX - minX), (bounds.height - 80) / (maxY - minY))))
  offset.value = {
    x: (bounds.width - (maxX - minX) * zoom.value) / 2 - minX * zoom.value,
    y: (bounds.height - (maxY - minY) * zoom.value) / 2 - minY * zoom.value
  }
  updateEdges()
}

function validateGraph() {
  const stageIds = new Set(effectiveNodes.value.map((node) => node.lineageId))
  const knownIds = new Set([...stageIds, props.currentStageId])
  const links = effectiveLinks.value
  if (links.some((link) => !knownIds.has(link.from) || !knownIds.has(link.to))) return false

  // Walk backwards from the current stage. This rejects both unlinked cards
  // and complete side branches that never converge into the current lineage.
  const connected = new Set([props.currentStageId])
  let frontier = new Set([props.currentStageId])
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
  if (viewport.value) {
    viewportSize.value = { width: viewport.value.clientWidth, height: viewport.value.clientHeight }
  }
  updateEdges()
  if (!props.readOnly) nextTick(centerView)
  if (typeof ResizeObserver !== 'undefined' && viewport.value) {
    resizeObserver = new ResizeObserver(() => {
      if (viewport.value) {
        viewportSize.value = { width: viewport.value.clientWidth, height: viewport.value.clientHeight }
      }
      updateEdges()
    })
    resizeObserver.observe(viewport.value)
  }
})
watch(() => props.selectedStageId, (id) => {
  if (id) selectedId.value = id
})
watch(() => props.modelValue, (value) => {
  if (!value) return
  if (props.readOnly || value !== graph.value) {
    graph.value = value
    nextTick(updateEdges)
  }
}, { deep: true })
onUpdated(updateEdges)
onBeforeUnmount(() => resizeObserver?.disconnect())

defineExpose({ validateGraph })
</script>

<template>
  <section class="lineage-workspace" :class="{ 'lineage-workspace--read-only': readOnly }" :aria-label="$t('entryForm.periods.title')">
    <div v-if="!readOnly" class="lineage-toolbar" role="toolbar" :aria-label="$t('entryForm.periods.canvasTools')">
      <button class="lineage-toolbar-button lineage-add-button" type="button" @click="addStage">＋ <span>{{ $t('entryForm.periods.addStage') }}</span></button>
      <MultiSelectDropdown
        v-if="reusableStageOptions.length"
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
        <button class="lineage-toolbar-button lineage-zoom-button" type="button" :aria-label="$t('entryForm.periods.zoomOut')" @click="zoomAt(1 / 1.12)">−</button>
        <span class="lineage-zoom-label">{{ zoomLabel }}</span>
        <button class="lineage-toolbar-button lineage-zoom-button" type="button" :aria-label="$t('entryForm.periods.zoomIn')" @click="zoomAt(1.12)">+</button>
        <span class="lineage-toolbar-divider" aria-hidden="true"></span>
        <button class="lineage-toolbar-button" type="button" @click="centerView">{{ $t('entryForm.periods.centerView') }}</button>
      </div>
    </div>
    <div v-if="!readOnly && pendingLink" class="lineage-pending-link" role="status">
      {{ $t(`entryForm.periods.relation.${pendingLink.relation}`) }} · {{ $t('entryForm.periods.selectNext') }}
      <button type="button" @click="pendingLink = null">{{ $t('entryForm.periods.cancelLink') }}</button>
    </div>
    <div
      ref="viewport"
      class="lineage-viewport dot-grid-canvas"
      :class="{ 'is-panning': !readOnly && (draggingCanvas || !!cardDrag) }"
      @pointerdown="!readOnly && startCanvasPan($event)"
      @pointermove="movePointer"
      @pointerup="endPointer"
      @pointercancel="endPointer"
      @wheel="!readOnly && wheelZoom($event)"
      @dragstart.prevent
      @selectstart.prevent
    >
      <div ref="world" class="lineage-world" :style="worldStyle">
        <svg class="lineage-edges" :viewBox="`0 0 ${worldWidth} ${worldHeight}`" aria-hidden="true">
          <defs>
            <marker v-for="(color, relation) in { continuity: '#94a3b8', fusion: '#bf8cdd', split: '#64b5a5', annexation: '#db9b70', refoundation: '#dab653' }" :id="`lineage-arrow-${relation}`" :key="relation" markerWidth="9" markerHeight="9" refX="9" refY="4.5" orient="auto" markerUnits="userSpaceOnUse">
              <path d="M0,0 L9,4.5 L0,9 z" :fill="color" />
            </marker>
          </defs>
          <g v-for="edge in edgePaths" :key="edge.id" :class="`lineage-edge lineage-edge--${edge.relation}`">
            <title>{{ $t(`entryForm.periods.relation.${edge.relation}`) || $t('entryForm.periods.relation.continuity') }}</title>
            <path
              :d="edge.d"
              fill="none"
              stroke="currentColor"
              stroke-width="2.5"
              stroke-linecap="round"
              :marker-end="`url(#lineage-arrow-${edge.relation})`"
            />
          </g>
        </svg>
        <div
          v-for="node in allNodes"
          :key="node.lineageId"
          data-canvas-card
          :data-lineage-id="node.lineageId"
          class="lineage-card-position"
          :class="{ 'is-dragging': cardDrag?.id === node.lineageId, 'is-selected': selectedId === node.lineageId }"
          :style="{ left: `${cardPositions[node.lineageId]?.x || 0}px`, top: `${cardPositions[node.lineageId]?.y || 0}px`, width: `${cardWidth}px` }"
        >
          <HistoricalLineageStageCard
            :node="cardNode(node)"
            :selected="selectedId === node.lineageId"
            :locked="lockedIds.has(node.lineageId)"
            :target-mode="Boolean(pendingLink && pendingLink.source !== node.lineageId)"
            :image="node.flagUrl || currentImage"
            :read-only="readOnly"
            @select="selectNode(node)"
            @drag-start="startCardDrag($event, node)"
            @link="chooseLinkSource(node, $event)"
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
        <ChevronDownIcon class="lineage-instructions-chevron" :class="{ 'is-open': instructionsOpen }" aria-hidden="true" />
      </button>
      <Transition name="grid-expand">
        <div v-if="instructionsOpen" class="lineage-instructions-content grid-expand-transition">
          <ul>
            <li v-for="key in instructionKeys" :key="key">{{ $t(`entryForm.periods.instructions.${key}`) }}</li>
          </ul>
        </div>
      </Transition>
    </section>
    <div v-if="!readOnly && selectedHistoricalNode" class="lineage-stage-details" :class="{ 'has-preview': $slots.preview }">
      <HistoricalPeriodEditor
        :model-value="selectedHistoricalNode.current ? currentStage : selectedHistoricalNode"
        :heading="$t('entryForm.periods.stageData', { name: selectedHistoricalNode.nameMain || $t('entryForm.periods.stageWithoutName') })"
        :entry-type="entryType"
        :inherited-values="inheritedValues"
        :show-enhanced-image="showEnhancedImage"
        :moderation-editor="moderationEditor"
        :enhanced-image="currentEnhancedImage"
        :stage-number="0"
        :is-current-stage="Boolean(selectedHistoricalNode.current)"
        :dark="dark"
        :micronations-directory="micronationsDirectory"
        :organizations-directory="organizationsDirectory"
        :removable="false"
        @update:model-value="updateDetails"
        @update:enhanced-image="emit('update:current-enhanced-image', $event)"
        @image-change="emit('current-image-change', $event)"
        @activate-tooltip="(...args) => emit('activate-tooltip', ...args)"
      />
      <slot name="preview" />
    </div>
  </section>
</template>

<style scoped>
.lineage-workspace { display: block; width: 100%; max-width: none; min-width: 0; margin: 16px 0 22px; border: 1px solid var(--color-border); border-radius: var(--radius-xl); overflow: clip; background: var(--color-surface); }
.lineage-workspace--read-only { margin: 0; }
.lineage-footer { padding: 0 16px; border-top: 1px solid var(--color-border); color: var(--color-muted); background: var(--color-background-soft); font-size: 13px; line-height: 1.5; }
.lineage-instructions-toggle { display: flex; width: 100%; align-items: center; justify-content: space-between; gap: 16px; padding: 11px 0; border: 0; color: inherit; background: transparent; font: inherit; text-align: left; cursor: pointer; }
.lineage-instructions-toggle:hover { color: var(--color-heading); }
.lineage-instructions-chevron { width: 18px; height: 18px; flex: 0 0 18px; transition: transform 180ms ease; }
.lineage-instructions-chevron.is-open { transform: rotate(180deg); }
.lineage-instructions-content { padding: 0 0 11px; }
.lineage-instructions-content ul { display: grid; gap: 5px; margin: 0; padding-left: 20px; }
.lineage-toolbar { display: flex; align-items: center; gap: 8px; min-height: 66px; padding: 12px 16px; border-bottom: 1px solid var(--color-border); background: var(--color-background-soft); }
.lineage-toolbar-button, .lineage-toolbar select { height: 38px; padding: 0 11px; border: 1px solid var(--color-border); border-radius: var(--radius-md); color: var(--color-heading); background: var(--color-surface-raised); font: inherit; font-size: 13px; cursor: pointer; }
.lineage-toolbar-button:hover { border-color: var(--color-accent); color: var(--color-accent); }
.lineage-add-button { font-weight: 650; }
.lineage-toolbar-spacer { flex: 1; }
.lineage-import-stages { flex: 0 1 320px; width: min(320px, 36vw); }
.lineage-zoom-actions { display: flex; align-items: center; gap: 6px; color: var(--color-muted); font-size: 12px; }
.lineage-zoom-button { width: 38px; padding: 0; font-size: 20px; }
.lineage-zoom-label { display: inline-flex; justify-content: center; min-width: 46px; font-variant-numeric: tabular-nums; }
.lineage-toolbar-divider { width: 1px; height: 24px; margin: 0 4px; background: var(--color-border); }
.lineage-pending-link { display: flex; align-items: center; justify-content: center; gap: 12px; padding: 8px 12px; border-bottom: 1px solid var(--color-border); color: var(--color-heading); background: color-mix(in srgb, var(--color-accent) 9%, var(--color-surface)); font-size: 13px; }
.lineage-pending-link button { border: 0; color: var(--color-accent); background: transparent; font: inherit; cursor: pointer; }
.lineage-viewport { position: relative; width: 100%; height: min(68vh, 680px); min-height: 440px; overflow: hidden; cursor: grab; touch-action: none; user-select: none; -webkit-user-select: none; background-color: var(--color-surface); background-image: radial-gradient(color-mix(in srgb, var(--color-muted) 26%, transparent) 1px, transparent 1px); background-size: 18px 18px; }
.lineage-workspace--read-only .lineage-viewport { height: 176px; min-height: 144px; max-height: 26vh; overflow: auto; cursor: default; touch-action: auto; user-select: auto; -webkit-user-select: auto; }
.lineage-viewport.is-panning { cursor: grabbing; }
.lineage-world { position: absolute; top: 0; left: 0; transform-origin: top left; }
.lineage-workspace--read-only .lineage-world { position: relative; top: auto; left: auto; transform-origin: top left; }
.lineage-edges { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; pointer-events: none; }
.lineage-edge path { fill: none; stroke: #94a3b8; stroke-width: 2.5; stroke-linecap: round; opacity: .95; }
.lineage-edge--fusion path { stroke: #bf8cdd; stroke-width: 3; }
.lineage-edge--split path { stroke: #64b5a5; stroke-width: 3; stroke-dasharray: 7 4; }
.lineage-edge--annexation path { stroke: #db9b70; stroke-width: 3; stroke-dasharray: 3 3; }
.lineage-edge--refoundation path { stroke: #dab653; stroke-width: 3; stroke-dasharray: 10 5; }
.lineage-card-position { position: absolute; z-index: 1; width: 430px; }
.lineage-card-position.is-selected { z-index: 6; }
.lineage-card-position.is-dragging { z-index: 5; }
.lineage-card-position.is-dragging, .lineage-card-position.is-dragging * { user-select: none !important; -webkit-user-select: none !important; }
.lineage-stage-details { display: grid; width: 100%; min-width: 0; grid-template-columns: minmax(0, 1fr); align-items: start; padding: 18px; border-top: 1px solid var(--color-border); }
.lineage-stage-details.has-preview { grid-template-columns: minmax(0, 1fr) minmax(210px, 250px); column-gap: clamp(20px, 2vw, 32px); }
.lineage-stage-details h3 { margin: 0 0 12px; font-size: 1rem; }
@media (max-width: 720px) { .lineage-toolbar { flex-wrap: wrap; } .lineage-toolbar-spacer { display: none; } .lineage-import-stages { flex-basis: 100%; width: 100%; } .lineage-zoom-actions { margin-left: auto; } .lineage-viewport { height: 58vh; min-height: 360px; } .lineage-stage-details { grid-template-columns: 1fr; } }
</style>
