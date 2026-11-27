<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { notify } from '@kyvg/vue3-notification'
import MultiSelectDropdown from '../settings/MultiSelectDropdown.vue'
import OrganizationComparisonCard from './OrganizationComparisonCard.vue'
import { translate } from '../../i18n.js'
import { createDiplomaticNetworkImage } from '../../utils/diplomaticNetworkExport.js'
import AddIcon from '../icons/AddIcon.vue'
import CancelIcon from '../icons/CancelIcon.vue'
import CompareIcon from '../icons/CompareIcon.vue'
import ConnectIcon from '../icons/ConnectIcon.vue'
import TrashIcon from '../icons/TrashIcon.vue'
import DiplomaticNetworkConnectionsIcon from '../icons/DiplomaticNetworkConnectionsIcon.vue'

const props = defineProps({
  organizations: { type: Array, default: () => [] },
  micronations: { type: Array, default: () => [] }
})
const canvasIds = ref([])
const comparisons = ref([])
const pendingComparisonId = ref('')
const zoom = ref(1)
const offset = ref({ x: 28, y: 24 })
const draggingCanvas = ref(false)
const canvasPointer = ref({ x: 0, y: 0 })
const cardDrag = ref(null)
const cardPositions = ref({})
const canvasViewport = ref(null)
const canvasWorld = ref(null)
const alignmentGuides = ref([])
const exportingImage = ref(false)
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
  if (event.target.closest('[data-canvas-card]') || event.target.closest('button, input')) return
  draggingCanvas.value = true
  canvasPointer.value = { x: event.clientX, y: event.clientY }
  event.currentTarget.setPointerCapture(event.pointerId)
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
  draggingCanvas.value = false
  cardDrag.value = null
  alignmentGuides.value = []
  document.body.classList.remove('network-card-dragging')
}
function resetView() {
  offset.value = { x: 28, y: 24 }
  zoom.value = 1
}
function zoomAt(factor, clientX, clientY) {
  const bounds = canvasViewport.value?.getBoundingClientRect()
  if (!bounds) return
  const anchorX = clientX == null ? bounds.width / 2 : clientX - bounds.left
  const anchorY = clientY == null ? bounds.height / 2 : clientY - bounds.top
  const oldZoom = zoom.value
  const newZoom = Math.min(2.5, Math.max(0.3, oldZoom * factor))
  const worldX = (anchorX - offset.value.x) / oldZoom
  const worldY = (anchorY - offset.value.y) / oldZoom
  offset.value = { x: anchorX - worldX * newZoom, y: anchorY - worldY * newZoom }
  zoom.value = newZoom
}
function wheelZoom(event) {
  event.preventDefault()
  const multiplier =
    event.deltaMode === 1
      ? 16
      : event.deltaMode === 2
      ? canvasViewport.value?.clientHeight || 600
      : 1
  const normalizedDelta = event.deltaY * multiplier
  const factor = Math.exp(Math.max(-0.22, Math.min(0.22, -normalizedDelta * 0.001)))
  zoomAt(factor, event.clientX, event.clientY)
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
onBeforeUnmount(() => document.body.classList.remove('network-card-dragging'))
</script>

<template>
  <section class="network-workspace" :aria-label="$t('stats.networkTitle')">
    <div class="network-panel">
      <div class="network-toolbar">
        <div class="workspace-toolbar">
          <label class="dropdown-field">
            <span>{{ $t('stats.networkDropdownLabel') }}</span>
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
              @update:model-value="canvasIds = $event"
            />
          </label>
          <div class="workspace-actions">
            <button
              class="color-transition zoom-step-button"
              type="button"
              :aria-label="$t('stats.networkZoomOut')"
              @click="zoomAt(1 / 1.12)"
            >
              −
            </button>
            <span class="zoom-indicator">{{ Math.round(zoom * 100) }}%</span>
            <button
              class="color-transition zoom-step-button"
              type="button"
              :aria-label="$t('stats.networkZoomIn')"
              @click="zoomAt(1.12)"
            >
              +
            </button>
            <span class="controls-divider" aria-hidden="true"></span>
            <button class="color-transition" type="button" @click="resetView">
              {{ $t('stats.networkResetView') }}
            </button>
            <button
              class="color-transition"
              type="button"
              :disabled="!canExportCanvas || exportingImage"
              @click="exportVisibleCanvas"
            >
              {{ $t(exportingImage ? 'stats.networkExporting' : 'stats.networkExportImage') }}
            </button>
            <button
              v-if="canvasOrganizations.length"
              class="color-transition"
              type="button"
              @click="clearCanvas"
            >
              {{ $t('stats.networkClearCanvas') }}
            </button>
          </div>
        </div>
        <div v-if="pendingOrganization" class="pending-comparison" role="status">
          {{ $t('stats.networkChooseOther', { name: pendingOrganization.displayName }) }}
          <button type="button" @click="pendingComparisonId = ''">
            {{ $t('stats.networkCancel') }}
          </button>
        </div>
      </div>

      <div
        ref="canvasViewport"
        class="canvas-viewport dot-grid-canvas"
        :class="{ dragging: draggingCanvas || !!cardDrag }"
        @pointerdown.capture="clearCanvasSelection"
        @pointerdown="startCanvasPan"
        @pointermove="movePointer"
        @pointerup="endPointer"
        @pointercancel="endPointer"
        @wheel="wheelZoom"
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
        <template v-for="(segment, index) in canvasHelpSegments" :key="index"
          ><component
            :is="helpIcons[segment.slice(1, -1)]"
            v-if="helpIcons[segment.slice(1, -1)]"
            class="workspace-help-icon"
          /><template v-else>{{ segment }}</template></template
        >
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
.network-toolbar {
  padding: 12px;
  border-bottom: 1px solid var(--color-border);
  border-radius: var(--radius-xl) var(--radius-xl) 0 0;
  background: var(--color-background-soft);
}
.workspace-toolbar {
  display: flex;
  align-items: end;
  justify-content: center;
  flex-wrap: wrap;
  gap: 12px;
}
.dropdown-field {
  display: grid;
  width: min(320px, 100%);
  gap: 5px;
  color: var(--color-muted);
  font-size: 12px;
  font-weight: 650;
}
.dropdown-field :deep(.multi-select-trigger) {
  min-height: 38px;
  font-size: 13px;
}
.dropdown-field :deep(.multi-select-dropdown) {
  font-weight: 400;
}
.workspace-actions {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  color: var(--color-muted);
  font-size: 12px;
}
.workspace-actions button,
.pending-comparison button {
  min-width: 38px;
  height: 38px;
  padding: 0 10px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  color: var(--color-heading);
  background: var(--color-surface-raised);
  font: inherit;
  cursor: pointer;
  font-size: 13px;
}
.workspace-actions button:disabled {
  color: var(--color-muted);
  cursor: not-allowed;
  opacity: 0.55;
}
.workspace-actions .zoom-step-button {
  padding: 0;
  font-size: 20px;
}
.zoom-indicator {
  display: inline-flex;
  min-width: 46px;
  height: 38px;
  align-items: center;
  justify-content: center;
  color: var(--color-muted);
  font-size: 13px;
  font-variant-numeric: tabular-nums;
}
.workspace-actions button:hover,
.pending-comparison button:hover {
  border-color: var(--color-accent);
  color: var(--color-accent);
}
.controls-divider {
  width: 1px;
  height: 24px;
  margin: 0 3px;
  background: var(--color-border);
}
.workspace-help {
  display: block;
  margin: 0;
  padding: 13px 16px;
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
.pending-comparison {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin: 10px 0;
  padding: 9px 12px;
  border: 1px solid var(--color-accent);
  border-radius: var(--radius-md);
  color: var(--color-heading);
  background: color-mix(in srgb, var(--color-accent) 8%, var(--color-surface));
  font-size: 13px;
}
.canvas-viewport {
  position: relative;
  height: min(72vh, 780px);
  min-height: 420px;
  overflow: hidden;
  cursor: grab;
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
  -webkit-user-drag: none;
}
.canvas-viewport * {
  user-select: none;
  -webkit-user-select: none;
}
.canvas-viewport.dragging {
  cursor: grabbing;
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
  .network-toolbar {
    padding: 10px;
  }
  .dropdown-field {
    max-width: 420px;
  }
  .workspace-actions {
    justify-content: center;
    flex-wrap: wrap;
  }
  .workspace-help {
    padding: 10px;
  }
  .canvas-viewport {
    height: 65vh;
    min-height: 360px;
  }
}
</style>
