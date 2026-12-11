<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import VueDatePicker from '@vuepic/vue-datepicker'
import '@vuepic/vue-datepicker/dist/main.css'
import MemberSource from '../components/directory/MemberSource.vue'
import UncertaintyToggle from '../components/settings/UncertaintyToggle.vue'
import CancelIcon from '../components/icons/CancelIcon.vue'
import FullscreenToggleIcon from '../components/icons/FullscreenToggleIcon.vue'
import ResetViewIcon from '../components/icons/ResetViewIcon.vue'
import ZoomInIcon from '../components/icons/ZoomInIcon.vue'
import ZoomOutIcon from '../components/icons/ZoomOutIcon.vue'
import { useDirectoryData } from '../composables/useDirectoryData.js'
import { translate, useI18n } from '../i18n.js'
import { theme } from '../composables/userSettings.js'
import { monthTickSeconds, yearTickSeconds } from '../utils/timelineScale.js'

const { micronationsApprovedDirectory, organizationsApprovedDirectory } = useDirectoryData()
const { locale } = useI18n()
const datePickerLocale = computed(() => (locale.value === 'es' ? 'es' : 'en'))
const datePickerAriaLabels = computed(() => ({ input: translate('stats.timelineDate') }))
const datePickerActionRow = {
  showSelect: true,
  showCancel: false,
  showNow: false,
  showPreview: false
}
const TIMELINE_CONFIG = Object.freeze({
  millisecondsPerDay: 86400000,
  averageDaysPerYear: 365.25,
  focusZoomPercent: 8441,
  minimumZoomDays: 30,
  maximumZoomYears: 500,
  historyPaddingYears: 5,
  emptyTimelineYears: 50,
  monthTickMaximumSpanYears: 2,
  maximumMonthTicks: 25
})
const MIN_ZOOM_SPAN = TIMELINE_CONFIG.minimumZoomDays * TIMELINE_CONFIG.millisecondsPerDay
const MAX_ZOOM_SPAN =
  TIMELINE_CONFIG.maximumZoomYears * TIMELINE_CONFIG.averageDaysPerYear * TIMELINE_CONFIG.millisecondsPerDay
const today = new Date()
const todayTimestamp = today.getTime()
const pickerDate = ref(today)
let pendingPickerDate = null
const range = ref(null)
const activeEvent = ref(null)
const timeline = ref(null)
const timelineWorkspace = ref(null)
const isFullscreen = ref(false)
const dragging = ref(false)
const verticalTimeline = ref(false)
const showMicronationFoundations = ref(true)
const showMicronationDissolutions = ref(true)
const showOrganizationFoundations = ref(true)
const showOrganizationDissolutions = ref(true)
let dragStartX = 0
let dragStartRange = null
let lastTouchTap = null
let ignoreNextEventClick = false

const updateTimelineOrientation = () => {
  verticalTimeline.value = window.matchMedia('(max-width: 760px)').matches
}
onMounted(() => {
  updateTimelineOrientation()
  window.addEventListener('resize', updateTimelineOrientation)
  document.addEventListener('fullscreenchange', syncFullscreenState)
})

const toDate = (value) => {
  if (!value) return null
  const raw = typeof value === 'object' ? value._seconds ?? value.seconds ?? value.date : value
  if (!raw) return null
  const date = typeof raw === 'number' ? new Date(raw < 1e12 ? raw * 1000 : raw) : new Date(raw)
  return Number.isNaN(date.getTime()) ? null : date
}

const events = computed(() =>
  [
    ...micronationsApprovedDirectory.value.map((entry) => ({ entry, kind: 'micronation' })),
    ...organizationsApprovedDirectory.value.map((entry) => ({ entry, kind: 'organization' }))
  ]
    .flatMap(({ entry, kind }) => {
      const formatName = (value) => {
        const main = value?.main || value?.mainAlt || '—'
        return kind === 'micronation' && value?.title ? `${value.title} ${main}` : main
      }
      const name = formatName(entry.name)
      const currentImage = kind === 'micronation' ? entry.flag : entry.logo
      const profilePath = `${
        kind === 'micronation' ? '/directory/' : '/organizations/'
      }${encodeURIComponent(entry.name?.main || entry.name?.mainAlt || '—')}`
      const eventsForPeriod = (period, periodId, isCurrent) =>
        [
          { type: 'founded', value: period.foundationDate },
          { type: 'dissolved', value: period.dissolutionDate }
        ].flatMap(({ type, value }) => {
          const date = toDate(value)
          if (!date || date.getTime() > todayTimestamp) return []
          return [
            {
              id: `${kind}-${entry.id || name}-${periodId}-${type}`,
              entry,
              kind,
              date,
              name,
              image: (kind === 'micronation' ? period.flag : period.logo) || currentImage,
              href: `${profilePath}${
                !isCurrent && periodId ? `?stage=${encodeURIComponent(periodId)}` : ''
              }`,
              type,
              uncertain: (Array.isArray(period.uncertain) ? period.uncertain : []).includes(
                type === 'founded' ? 'foundationDate' : 'dissolutionDate'
              ),
              periodName: isCurrent ? name : formatName(period.name) || name
            }
          ]
        })
      return [
        ...eventsForPeriod(entry, null, true),
        ...(entry.historicalLineage?.version === 2
          ? (entry.historicalLineage.stages || []).flatMap((stage) => {
              const period = stage?.period
              if (!period || typeof period !== 'object') return []
              const stageId = `id:${stage.id || period.id || period.ref || ''}`
              return eventsForPeriod(period, stageId, false).map((event) => ({
                ...event,
                href: `${profilePath}?stage=${encodeURIComponent(stageId)}`
              }))
            })
          : (entry.periods || []).flatMap((stage, stageIndex) => {
          const periods = Array.isArray(stage) ? stage : [stage]
          return periods.flatMap((period) => {
            if (!period || typeof period !== 'object') return []
            const periodId = period.id || period.ref
            const stageId = periodId ? `id:${periodId}` : `index:${stageIndex}`
            return eventsForPeriod(period, stageId, false).map((event) => ({
              ...event,
              href: `${profilePath}?stage=${encodeURIComponent(stageId)}`
            }))
          })
          }))
      ]
    })
    .filter(({ kind, type }) => {
      if (kind === 'micronation') {
        return type === 'founded'
          ? showMicronationFoundations.value
          : showMicronationDissolutions.value
      }
      return type === 'founded'
        ? showOrganizationFoundations.value
        : showOrganizationDissolutions.value
    })
    .sort((a, b) => a.date - b.date)
)

const timelineFloor = computed(() =>
  events.value.length
    ? events.value[0].date.getTime() - TIMELINE_CONFIG.historyPaddingYears * TIMELINE_CONFIG.averageDaysPerYear * TIMELINE_CONFIG.millisecondsPerDay
    : todayTimestamp - TIMELINE_CONFIG.emptyTimelineYears * TIMELINE_CONFIG.averageDaysPerYear * TIMELINE_CONFIG.millisecondsPerDay
)
const timelineFloorDate = computed(() => new Date(timelineFloor.value))
const bounds = computed(() => ({ min: timelineFloor.value, max: todayTimestamp }))

const visibleRange = computed(() => range.value || bounds.value)
const rangeSpan = computed(() => visibleRange.value.max - visibleRange.value.min)
const scrollbarBounds = computed(() => {
  const halfSpan = rangeSpan.value / 2
  return {
    min: timelineFloor.value + halfSpan,
    max: todayTimestamp - halfSpan
  }
})
const scrollbarPosition = computed(() =>
  Math.min(
    scrollbarBounds.value.max,
    Math.max(scrollbarBounds.value.min, (visibleRange.value.min + visibleRange.value.max) / 2)
  )
)
const mobileCanvasHeight = computed(
  () => `${Math.max(440, Math.min(1400, (rangeSpan.value / TIMELINE_CONFIG.millisecondsPerDay / TIMELINE_CONFIG.averageDaysPerYear) * 15))}px`
)
const zoomLevel = computed(() => {
  const fullSpan = bounds.value.max - bounds.value.min
  const maxRatio = fullSpan / MIN_ZOOM_SPAN
  const currentRatio = fullSpan / rangeSpan.value
  return Math.round((Math.log(currentRatio) / Math.log(maxRatio)) * 100)
})
const positionFor = (date) =>
  `${Math.min(
    100,
    Math.max(0, ((date.getTime() - visibleRange.value.min) / rangeSpan.value) * 100)
  )}%`

const ticks = computed(() =>
  yearTickSeconds(visibleRange.value.min / 1000, visibleRange.value.max / 1000).map((tick) => ({
    year: Number(tick.label),
    left: positionFor(new Date(tick.seconds * 1000))
  }))
)

const monthTicks = computed(() => {
  if (
    rangeSpan.value >
    TIMELINE_CONFIG.monthTickMaximumSpanYears *
      TIMELINE_CONFIG.averageDaysPerYear *
      TIMELINE_CONFIG.millisecondsPerDay
  ) return []
  return monthTickSeconds(
    visibleRange.value.min / 1000,
    Math.min(visibleRange.value.max, todayTimestamp) / 1000,
    {
      maxTicks: TIMELINE_CONFIG.maximumMonthTicks,
      locale: locale.value === 'es' ? 'es-419' : 'en-US'
    }
  ).map((tick) => ({
    ...tick,
    left: positionFor(new Date(tick.seconds * 1000))
  }))
})

const clampToTimeline = (nextRange) => {
  const span = Math.min(nextRange.max - nextRange.min, todayTimestamp - timelineFloor.value)
  let min = nextRange.min
  let max = min + span
  if (min < timelineFloor.value) {
    min = timelineFloor.value
    max = min + span
  }
  if (max > todayTimestamp) {
    max = todayTimestamp
    min = max - span
  }
  return { min, max }
}

const focusedSpan = () =>
  (bounds.value.max - bounds.value.min) / (1 + TIMELINE_CONFIG.focusZoomPercent / 100)

const zoom = (factor) => {
  const center = (visibleRange.value.min + visibleRange.value.max) / 2
  const nextSpan = Math.min(
    MAX_ZOOM_SPAN,
    Math.max(MIN_ZOOM_SPAN, rangeSpan.value * factor)
  )
  range.value = clampToTimeline({ min: center - nextSpan / 2, max: center + nextSpan / 2 })
  activeEvent.value = null
}

const zoomAt = (factor, clientX, clientY) => {
  if (!timeline.value) return zoom(factor)
  const rect = timeline.value.getBoundingClientRect()
  const position = verticalTimeline.value
    ? (clientY - rect.top) / (rect.height || 1)
    : (clientX - rect.left) / (rect.width || 1)
  const anchorRatio = Math.min(1, Math.max(0, position))
  const anchorTime = visibleRange.value.min + rangeSpan.value * anchorRatio
  const nextSpan = Math.min(
    MAX_ZOOM_SPAN,
    Math.max(MIN_ZOOM_SPAN, rangeSpan.value * factor)
  )
  const min = anchorTime - nextSpan * anchorRatio
  range.value = clampToTimeline({ min, max: min + nextSpan })
  activeEvent.value = null
}

const onTimelineDoubleClick = (event) => {
  if (verticalTimeline.value || event.target.closest('button, a, .vue-datepicker, .event-popover'))
    return
  zoomAt(0.55, event.clientX, event.clientY)
}

const onTimelinePointerUp = (event) => {
  if (event.pointerType === 'touch' && !event.target.closest('.vue-datepicker, .event-popover')) {
    const now = Date.now()
    if (
      lastTouchTap &&
      now - lastTouchTap.time < 350 &&
      Math.hypot(event.clientX - lastTouchTap.x, event.clientY - lastTouchTap.y) < 28
    ) {
      zoomAt(0.55, event.clientX, event.clientY)
      ignoreNextEventClick = Boolean(event.target.closest('.event-marker'))
      lastTouchTap = null
    } else {
      lastTouchTap = { time: now, x: event.clientX, y: event.clientY }
    }
  }
  stopDragging()
}

const toggleEvent = (event) => {
  if (ignoreNextEventClick) {
    ignoreNextEventClick = false
    return
  }
  activeEvent.value = activeEvent.value?.id === event.id ? null : event
}

const jumpToDate = (date) => {
  if (!date) return
  pickerDate.value = date
  const span = focusedSpan()
  range.value = clampToTimeline({ min: date.getTime() - span / 2, max: date.getTime() + span / 2 })
  activeEvent.value = null
}

const onDatePickerUpdate = (date) => {
  if (!date) return
  pendingPickerDate = date
  queueMicrotask(() => {
    if (pendingPickerDate === date) pendingPickerDate = null
  })
}

const onDatePickerClosed = () => {
  const date = pendingPickerDate
  pendingPickerDate = null
  if (!date) return
  pickerDate.value = date
  jumpToDate(date)
}

const resetTimeline = () => {
  jumpToDate(new Date())
}

const onScrollbarInput = (event) => {
  const center = Number(event.target.value)
  range.value = clampToTimeline({
    min: center - rangeSpan.value / 2,
    max: center + rangeSpan.value / 2
  })
  activeEvent.value = null
}

const onWheel = (event) => {
  event.preventDefault()
  zoom(event.deltaY < 0 ? 0.8 : 1.25)
}

const onPointerDown = (event) => {
  if (event.target.closest('button, a, .vue-datepicker')) return
  dragging.value = true
  dragStartX = verticalTimeline.value ? event.clientY : event.clientX
  dragStartRange = { ...visibleRange.value }
  timeline.value?.setPointerCapture(event.pointerId)
}

const onPointerMove = (event) => {
  if (!dragging.value || !timeline.value) return
  const extent = verticalTimeline.value ? timeline.value.clientHeight : timeline.value.clientWidth
  const pointerPosition = verticalTimeline.value ? event.clientY : event.clientX
  const shift =
    ((pointerPosition - dragStartX) / (extent || 1)) * (dragStartRange.max - dragStartRange.min)
  range.value = clampToTimeline({
    min: dragStartRange.min - shift,
    max: dragStartRange.max - shift
  })
}

const closeActiveEvent = () => {
  activeEvent.value = null
}
const syncFullscreenState = () => {
  isFullscreen.value = document.fullscreenElement === timelineWorkspace.value
}
const toggleFullscreen = async () => {
  if (!timelineWorkspace.value) return
  try {
    if (document.fullscreenElement === timelineWorkspace.value)
      await document.exitFullscreen()
    else await timelineWorkspace.value.requestFullscreen()
  } catch (error) {
    console.warn('Could not toggle timeline fullscreen:', error)
  }
}
const stopDragging = () => {
  dragging.value = false
}
onBeforeUnmount(() => {
  stopDragging()
  window.removeEventListener('resize', updateTimelineOrientation)
  document.removeEventListener('fullscreenchange', syncFullscreenState)
})
</script>

<template>
  <section class="site-section timeline-page">
    <header class="timeline-heading">
      <h1>{{ $t('stats.timelineTitle') }}</h1>
      <p>{{ $t('stats.timelineIntro') }}</p>
    </header>
    <div
      ref="timelineWorkspace"
      class="timeline-workspace"
      :class="{ 'timeline-workspace--fullscreen': isFullscreen }"
    >
    <div class="timeline-toolbar" role="toolbar" :aria-label="$t('stats.timelineTools')">
      <div class="timeline-controls">
        <div class="date-picker-shell" @pointerdown.stop>
          <VueDatePicker
            :model-value="pickerDate"
            :enable-time-picker="false"
            :clearable="false"
            :min-date="timelineFloorDate"
            :max-date="today"
            :dark="theme === 'dark'"
            :action-row="datePickerActionRow"
            :aria-labels="datePickerAriaLabels"
            :select-text="$t('stats.timelineSelectDate')"
            :locale="datePickerLocale"
            @closed="onDatePickerClosed"
            @update:model-value="onDatePickerUpdate"
          />
        </div>
        <button
          class="lineage-toolbar-button"
          type="button"
          :title="$t('stats.timelineToday')"
          @click="resetTimeline"
        >
          <ResetViewIcon class="lineage-toolbar-icon" aria-hidden="true" />
          <span>{{ $t('stats.timelineToday') }}</span>
        </button>
        <div class="lineage-toolbar-spacer"></div>
        <div class="lineage-zoom-actions" :aria-label="$t('stats.timelineTitle')">
          <button
            class="lineage-toolbar-button lineage-zoom-button"
            type="button"
            :aria-label="$t('stats.timelineZoomOut')"
            :title="$t('stats.timelineZoomOut')"
            @click="zoom(1.6)"
          >
            <ZoomOutIcon class="lineage-toolbar-icon" aria-hidden="true" />
          </button>
          <span class="lineage-zoom-label" :aria-label="$t('stats.timelineZoom')"
            >{{ zoomLevel }}%</span
          >
          <button
            class="lineage-toolbar-button lineage-zoom-button"
            type="button"
            :aria-label="$t('stats.timelineZoomIn')"
            :title="$t('stats.timelineZoomIn')"
            @click="zoom(0.625)"
          >
            <ZoomInIcon class="lineage-toolbar-icon" aria-hidden="true" />
          </button>
          <span class="lineage-toolbar-divider" aria-hidden="true"></span>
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
    </div>

    <template v-if="events.length">
      <div class="timeline-panel">
        <div
          ref="timeline"
          class="timeline-canvas dot-grid-canvas"
          :class="{
            dragging,
            'months-visible': monthTicks.length > 0,
            'is-vertical': verticalTimeline
          }"
          :style="{ '--mobile-canvas-height': mobileCanvasHeight }"
          @wheel="onWheel"
          @pointerdown="onPointerDown"
          @pointermove="onPointerMove"
          @pointerup="onTimelinePointerUp"
          @pointercancel="stopDragging"
          @dblclick="onTimelineDoubleClick"
        >
          <div class="timeline-track"></div>
          <div
            v-for="tick in ticks"
            :key="tick.year"
            class="timeline-tick"
            :style="{ '--position': tick.left }"
          >
            <span>{{ tick.year }}</span>
          </div>
          <div
            v-for="tick in monthTicks"
            :key="tick.key"
            class="timeline-month-tick"
            :class="{ 'month-year-start': tick.isYearStart }"
            :style="{ '--position': tick.left }"
          >
            <span>{{ tick.label }}</span>
          </div>
          <div
            v-for="(event, index) in events"
            :key="event.id"
            class="timeline-event"
            :class="[{ 'is-active': activeEvent?.id === event.id }, event.kind]"
            :style="{
              '--position': positionFor(event.date),
              '--lane-offset': `${((index % 6) - 2.5) * (verticalTimeline ? 30 : 48)}px`
            }"
          >
            <button
              type="button"
              class="event-marker"
              :aria-label="
                $t(`stats.timeline${event.type === 'dissolved' ? 'Dissolved' : 'Founded'}`, {
                  name: event.periodName
                })
              "
              :aria-expanded="activeEvent?.id === event.id"
              @click.stop="toggleEvent(event)"
            ></button>
            <Transition name="event-card">
              <article
                v-if="activeEvent?.id === event.id && !verticalTimeline"
                class="event-popover"
                :class="{
                  'popover-below': index % 2 === 1,
                  'popover-left': positionFor(event.date) === '0%',
                  'popover-right': positionFor(event.date) === '100%'
                }"
                @pointerdown.stop
              >
                <button
                  class="icon-action-button icon-action-button--danger color-transition event-close"
                  type="button"
                  :aria-label="$t('stats.timelineCloseEvent')"
                  @click.stop="closeActiveEvent"
                >
                  <CancelIcon />
                </button>
                <div class="event-heading">
                  <div class="event-member">
                    <MemberSource
                      icon="flag"
                      :flag-source="event.image || '/images/missing-flag.png'"
                      :href="event.href"
                      :micronation-name="event.periodName"
                      :width="46"
                      :height="32"
                    />
                  </div>
                </div>
                <div class="event-copy">
                  <strong>{{ event.periodName }}</strong>
                  <span>{{
                    $t(
                      `stats.timeline${event.type === 'dissolved' ? 'Dissolved' : 'Founded'}Suffix`
                    )
                  }}</span>
                </div>
                <div class="event-date-row">
                  <UncertaintyToggle v-if="event.uncertain" active disabled />
                  <time :datetime="event.date.toISOString()">{{ $formatDate(event.date) }}</time>
                </div>
              </article>
            </Transition>
          </div>
        </div>
        <div class="timeline-scrollbar">
          <input
            type="range"
            :min="scrollbarBounds.min"
            :max="scrollbarBounds.max"
            :value="scrollbarPosition"
            :disabled="scrollbarBounds.min >= scrollbarBounds.max"
            :aria-label="$t('stats.timelineScroll')"
            @input="onScrollbarInput"
          />
        </div>
        <footer class="timeline-footer">
          <div class="timeline-filter-groups">
            <div class="timeline-filter-group">
              <span class="legend-item">
                <i class="legend-dot micronation" aria-hidden="true"></i>
                {{ $t('stats.timelineMicronation') }}
              </span>
              <div class="timeline-filter-options">
                <label class="event-filter"><input v-model="showMicronationFoundations" type="checkbox" />{{ $t('stats.timelineFoundations') }}</label>
                <label class="event-filter"><input v-model="showMicronationDissolutions" type="checkbox" />{{ $t('stats.timelineDissolutions') }}</label>
              </div>
            </div>
            <div class="timeline-filter-group">
              <span class="legend-item">
                <i class="legend-dot organization" aria-hidden="true"></i>
                {{ $t('stats.timelineOrganization') }}
              </span>
              <div class="timeline-filter-options">
                <label class="event-filter"><input v-model="showOrganizationFoundations" type="checkbox" />{{ $t('stats.timelineFoundations') }}</label>
                <label class="event-filter"><input v-model="showOrganizationDissolutions" type="checkbox" />{{ $t('stats.timelineDissolutions') }}</label>
              </div>
            </div>
          </div>
          <span class="timeline-hint">{{ $t('stats.timelineHint') }}</span>
        </footer>
      </div>
      <Teleport to="body">
        <Transition name="event-card">
          <article
            v-if="verticalTimeline && activeEvent"
            class="event-popover mobile-event-popover"
            @pointerdown.stop
          >
            <button
              class="icon-action-button icon-action-button--danger color-transition event-close"
              type="button"
              :aria-label="$t('stats.timelineCloseEvent')"
              @click.stop="closeActiveEvent"
            >
              <CancelIcon />
            </button>
            <div class="event-heading">
              <div class="event-member">
                <MemberSource
                  icon="flag"
                  :flag-source="activeEvent.image || '/images/missing-flag.png'"
                  :href="activeEvent.href"
                  :micronation-name="activeEvent.periodName"
                  :width="46"
                  :height="32"
                />
              </div>
            </div>
            <div class="event-copy">
              <strong>{{ activeEvent.periodName }}</strong>
              <span>{{
                $t(
                  `stats.timeline${
                    activeEvent.type === 'dissolved' ? 'Dissolved' : 'Founded'
                  }Suffix`
                )
              }}</span>
            </div>
            <div class="event-date-row">
              <UncertaintyToggle v-if="activeEvent.uncertain" active disabled />
              <time :datetime="activeEvent.date.toISOString()">{{
                $formatDate(activeEvent.date)
              }}</time>
            </div>
          </article>
        </Transition>
      </Teleport>
    </template>
    <div v-else class="timeline-empty-state">
      <p class="timeline-empty">{{ $t('stats.timelineNoEvents') }}</p>
      <footer class="timeline-footer">
        <div class="timeline-filter-groups">
          <div class="timeline-filter-group">
            <span class="legend-item">
              <i class="legend-dot micronation" aria-hidden="true"></i>
              {{ $t('stats.timelineMicronation') }}
            </span>
            <div class="timeline-filter-options">
              <label class="event-filter"><input v-model="showMicronationFoundations" type="checkbox" />{{ $t('stats.timelineFoundations') }}</label>
              <label class="event-filter"><input v-model="showMicronationDissolutions" type="checkbox" />{{ $t('stats.timelineDissolutions') }}</label>
            </div>
          </div>
          <div class="timeline-filter-group">
            <span class="legend-item">
              <i class="legend-dot organization" aria-hidden="true"></i>
              {{ $t('stats.timelineOrganization') }}
            </span>
            <div class="timeline-filter-options">
              <label class="event-filter"><input v-model="showOrganizationFoundations" type="checkbox" />{{ $t('stats.timelineFoundations') }}</label>
              <label class="event-filter"><input v-model="showOrganizationDissolutions" type="checkbox" />{{ $t('stats.timelineDissolutions') }}</label>
            </div>
          </div>
        </div>
      </footer>
    </div>
    </div>
  </section>
</template>

<style scoped>
.timeline-page {
  display: flex;
  flex-direction: column;
  gap: 18px;
}
.timeline-heading {
  display: flex;
  align-items: center;
  flex-direction: column;
  gap: 7px;
  text-align: center;
}
.timeline-heading h1 {
  margin: 0;
}
.timeline-heading p {
  margin: 0;
  color: var(--color-muted);
}
.timeline-toolbar {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  max-width: 100%;
  box-sizing: border-box;
  min-height: 66px;
  margin: 0;
  padding: 12px 16px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-xl) var(--radius-xl) 0 0;
  background: var(--color-background-soft);
}
.timeline-workspace--fullscreen {
  display: flex;
  width: 100%;
  height: 100dvh;
  flex-direction: column;
  margin: 0;
  overflow: hidden;
  background: var(--color-surface);
}
.timeline-workspace--fullscreen .timeline-toolbar {
  flex: 0 0 auto;
  border-radius: 0;
}
.timeline-workspace--fullscreen .timeline-panel,
.timeline-workspace--fullscreen .timeline-empty-state {
  display: flex;
  flex: 1 1 auto;
  min-height: 0;
  flex-direction: column;
  border-radius: 0;
}
.timeline-workspace--fullscreen .timeline-canvas {
  flex: 1 1 auto;
  height: auto;
  min-height: 0;
}
.timeline-controls {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
}
.date-picker-shell {
  flex: 0 0 205px;
  width: 205px;
}
.date-picker-shell :deep(.vue-datepicker) {
  width: 100%;
}
.date-picker-shell :deep(.dp__input) {
  min-height: 38px;
  font-size: 13px;
}
.timeline-panel {
  border: 1px solid var(--color-border);
  border-top: 0;
  border-radius: 0 0 var(--radius-xl) var(--radius-xl);
  background: var(--color-background-soft);
}
.timeline-canvas {
  position: relative;
  height: 480px;
  overflow: visible;
  touch-action: pan-y;
  cursor: grab;
  user-select: none;
}
.timeline-canvas.dragging {
  cursor: grabbing;
}
.timeline-track {
  position: absolute;
  top: 50%;
  right: 0;
  left: 0;
  height: 3px;
  background: var(--color-border);
  transform: translateY(-50%);
}
.timeline-tick {
  position: absolute;
  top: 50%;
  left: var(--position);
  width: 0;
  height: 160px;
  border-left: 1px solid var(--color-border);
  color: var(--color-muted);
  font-size: 14px;
  font-weight: 650;
}
.timeline-month-tick {
  position: absolute;
  top: 50%;
  left: var(--position);
  width: 0;
  height: 160px;
  border-left: 1px solid color-mix(in srgb, var(--color-accent) 42%, transparent);
  color: var(--color-muted);
  font-size: 12px;
  font-weight: 600;
  transition: left 180ms ease;
}
.timeline-month-tick.month-year-start {
  border-left: 2px solid color-mix(in srgb, var(--color-accent) 55%, var(--color-border));
}
.timeline-month-tick span {
  position: absolute;
  top: 154px;
  left: 5px;
  white-space: nowrap;
}
.months-visible .timeline-tick {
  top: auto;
  bottom: 50%;
  height: 160px;
  border-left: 2px solid color-mix(in srgb, var(--color-accent) 55%, var(--color-border));
  color: var(--color-heading);
}
.months-visible .timeline-tick span {
  position: absolute;
  top: auto;
  bottom: 154px;
  left: 5px;
  color: var(--color-heading);
  font-size: 15px;
  font-weight: 750;
  white-space: nowrap;
}
.timeline-tick span {
  position: absolute;
  top: 154px;
  left: 5px;
  white-space: nowrap;
}
.timeline-event {
  position: absolute;
  top: calc(50% + var(--lane-offset));
  left: var(--position);
  z-index: 2;
  transform: translate(-50%, -50%);
  transition: left 180ms ease;
}
.timeline-event.is-active {
  z-index: 20;
}
.event-marker {
  display: block;
  width: 13px;
  height: 13px;
  padding: 0;
  border: 2px solid var(--color-background-soft);
  border-radius: 50%;
  background: #57a6e8;
  box-shadow: 0 0 0 1px #3484c6;
  cursor: pointer;
  transition:
    transform 180ms ease,
    box-shadow 180ms ease,
    background-color 180ms ease;
}
.organization .event-marker {
  background: #e8a64c;
  box-shadow: 0 0 0 1px #c27b1e;
}
.event-marker:hover,
.is-active .event-marker {
  transform: scale(1.4);
}
.event-popover {
  position: absolute;
  bottom: 48px;
  left: 50%;
  display: grid;
  gap: 7px;
  width: 245px;
  padding: 14px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  background: var(--color-surface-raised);
  box-shadow: var(--shadow-soft);
  color: var(--color-text);
  cursor: default;
  transform: translateX(-50%);
}
.event-popover::after {
  position: absolute;
  top: 100%;
  left: 50%;
  width: 1px;
  height: 48px;
  background: linear-gradient(
    to bottom,
    color-mix(in srgb, var(--color-accent) 42%, transparent),
    color-mix(in srgb, var(--color-accent) 8%, transparent)
  );
  content: '';
}
.event-popover::before {
  position: absolute;
  top: calc(100% - 2px);
  left: calc(50% - 2px);
  z-index: 1;
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: color-mix(in srgb, var(--color-accent) 55%, var(--color-surface-raised));
  content: '';
}
.event-popover.popover-below {
  top: 40px;
  bottom: auto;
}
.event-popover.popover-below::after {
  top: auto;
  bottom: 100%;
  background: linear-gradient(
    to top,
    color-mix(in srgb, var(--color-accent) 42%, transparent),
    color-mix(in srgb, var(--color-accent) 8%, transparent)
  );
}
.event-popover.popover-below::before {
  top: auto;
  bottom: calc(100% - 2px);
}
.event-popover.popover-left {
  left: 0;
  transform: none;
}
.event-popover.popover-right {
  right: 0;
  left: auto;
  transform: none;
}
.event-close {
  position: absolute;
  top: 7px;
  right: 7px;
  display: flex;
  width: 25px;
  height: 25px;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
  padding: 0;
  border: 1px solid var(--color-border);
  border-radius: 50%;
  background: transparent;
  color: var(--color-muted);
  cursor: pointer;
}
.event-close :deep(svg) {
  display: block;
  width: 12px;
  height: 12px;
  overflow: visible;
}
.event-close path {
  fill: none;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-width: 1.7;
}
.event-card-enter-active,
.event-card-leave-active {
  transition:
    opacity 160ms ease,
    transform 180ms ease;
}
.event-card-enter-from,
.event-card-leave-to {
  opacity: 0;
  transform: translate(-50%, 6px) scale(0.98);
}
.popover-below.event-card-enter-from,
.popover-below.event-card-leave-to {
  transform: translate(-50%, -6px) scale(0.98);
}
.event-popover time {
  color: var(--color-muted);
  font-size: 12px;
}
.event-date-row {
  display: flex;
  align-items: center;
  gap: 4px;
}
.event-date-row :deep(.uncertainty-toggle) {
  margin: 0;
}
.event-heading {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 6px;
}
.event-heading > strong {
  min-width: 0;
  max-width: calc(100% - 32px);
  color: var(--color-heading);
  font-size: 14px;
  font-weight: 700;
  line-height: 1.45;
}
.event-copy {
  display: flex;
  flex-direction: column;
  max-width: calc(100% - 32px);
  gap: 0;
  font-size: 14px;
  font-weight: 400;
  line-height: 1.45;
}
.event-copy strong {
  color: var(--color-heading);
  font-weight: 700;
}
.event-copy > span {
  display: block;
  line-height: inherit;
}
.event-heading .event-member :deep(.source-container) {
  margin: 0;
}
.event-member {
  display: flex;
  align-items: center;
  gap: 8px;
}
.timeline-footer {
  padding: 12px 16px 14px;
  border-top: 1px solid var(--color-border);
  color: var(--color-muted);
  font-size: 13px;
}
.timeline-filter-groups {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}
.timeline-scrollbar {
  padding: 0 16px 12px;
}
.timeline-scrollbar input {
  display: block;
  width: 100%;
  height: 18px;
  margin: 0;
  accent-color: var(--color-accent);
  cursor: ew-resize;
}
.timeline-scrollbar input:disabled {
  cursor: default;
  opacity: 0.5;
}
.legend-item,
.event-filter,
.timeline-hint {
  display: inline-flex;
  align-items: center;
  gap: 7px;
}
.timeline-filter-group {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 10px;
  min-width: 0;
  padding: 10px 12px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-background-soft);
}
.timeline-filter-options {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 16px;
}
.event-filter {
  cursor: pointer;
  white-space: nowrap;
}
.event-filter input {
  margin: 0;
  accent-color: var(--color-accent);
}
.legend-dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: #57a6e8;
}
.legend-dot.organization {
  background: #e8a64c;
}
.timeline-hint {
  margin-top: 10px;
}
.timeline-empty {
  margin: 0;
  padding: 32px;
  color: var(--color-muted);
  text-align: center;
}
.timeline-empty-state {
  overflow: hidden;
  border: 1px solid var(--color-border);
  border-top: 0;
  border-radius: 0 0 var(--radius-xl) var(--radius-xl);
  background: var(--color-background-soft);
}
.timeline-toolbar + .timeline-panel,
.timeline-toolbar + .timeline-empty-state {
  border-top: 1px solid var(--color-border);
}
.dragging .timeline-event,
.dragging .timeline-month-tick {
  transition: none;
}
@media (prefers-reduced-motion: reduce) {
  .timeline-month-tick,
  .timeline-event,
  .event-marker,
  .event-close,
  .event-card-enter-active,
  .event-card-leave-active {
    transition: none;
  }
}
@media (max-width: 760px) {
  .timeline-heading {
    align-items: center;
  }
  .timeline-controls {
    align-items: center;
    flex-wrap: wrap;
  }
  .date-picker-shell {
    flex: 1 1 180px;
    width: auto;
  }
  .timeline-toolbar {
    width: 100%;
  }
  .timeline-controls {
    width: 100%;
    flex-wrap: wrap;
  }
  .timeline-canvas {
    height: var(--mobile-canvas-height);
    min-height: 440px;
    overflow: hidden;
    touch-action: pan-y;
  }
  .timeline-canvas.is-vertical .timeline-track {
    top: 0;
    right: auto;
    bottom: 0;
    left: 50%;
    width: 3px;
    height: auto;
    transform: translateX(-50%);
  }
  .timeline-canvas.is-vertical .timeline-tick {
    top: var(--position);
    left: calc(50% - 78px);
    width: 78px;
    height: 2px;
    border-top: 2px solid color-mix(in srgb, var(--color-accent) 60%, var(--color-border));
    border-left: 0;
    font-size: 14px;
    font-weight: 650;
  }
  .timeline-canvas.is-vertical .timeline-tick {
    bottom: auto;
  }
  .timeline-canvas.is-vertical .timeline-tick span {
    position: absolute;
    top: 50%;
    right: calc(100% + 8px);
    bottom: auto;
    left: auto;
    transform: translateY(-50%);
  }
  .timeline-canvas.is-vertical .timeline-month-tick {
    top: var(--position);
    left: 50%;
    width: 62px;
    height: 2px;
    border-top: 2px solid color-mix(in srgb, var(--color-accent) 60%, var(--color-border));
    border-left: 0;
    font-size: 12px;
    font-weight: 600;
  }
  .timeline-canvas.is-vertical .timeline-month-tick.month-year-start {
    border-top: 2px solid color-mix(in srgb, var(--color-accent) 60%, var(--color-border));
  }
  .timeline-canvas.is-vertical .timeline-month-tick span {
    position: absolute;
    top: 50%;
    left: calc(100% + 8px);
    transform: translateY(-50%);
  }
  .timeline-canvas.is-vertical .timeline-event {
    top: var(--position);
    left: calc(50% + var(--lane-offset));
  }
  .months-visible .timeline-canvas.is-vertical .timeline-tick {
    left: calc(50% - 78px);
    width: 78px;
    height: 2px;
    border-top: 2px solid color-mix(in srgb, var(--color-accent) 60%, var(--color-border));
    border-left: 0;
    color: var(--color-heading);
  }
  .months-visible .timeline-canvas.is-vertical .timeline-tick span {
    color: var(--color-heading);
    font-size: 15px;
    font-weight: 750;
  }
  .mobile-event-popover {
    position: fixed;
    top: 50%;
    right: auto;
    bottom: auto;
    left: 50%;
    z-index: 2000;
    width: min(245px, calc(100vw - 32px));
    transform: translate(-50%, -50%);
  }
  .mobile-event-popover.event-card-enter-from,
  .mobile-event-popover.event-card-leave-to {
    transform: translate(-50%, calc(-50% + 7px)) scale(0.98);
  }
  .timeline-filter-groups {
    grid-template-columns: 1fr;
  }
}
</style>
