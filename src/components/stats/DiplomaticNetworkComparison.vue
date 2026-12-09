<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { notify } from '@kyvg/vue3-notification'
import MultiSelectDropdown from '../settings/MultiSelectDropdown.vue'
import OrganizationComparisonCard from './OrganizationComparisonCard.vue'
import { translate } from '../../i18n.js'
import { createDiplomaticNetworkImage } from '../../utils/diplomaticNetworkExport.js'
import AddIcon from '../icons/AddIcon.vue'
import CancelIcon from '../icons/CancelIcon.vue'
import CenterViewIcon from '../icons/CenterViewIcon.vue'
import ChevronDownIcon from '../icons/ChevronDownIcon.vue'
import CompareIcon from '../icons/CompareIcon.vue'
import ConnectIcon from '../icons/ConnectIcon.vue'
import ExportIcon from '../icons/ExportIcon.vue'
import FullscreenToggleIcon from '../icons/FullscreenToggleIcon.vue'
import ResetViewIcon from '../icons/ResetViewIcon.vue'
import TrashIcon from '../icons/TrashIcon.vue'
import ZoomInIcon from '../icons/ZoomInIcon.vue'
import ZoomOutIcon from '../icons/ZoomOutIcon.vue'
import DiplomaticNetworkConnectionsIcon from '../icons/DiplomaticNetworkConnectionsIcon.vue'
import { useGraphCanvasNavigation } from '../../composables/useGraphCanvasNavigation.js'

const props = defineProps({
  organizations: { type: Array, default: () => [] },
  micronations: { type: Array, default: () => [] }
})
const canvasIds = ref([])
const comparisons = ref([])
const pendingComparisonId = ref('')
const cardDrag = ref(null)
const cardPositions = ref({})
const canvasViewport = ref(null)
const canvasWorld = ref(null)
const networkPanel = ref(null)
const isFullscreen = ref(false)
const { zoom, offset, draggingCanvas, startPan, movePan, endPan, zoomAt, wheelZoom } =
  useGraphCanvasNavigation({ viewport: canvasViewport, initialOffset: { x: 28, y: 24 } })
const alignmentGuides = ref([])
const exportingImage = ref(false)
const helpOpen = ref(false)
let comparisonCounter = 0
let nextOrganizationSlot = 0
let nextComparisonSlot = 0
const cardWidth = 360
const comparisonWidth = 390
const gapX = 400
const gapY = 280
const worldWidth = 2050
const normalize = (value) =>
  String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase()
    .replace(/[^a-z0-9]/g, '')
const asList = (value) =>
  Array.isArray(value)
    ? value
    : typeof value === 'string'
    ? value
        .split(/[,;\n]/)
        .map((item) => item.trim())
        .filter(Boolean)
    : []

const organizations = computed(() => {
  const nations = props.micronations
    .map((entry) => ({
      ...entry,
      displayName: entry.name?.main || entry.name || '',
      membershipKeys: asList(entry.memberships).map(normalize)
    }))
  return props.organizations
    .map((entry) => {
      const aliases = new Set(
        [entry.name?.main, entry.name?.mainAlt, entry.id].filter(Boolean).map(normalize)
      )
      const members = nations
        .filter((nation) => nation.membershipKeys.some((membership) => aliases.has(membership)))
        .map((nation) => ({
          id: nation.id,
          name: nation.displayName,
          flag: nation.flag,
          key: String(nation.id || nation.displayName)
        }))
      return {
        ...entry,
        displayName: entry.name?.main || entry.name || '',
        key: String(entry.id || entry.name?.main || entry.name),
        members
      }
    })
    .filter((entry) => entry.members.length)
})
const organizationById = computed(
  () => new Map(organizations.value.map((organization) => [organization.key, organization]))
)
const options = computed(() =>
  organizations.value.map((organization) => ({
    value: organization.key,
    key: organization.key,
    label: organization.name?.mainAlt
      ? `${organization.displayName} (${organization.name.mainAlt})`
      : organization.displayName,
    image: organization.logo
  }))
)
const canvasOrganizations = computed(() =>
  organizations.value.filter((entry) => canvasIds.value.includes(entry.key))
)
const canExportCanvas = computed(() =>
  Boolean(canvasViewport.value && canvasOrganizations.value.length)
)
const helpIcons = {
  addIcon: AddIcon,
  cancelIcon: CancelIcon,
  compareIcon: CompareIcon,
  connectIcon: ConnectIcon,
  trashIcon: TrashIcon
}
const canvasHelpSegments = computed(() =>
  translate('stats.networkCanvasHelp').split(/({\w+Icon})/)
)
const canvasComparisons = computed(() =>
  comparisons.value
    .map((comparison) => {
      const compared = comparison.ids.map((id) => organizationById.value.get(id))
      if (compared.length < 2 || compared.some((organization) => !organization)) return null
      const otherMemberKeys = compared
        .slice(1)
        .map((organization) => new Set(organization.members.map((member) => member.key)))
      const shared = compared[0].members.filter((member) =>
        otherMemberKeys.every((keys) => keys.has(member.key))
      )
      return {
        ...comparison,
        title: compared.map((organization) => organization.displayName).join(' × '),
        members: shared
      }
    })
    .filter(Boolean)
)
const comparisonSharedKeysByOrganization = computed(() => {
  const sharedByOrganization = new Map(
    canvasOrganizations.value.map((organization) => [organization.key, new Set()])
  )
  for (const comparison of canvasComparisons.value) {
    const keys = new Set(comparison.members.map((member) => member.key))
    for (const id of comparison.ids) {
      const memberKeys = sharedByOrganization.get(id)
      keys.forEach((key) => memberKeys?.add(key))
    }
  }
  return sharedByOrganization
})
const exclusiveMembersByOrganization = computed(() =>
  Object.fromEntries(
    canvasOrganizations.value.map((organization) => {
      const sharedKeys = comparisonSharedKeysByOrganization.value.get(organization.key) || new Set()
      return [
        organization.key,
        organization.members.filter((member) => !sharedKeys.has(member.key))
      ]
    })
  )
)
const organizationPositions = computed(() =>
  Object.fromEntries(
    canvasOrganizations.value.map((organization, index) => [
      organization.key,
      cardPositions.value[`org:${organization.key}`] || {
        x: 34 + (index % 3) * gapX,
        y: 34 + Math.floor(index / 3) * gapY
      }
    ])
  )
)
const comparisonPositions = computed(() =>
  Object.fromEntries(
    canvasComparisons.value.map((comparison, index) => [
      comparison.id,
      cardPositions.value[`comparison:${comparison.id}`] || { x: 1310, y: 34 + index * 360 }
    ])
  )
)
const worldHeight = computed(() => {
  const bottomMostPosition = Math.max(
    0,
    ...Object.values(organizationPositions.value).map(({ y }) => y),
    ...Object.values(comparisonPositions.value).map(({ y }) => y)
  )
  return Math.max(1100, bottomMostPosition + 450)
})
const worldStyle = computed(() => ({
  width: `${worldWidth}px`,
  height: `${worldHeight.value}px`,
  transform: `translate(${offset.value.x}px, ${offset.value.y}px) scale(${zoom.value})`
}))
const zoomLabel = computed(
  () => `${Math.round((Number.isFinite(zoom.value) ? zoom.value : 1) * 100)}%`
)
const pendingOrganization = computed(() => organizationById.value.get(pendingComparisonId.value))

watch(
  canvasIds,
  (ids, previousIds = []) => {
    const newPositions = {}
    for (const id of ids) {
      const key = `org:${id}`
      if (previousIds.includes(id) || cardPositions.value[key]) continue
      const slot = nextOrganizationSlot++
      newPositions[key] = {
        x: 34 + (slot % 3) * gapX,
        y: 34 + Math.floor(slot / 3) * gapY
      }
    }
    if (Object.keys(newPositions).length) {
      cardPositions.value = { ...cardPositions.value, ...newPositions }
    }

    const signatures = new Set()
    comparisons.value = comparisons.value
      .map((comparison) => ({
        ...comparison,
        ids: comparison.ids.filter((id) => ids.includes(id))
      }))
      .filter((comparison) => comparison.ids.length >= 2)
      .filter((comparison) => {
        const signature = [...comparison.ids].sort().join('::')
        if (signatures.has(signature)) return false
        signatures.add(signature)
        return true
      })
    if (pendingComparisonId.value && !ids.includes(pendingComparisonId.value))
      pendingComparisonId.value = ''
  },
  { deep: true, flush: 'sync' }
)

function compareAction(id) {
  if (!pendingComparisonId.value) {
    pendingComparisonId.value = id
    return
  }
  if (pendingComparisonId.value === id) {
    pendingComparisonId.value = ''
    return
  }
  const ids = [pendingComparisonId.value, id].sort()
  if (
    !comparisons.value.some(
      (comparison) =>
        comparison.ids.length === ids.length &&
        comparison.ids.every((key, index) => key === ids[index])
    )
  ) {
    const comparisonId = `comparison-${++comparisonCounter}`
    const slot = nextComparisonSlot++
    comparisons.value.push({ id: comparisonId, ids })
    cardPositions.value = {
      ...cardPositions.value,
      [`comparison:${comparisonId}`]: { x: 1310, y: 34 + slot * 360 }
    }
  }
  pendingComparisonId.value = ''
}
function connectToComparison(comparisonId) {
  const comparison = comparisons.value.find((item) => item.id === comparisonId)
  const id = pendingComparisonId.value
  if (!comparison || !id || comparison.ids.includes(id)) return
  const ids = [...comparison.ids, id].sort()
  if (
    !comparisons.value.some(
      (item) =>
        item.id !== comparisonId &&
        item.ids.length === ids.length &&
        item.ids.every((key, index) => key === ids[index])
    )
  ) {
    comparisons.value = comparisons.value.map((item) =>
      item.id === comparisonId ? { ...item, ids } : item
    )
  }
  pendingComparisonId.value = ''
}
function removeComparison(id) {
  comparisons.value = comparisons.value.filter((comparison) => comparison.id !== id)
}
function clearCanvas() {
  canvasIds.value = []
  comparisons.value = []
  pendingComparisonId.value = ''
  cardPositions.value = {}
  nextOrganizationSlot = 0
  nextComparisonSlot = 0
  offset.value = { x: 28, y: 24 }
  zoom.value = 1
}
function startCanvasPan(event) {
  startPan(event, { ignore: '[data-canvas-card], button, input', primaryOnly: false })
}
function startCardDrag(event, id) {
  if (!event.target.closest('.card-drag-handle') || event.button !== 0) return
  event.preventDefault()
  window.getSelection()?.removeAllRanges()
  document.body.classList.add('network-card-dragging')
  const position = id.startsWith('org:')
    ? organizationPositions.value[id.slice(4)]
    : comparisonPositions.value[id.slice('comparison:'.length)]
  const bounds = event.currentTarget.getBoundingClientRect()
  cardDrag.value = {
    id,
    pointerX: event.clientX,
    pointerY: event.clientY,
    x: position.x,
    y: position.y,
    width: bounds.width / zoom.value,
    height: bounds.height / zoom.value
  }
  alignmentGuides.value = []
  event.currentTarget.setPointerCapture(event.pointerId)
}
function findAlignment(movingStart, movingEnd, fixedStart, fixedEnd, fixed, axis, movingCenter) {
  const candidates = [
    { target: fixedStart, delta: fixedStart - movingStart },
    { target: fixedEnd, delta: fixedEnd - movingStart },
    { target: fixedStart, delta: fixedStart - movingEnd },
    { target: fixedEnd, delta: fixedEnd - movingEnd }
  ]
  return candidates
    .map((candidate) => ({ ...candidate, fixed, axis, movingCenter }))
    .sort((a, b) => Math.abs(a.delta) - Math.abs(b.delta))[0]
}
function getAlignmentGuides(position) {
  const worldBounds = canvasWorld.value?.getBoundingClientRect()
  if (!worldBounds) return { position, guides: [] }

  const scale = zoom.value
  const moving = {
    left: position.x,
    right: position.x + cardDrag.value.width,
    top: position.y,
    bottom: position.y + cardDrag.value.height,
    centerX: position.x + cardDrag.value.width / 2,
    centerY: position.y + cardDrag.value.height / 2
  }
  const proximity = 128 / scale
  const alignments = []

  for (const element of canvasWorld.value.querySelectorAll('[data-card-id]')) {
    if (element.dataset.cardId === cardDrag.value.id) continue
    const rect = element.getBoundingClientRect()
    const fixed = {
      left: (rect.left - worldBounds.left) / scale,
      right: (rect.right - worldBounds.left) / scale,
      top: (rect.top - worldBounds.top) / scale,
      bottom: (rect.bottom - worldBounds.top) / scale
    }
    const gapX = Math.max(fixed.left - moving.right, moving.left - fixed.right, 0)
    const gapY = Math.max(fixed.top - moving.bottom, moving.top - fixed.bottom, 0)
    if (gapX > proximity || gapY > proximity) continue

    alignments.push(
      findAlignment(moving.left, moving.right, fixed.left, fixed.right, fixed, 'vertical', moving.centerY),
      findAlignment(moving.top, moving.bottom, fixed.top, fixed.bottom, fixed, 'horizontal', moving.centerX)
    )
  }

  const guideThreshold = 20 / scale
  const snapThreshold = 7 / scale
  const closest = (axis) =>
    alignments
      .filter((alignment) => alignment.axis === axis && Math.abs(alignment.delta) <= guideThreshold)
      .sort((a, b) => Math.abs(a.delta) - Math.abs(b.delta))[0]

  const vertical = closest('vertical')
  const horizontal = closest('horizontal')
  const nextPosition = { ...position }
  const guides = []

  if (vertical) {
    if (Math.abs(vertical.delta) <= snapThreshold) nextPosition.x += vertical.delta
    const anchorY = moving.centerY < (vertical.fixed.top + vertical.fixed.bottom) / 2
      ? vertical.fixed.top
      : vertical.fixed.bottom
    guides.push({
      axis: 'vertical',
      x: vertical.target,
      start: anchorY,
      end: moving.centerY
    })
  }
  if (horizontal) {
    if (Math.abs(horizontal.delta) <= snapThreshold) nextPosition.y += horizontal.delta
    const anchorX = moving.centerX < (horizontal.fixed.left + horizontal.fixed.right) / 2
      ? horizontal.fixed.left
      : horizontal.fixed.right
    guides.push({
      axis: 'horizontal',
      y: horizontal.target,
      start: anchorX,
      end: moving.centerX
    })
  }

  return { position: nextPosition, guides }
}
function movePointer(event) {
  if (movePan(event)) return
  if (cardDrag.value) {
    const dx = (event.clientX - cardDrag.value.pointerX) / zoom.value
    const dy = (event.clientY - cardDrag.value.pointerY) / zoom.value
    const aligned = getAlignmentGuides({
      x: cardDrag.value.x + dx,
      y: cardDrag.value.y + dy
    })
    alignmentGuides.value = aligned.guides
    cardPositions.value = {
      ...cardPositions.value,
      [cardDrag.value.id]: aligned.position
    }
  }
}
function endPointer() {
  endPan()
  cardDrag.value = null
  alignmentGuides.value = []
  document.body.classList.remove('network-card-dragging')
}
function centerView() {
  const viewportEl = canvasViewport.value
  const world = canvasWorld.value
  if (!viewportEl || !world) return
  const cards = [...world.querySelectorAll('[data-card-id]')]
  if (!cards.length) return
  const worldBounds = world.getBoundingClientRect()
  const scale = zoom.value > 0 ? zoom.value : 1
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const element of cards) {
    const rect = element.getBoundingClientRect()
    minX = Math.min(minX, (rect.left - worldBounds.left) / scale)
    minY = Math.min(minY, (rect.top - worldBounds.top) / scale)
    maxX = Math.max(maxX, (rect.right - worldBounds.left) / scale)
    maxY = Math.max(maxY, (rect.bottom - worldBounds.top) / scale)
  }
  const bounds = viewportEl.getBoundingClientRect()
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
  zoom.value = fitZoom
  offset.value = {
    x: (bounds.width - width * fitZoom) / 2 - minX * fitZoom,
    y: (bounds.height - height * fitZoom) / 2 - minY * fitZoom
  }
}
function syncFullscreenState() {
  isFullscreen.value = document.fullscreenElement === networkPanel.value
}
async function toggleFullscreen() {
  if (!networkPanel.value) return
  try {
    if (document.fullscreenElement === networkPanel.value) await document.exitFullscreen()
    else await networkPanel.value.requestFullscreen()
  } catch (error) {
    console.warn('Could not toggle diplomatic network fullscreen:', error)
  }
}
function handleWheelZoom(event) {
  wheelZoom(event, { normalizeDelta: true })
}
function clearCanvasSelection() {
  window.getSelection()?.removeAllRanges()
}
async function exportVisibleCanvas() {
  if (!canExportCanvas.value || exportingImage.value) return
  exportingImage.value = true
  try {
    const { saveAs } = await import('file-saver')
    const blob = await createDiplomaticNetworkImage(canvasViewport.value)
    saveAs(blob, 'diplomatic-network.png')
    notify({
      title: translate('stats.networkExportSuccess'),
      text: translate('stats.networkExportSuccessDescription'),
      type: 'success'
    })
  } catch (error) {
    console.error('Could not export the diplomatic network:', error)
    notify({
      title: translate('stats.networkExportFailed'),
      text: translate('stats.networkExportFailedDescription'),
      type: 'error'
    })
  } finally {
    exportingImage.value = false
  }
}
function organizationProfileHref(organization) {
  const target = organization.id || organization.name?.main || organization.displayName
  return `/organizations/${encodeURIComponent(target)}`
}
onMounted(() => document.addEventListener('fullscreenchange', syncFullscreenState))
onBeforeUnmount(() => {
  document.removeEventListener('fullscreenchange', syncFullscreenState)
  document.body.classList.remove('network-card-dragging')
})
</script>

<template>
  <section class="network-workspace" :aria-label="$t('stats.networkTitle')">
    <div
      ref="networkPanel"
      class="network-panel"
      :class="{ 'network-panel--fullscreen': isFullscreen }"
    >
      <div class="lineage-toolbar" role="toolbar" :aria-label="$t('stats.networkTitle')">
        <button
          class="lineage-toolbar-button lineage-center-button"
          type="button"
          :title="$t('stats.networkResetView')"
          @click="clearCanvas"
        >
          <ResetViewIcon class="lineage-toolbar-icon" aria-hidden="true" />
          {{ $t('stats.networkResetView') }}
        </button>
        <MultiSelectDropdown
          :model-value="canvasIds"
          :options="options"
          searchable
          :dropdown-height="320"
          :placeholder="$t('stats.networkDropdownPlaceholder')"
          :search-placeholder="$t('stats.networkSearchPlaceholder')"
          :selected-count-label="$t('stats.networkSelectedCount')"
          :no-options-label="$t('stats.networkNoResults')"
          :aria-label="$t('stats.networkDropdownLabel')"
          class="lineage-import-stages"
          @update:model-value="canvasIds = $event"
        />
        <button
          class="lineage-toolbar-button"
          type="button"
          :disabled="!canExportCanvas || exportingImage"
          :title="$t('entryForm.periods.exportImage')"
          @click="exportVisibleCanvas"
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
          <button
            class="lineage-toolbar-button lineage-center-button"
            type="button"
            :title="$t('entryForm.periods.center')"
            @click="centerView"
          >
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
      <div v-if="pendingOrganization" class="pending-comparison" role="status">
        {{ $t('stats.networkChooseOther', { name: pendingOrganization.displayName }) }}
        <button type="button" @click="pendingComparisonId = ''">
          {{ $t('stats.networkCancel') }}
        </button>
      </div>

      <div
        ref="canvasViewport"
        class="canvas-viewport graph-canvas-viewport dot-grid-canvas"
        :class="{ dragging: draggingCanvas || !!cardDrag }"
        @pointerdown.capture="clearCanvasSelection"
        @pointerdown="startCanvasPan"
        @pointermove="movePointer"
        @pointerup="endPointer"
        @pointercancel="endPointer"
        @wheel="handleWheelZoom"
        @selectstart.prevent
        @dragstart.prevent
      >
        <div ref="canvasWorld" class="canvas-world" :style="worldStyle">
          <DiplomaticNetworkConnectionsIcon
            :world-width="worldWidth"
            :world-height="worldHeight"
            :comparisons="canvasComparisons"
            :organization-positions="organizationPositions"
            :comparison-positions="comparisonPositions"
            :card-width="cardWidth"
          />
          <div
            v-for="(guide, index) in alignmentGuides"
            :key="`${guide.axis}-${index}`"
            class="alignment-guide"
            :class="`is-${guide.axis}`"
            :style="
              guide.axis === 'vertical'
                ? {
                    left: `${guide.x}px`,
                    top: `${Math.min(guide.start, guide.end)}px`,
                    height: `${Math.max(1, Math.abs(guide.end - guide.start))}px`
                  }
                : {
                    left: `${Math.min(guide.start, guide.end)}px`,
                    top: `${guide.y}px`,
                    width: `${Math.max(1, Math.abs(guide.end - guide.start))}px`
                  }
            "
          ></div>
          <div
            v-for="organization in canvasOrganizations"
            :key="organization.key"
            data-canvas-card
            :data-card-id="`org:${organization.key}`"
            class="canvas-card"
            :class="{ 'is-dragging': cardDrag?.id === `org:${organization.key}` }"
            :style="{
              left: `${organizationPositions[organization.key].x}px`,
              top: `${organizationPositions[organization.key].y}px`,
              width: `${cardWidth}px`
            }"
            @pointerdown="startCardDrag($event, 'org:' + organization.key)"
          >
            <OrganizationComparisonCard
              :title="organization.displayName"
              :logo="organization.logo"
              :profile-href="organizationProfileHref(organization)"
              :subtitle="
                $t('stats.networkExclusiveCount', {
                  count: exclusiveMembersByOrganization[organization.key]?.length || 0
                })
              "
              :members="exclusiveMembersByOrganization[organization.key] || []"
              :action-label="
                pendingComparisonId === organization.key
                  ? $t('stats.networkCancel')
                  : pendingComparisonId
                  ? $t('stats.networkConnect')
                  : $t('stats.networkCompare')
              "
              :action-icon="
                pendingComparisonId === organization.key
                  ? 'cancel'
                  : pendingComparisonId
                  ? 'connect'
                  : 'compare'
              "
              :dragging="cardDrag?.id === `org:${organization.key}`"
              removable
              @compare="compareAction(organization.key)"
              @remove="canvasIds = canvasIds.filter((id) => id !== organization.key)"
            />
          </div>
          <div
            v-for="comparison in canvasComparisons"
            :key="`comparison-${comparison.id}`"
            data-canvas-card
            :data-card-id="`comparison:${comparison.id}`"
            class="canvas-card comparison-card-position"
            :class="{ 'is-dragging': cardDrag?.id === `comparison:${comparison.id}` }"
            :style="{
              left: `${comparisonPositions[comparison.id].x}px`,
              top: `${comparisonPositions[comparison.id].y}px`,
              width: `${comparisonWidth}px`
            }"
            @pointerdown="startCardDrag($event, `comparison:${comparison.id}`)"
          >
            <OrganizationComparisonCard
              :title="comparison.title"
              :subtitle="
                $t('stats.networkSharedCount', {
                  count: comparison.members.length,
                  orgCount: comparison.ids.length
                })
              "
              :members="comparison.members"
              variant="comparison"
              :dragging="cardDrag?.id === `comparison:${comparison.id}`"
              :action-label="
                pendingComparisonId
                  ? comparison.ids.includes(pendingComparisonId)
                    ? $t('stats.networkAlreadyIncluded')
                    : $t('stats.networkAddToComparison')
                  : ''
              "
              :action-icon="
                pendingComparisonId && !comparison.ids.includes(pendingComparisonId)
                  ? 'add'
                  : ''
              "
              :action-disabled="comparison.ids.includes(pendingComparisonId)"
              removable
              @connect="connectToComparison(comparison.id)"
              @remove="removeComparison(comparison.id)"
            />
          </div>
          <div
            v-if="!canvasOrganizations.length"
            class="canvas-empty"
            :style="{ left: '34px', top: '34px' }"
          >
            <strong>{{ $t('stats.networkCanvasEmptyTitle') }}</strong>
            <span>{{ $t('stats.networkCanvasEmpty') }}</span>
          </div>
        </div>
      </div>
      <footer class="workspace-help">
        <button
          type="button"
          class="lineage-instructions-toggle"
          :aria-expanded="helpOpen"
          @click="helpOpen = !helpOpen"
        >
          <span>{{ $t('stats.networkHelpTitle') }}</span>
          <ChevronDownIcon
            class="lineage-instructions-chevron"
            :class="{ 'is-open': helpOpen }"
            aria-hidden="true"
          />
        </button>
        <Transition name="grid-expand">
          <div v-if="helpOpen" class="lineage-instructions-content grid-expand-transition">
            <p class="network-help-text">
              <template v-for="(segment, index) in canvasHelpSegments" :key="index"
                ><component
                  :is="helpIcons[segment.slice(1, -1)]"
                  v-if="helpIcons[segment.slice(1, -1)]"
                  class="workspace-help-icon"
                /><template v-else>{{ segment }}</template></template
              >
            </p>
          </div>
        </Transition>
      </footer>
    </div>
  </section>
</template>

<style scoped>
.network-workspace {
  width: 100%;
  color: var(--color-text);
}
.network-panel {
  width: 100%;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-xl);
  background: var(--color-background-soft);
}
.network-panel > .lineage-toolbar {
  border-radius: var(--radius-xl) var(--radius-xl) 0 0;
}
.network-panel > .lineage-toolbar :deep(.multi-select-trigger) {
  min-height: 38px;
  font-size: 13px;
}
.network-panel--fullscreen {
  display: flex;
  width: 100%;
  height: 100dvh;
  max-width: none;
  min-height: 0;
  flex-direction: column;
  margin: 0;
  border: 0;
  border-radius: 0;
  box-sizing: border-box;
  overflow: hidden;
  background: var(--color-surface);
}
.network-panel--fullscreen .canvas-viewport {
  flex: 1 1 auto;
  width: 100%;
  height: auto;
  min-height: 0;
}
.network-panel--fullscreen .workspace-help {
  display: none;
}
.network-help-text {
  margin: 0;
}
.pending-comparison {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  padding: 9px 16px 0;
  color: var(--color-muted);
  font-size: 13px;
}
.pending-comparison button {
  padding: 0;
  border: 0;
  color: var(--color-accent);
  background: none;
  font: inherit;
  font-weight: 650;
  cursor: pointer;
}
.pending-comparison button:hover {
  text-decoration: underline;
}
.workspace-help {
  display: block;
  margin: 0;
  padding: 0 16px;
  border-top: 1px solid var(--color-border);
  border-radius: 0 0 var(--radius-xl) var(--radius-xl);
  background: var(--color-background-soft);
  color: var(--color-muted);
  font-size: 13px;
  text-align: left;
}
.workspace-help-icon {
  display: inline-block;
  width: 1.1em;
  height: 1.1em;
  margin: 0 2px;
  vertical-align: -0.15em;
}
.canvas-viewport {
  position: relative;
  height: min(72vh, 780px);
  min-height: 420px;
  overflow: hidden;
  -webkit-user-drag: none;
}
.canvas-viewport * {
  user-select: none;
  -webkit-user-select: none;
}
.canvas-world {
  position: absolute;
  top: 0;
  left: 0;
  transform-origin: top left;
}
.alignment-guide {
  position: absolute;
  z-index: 0;
  pointer-events: none;
  background: color-mix(in srgb, var(--color-accent) 76%, transparent);
  box-shadow: 0 0 4px color-mix(in srgb, var(--color-accent) 35%, transparent);
}
.alignment-guide.is-vertical {
  width: 1px;
}
.alignment-guide.is-horizontal {
  height: 1px;
}
.canvas-card {
  position: absolute;
  z-index: 1;
}
.canvas-card {
  animation: canvas-card-in var(--transition-base) ease-out both;
}
.canvas-card.is-dragging,
.canvas-card.is-dragging * {
  user-select: none !important;
  -webkit-user-select: none !important;
}
:global(body.network-card-dragging),
:global(body.network-card-dragging *) {
  user-select: none !important;
  -webkit-user-select: none !important;
}
.comparison-card-position {
  z-index: 2;
}
.canvas-empty {
  position: absolute;
  display: grid;
  gap: 7px;
  width: 300px;
  padding: 18px;
  border: 1px dashed var(--color-border);
  border-radius: var(--radius-lg);
  color: var(--color-muted);
  background: var(--color-surface);
}
.canvas-empty strong {
  color: var(--color-heading);
}
@keyframes canvas-card-in {
  from {
    opacity: 0;
    transform: translateY(7px) scale(0.985);
  }
  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}
@media (prefers-reduced-motion: reduce) {
  .canvas-card {
    animation: none;
  }
}
@media (max-width: 850px) {
  .workspace-help {
    padding: 0 10px;
  }
  .canvas-viewport {
    height: 65vh;
    min-height: 360px;
  }
}
</style>
