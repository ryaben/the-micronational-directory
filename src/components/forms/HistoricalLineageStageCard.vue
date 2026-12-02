<script setup>
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { formatDate, translate } from '../../i18n.js'
import { HISTORICAL_LINEAGE_RELATIONS } from '../../constants/historicalLineage.js'
import TrashIcon from '../icons/TrashIcon.vue'

const props = defineProps({
  node: { type: Object, required: true },
  selected: { type: Boolean, default: false },
  locked: { type: Boolean, default: false },
  image: { type: String, default: '' },
  targetMode: { type: Boolean, default: false },
  readOnly: { type: Boolean, default: false },
  projectCurrent: { type: Boolean, default: false },
  canSetProjectCurrent: { type: Boolean, default: false },
  canClearLinks: { type: Boolean, default: false },
  contextOnly: { type: Boolean, default: false }
})

const emit = defineEmits(['select', 'drag-start', 'link', 'clear-links', 'remove', 'set-current'])
const menuOpen = ref(false)
const linkButton = ref(null)
const linkMenu = ref(null)
const menuPosition = ref({ left: '0px', top: '0px' })

function positionLinkMenu() {
  const button = linkButton.value
  if (!button) return
  const rect = button.getBoundingClientRect()
  const width = linkMenu.value?.offsetWidth || 220
  const height = linkMenu.value?.offsetHeight || 240
  const left = Math.min(Math.max(8, rect.right - width), window.innerWidth - width - 8)
  const top = rect.top - height - 8 >= 8 ? rect.top - 8 : rect.bottom + 8
  menuPosition.value = { left: `${left}px`, top: `${top}px` }
}

async function toggleLinkMenu() {
  menuOpen.value = !menuOpen.value
  if (menuOpen.value) {
    await nextTick()
    positionLinkMenu()
  }
}

function closeLinkMenu() {
  menuOpen.value = false
}

onMounted(() => {
  window.addEventListener('resize', closeLinkMenu)
  window.addEventListener('scroll', closeLinkMenu, true)
})
onBeforeUnmount(() => {
  window.removeEventListener('resize', closeLinkMenu)
  window.removeEventListener('scroll', closeLinkMenu, true)
})

function dateSeconds(value) {
  if (value instanceof Date) return Math.floor(value.getTime() / 1000)
  if (value?._seconds != null) return Number(value._seconds)
  if (value?.seconds != null) return Number(value.seconds)
  if (value == null || value === '') return null
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : Math.floor(date.getTime() / 1000)
}

function rangeLabel() {
  const from = dateSeconds(props.node.from ?? props.node.foundationDate)
  const to = dateSeconds(props.node.to ?? props.node.dissolutionDate)
  return `${from == null ? '…' : formatDate({ _seconds: from })} – ${to == null ? translate('directory.present') : formatDate({ _seconds: to })}`
}

function chooseLink(type) {
  closeLinkMenu()
  emit('link', type)
}
</script>

<template>
  <article
    class="lineage-stage-card"
    :class="{ 'is-current': node.current, 'is-selected': selected, 'is-locked': locked, 'is-target': targetMode, 'is-read-only': readOnly, 'is-context-only': contextOnly }"
    :role="readOnly || contextOnly ? 'button' : undefined"
    :tabindex="readOnly || contextOnly ? 0 : undefined"
    @click="emit('select')"
    @keydown.enter.prevent="(readOnly || contextOnly) && emit('select')"
    @keydown.space.prevent="(readOnly || contextOnly) && emit('select')"
  >
    <div v-if="!readOnly && !contextOnly"
      class="lineage-card-drag-handle"
      :class="{ 'is-disabled': locked }"
      :title="locked ? $t('entryForm.periods.stageLocked') : $t('entryForm.periods.dragStage')"
      :aria-label="locked ? $t('entryForm.periods.stageLocked') : $t('entryForm.periods.dragStage')"
      @pointerdown="!locked && emit('drag-start', $event)"
    >⠿</div>
    <div class="lineage-card-content">
      <header class="lineage-card-header">
        <img v-if="image" class="lineage-card-image" :src="image" alt="" />
        <span v-else class="lineage-card-image lineage-card-image--empty" aria-hidden="true"></span>
        <div class="lineage-card-text">
          <strong>{{ node.nameMain || $t('entryForm.periods.stageWithoutName') }}<template v-if="node.nameTitle">, {{ node.nameTitle }}</template></strong>
          <span>{{ rangeLabel() }}</span>
        </div>
        <span v-if="node.current" class="lineage-current-pill">{{ $t('entryForm.periods.current') }}</span>
      </header>
    <footer v-if="!readOnly && !contextOnly && !node.system" class="lineage-card-toolbar">
        <span v-if="targetMode" class="lineage-target-hint">{{ $t('entryForm.periods.targetStage') }}</span>
        <span v-else-if="locked" class="lineage-locked-label">{{ $t('entryForm.periods.linkedBranch') }}</span>
        <span v-else class="lineage-unlinked-label">{{ $t('entryForm.periods.unlinked') }}</span>
        <button v-if="!node.current"
          class="lineage-card-action lineage-set-current"
          type="button"
          :disabled="projectCurrent ? (!canSetProjectCurrent || Boolean(node.ref)) : (!locked && !canSetProjectCurrent)"
          :title="$t(projectCurrent ? (node.ref ? 'entryForm.periods.importedCannotBeCurrent' : 'entryForm.periods.setAsProjectCurrentHelp') : 'entryForm.periods.setAsCurrentHelp')"
          @click.stop="emit('set-current')"
        >{{ $t('entryForm.periods.setAsCurrent') }}</button>
        <button v-else-if="projectCurrent" class="lineage-card-action lineage-set-current" type="button" @click.stop="emit('set-current')">{{ $t('entryForm.periods.removeCurrent') }}</button>
        <div v-if="!targetMode" class="lineage-link-menu-wrap">
          <button ref="linkButton" class="lineage-card-action" type="button" aria-haspopup="menu" :aria-expanded="menuOpen" @click.stop="toggleLinkMenu">
            <span aria-hidden="true">↗</span><span>{{ $t('entryForm.periods.link') }}</span>
          </button>
          <Teleport to="body">
          <div v-if="menuOpen" ref="linkMenu" class="lineage-link-menu" :style="menuPosition" role="menu" @click.stop>
            <button v-for="option in HISTORICAL_LINEAGE_RELATIONS" :key="option.type" type="button" role="menuitem" @click="chooseLink(option.type)">
              <span aria-hidden="true">{{ option.icon }}</span>{{ $t(`entryForm.periods.relation.${option.type}`) }}
            </button>
            <hr class="lineage-link-menu-divider" />
            <button type="button" role="menuitem" :disabled="!canClearLinks" @click="closeLinkMenu(); emit('clear-links')">
              <span aria-hidden="true">×</span>{{ $t('entryForm.periods.clearLinks') }}
            </button>
          </div>
          </Teleport>
        </div>
        <button v-if="!node.current" class="lineage-card-action lineage-card-delete" type="button" :aria-label="$t('entryForm.periods.removeStage')" :title="$t('entryForm.periods.removeStage')" @click.stop="emit('remove')"><TrashIcon class="lineage-trash-icon" /></button>
      </footer>
    </div>
  </article>
</template>

<style scoped>
.lineage-stage-card { display: grid; grid-template-columns: 34px minmax(0, 1fr); width: 430px; overflow: visible; border: 1px solid var(--color-border); border-radius: var(--radius-lg); background: var(--color-surface-raised); color: var(--color-text); box-shadow: 0 8px 22px #0002; }
.lineage-stage-card.is-read-only { width: 340px; grid-template-columns: minmax(0, 1fr); cursor: pointer; }
.lineage-stage-card.is-read-only:hover { border-color: var(--color-accent); }
.lineage-stage-card.is-read-only .lineage-card-content { grid-column: 1; }
.lineage-stage-card.is-context-only { opacity: .76; filter: grayscale(.45); }
.lineage-stage-card.is-context-only.is-target { opacity: 1; filter: none; }
.lineage-stage-card.is-current { border-color: var(--color-accent); }
.lineage-stage-card.is-selected { outline: 2px solid var(--color-accent); outline-offset: 2px; }
.lineage-stage-card.is-target { border-color: #53b2a4; box-shadow: 0 0 0 2px #53b2a455; }
.lineage-card-drag-handle { grid-column: 1; grid-row: 1; display: flex; align-items: center; justify-content: center; min-height: 100%; border-right: 1px solid var(--color-border); color: var(--color-muted); cursor: grab; touch-action: none; user-select: none; }
.lineage-card-drag-handle:active { cursor: grabbing; }
.lineage-card-drag-handle.is-disabled { cursor: not-allowed; opacity: .55; }
.lineage-card-content { grid-column: 2; min-width: 0; }
.lineage-stage-card .lineage-card-header { display: grid !important; grid-template-columns: 54px minmax(0, 1fr) auto; align-items: center; justify-items: stretch; gap: 13px; min-height: 92px; padding: 15px; text-align: left; }
.lineage-stage-card .lineage-card-image { display: block; flex: none; width: 54px !important; height: 40px !important; max-width: 54px; object-fit: contain; border-radius: 4px; background: #fff; }
.lineage-card-image--empty { background: color-mix(in srgb, var(--color-border) 55%, transparent); }
.lineage-stage-card .lineage-card-text { display: grid; min-width: 0; gap: 5px; justify-items: stretch; text-align: left; }
.lineage-card-text strong { overflow-wrap: anywhere; font-size: 15px; line-height: 1.4; }
.lineage-card-text > span { color: var(--color-muted); font-size: 13px; }
.lineage-current-pill { margin-left: auto; border-radius: 999px; padding: 4px 8px; color: var(--color-accent); background: color-mix(in srgb, var(--color-accent) 12%, transparent); font-size: 11px; white-space: nowrap; }
.lineage-card-toolbar { position: relative; display: flex; align-items: center; justify-content: flex-end; gap: 8px; min-height: 56px; padding: 8px 12px; border-top: 1px solid var(--color-border); background: color-mix(in srgb, var(--color-surface) 70%, transparent); }
.lineage-card-action { display: inline-flex; align-items: center; justify-content: center; gap: 7px; min-width: 42px; height: 40px; padding: 0 12px; border: 1px solid var(--color-border); border-radius: var(--radius-md); color: var(--color-heading); background: var(--color-surface-raised); font: inherit; font-size: 13px; cursor: pointer; }
.lineage-card-action:hover { border-color: var(--color-accent); color: var(--color-accent); }
.lineage-card-action:disabled { opacity: .48; cursor: not-allowed; }
.lineage-card-delete { width: 42px; padding: 0; color: var(--color-muted); font-size: 18px; }
.lineage-link-menu-wrap { position: relative; }
.lineage-link-menu { position: fixed; z-index: 1200; display: grid; min-width: 200px; padding: 5px; border: 1px solid var(--color-border); border-radius: var(--radius-md); background: var(--color-surface-raised); box-shadow: 0 10px 28px #0005; }
.lineage-link-menu button { display: flex; align-items: center; gap: 10px; padding: 9px 10px; border: 0; border-radius: 6px; color: var(--color-text); background: transparent; font: inherit; text-align: left; cursor: pointer; }
.lineage-link-menu button:hover { color: var(--color-accent); background: var(--color-surface); }
.lineage-link-menu button:disabled { opacity: .45; cursor: not-allowed; }
.lineage-link-menu-divider { width: calc(100% - 12px); margin: 4px 6px; border: 0; border-top: 1px solid var(--color-border); }
.lineage-target-hint, .lineage-locked-label, .lineage-unlinked-label { margin-right: auto; color: var(--color-muted); font-size: 12px; }
.lineage-unlinked-label { color: #d9a75b; }
.lineage-trash-icon { width: 17px; height: 17px; }
</style>
