<script setup>
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { formatDate, translate } from '../../i18n.js'
import { HISTORICAL_LINEAGE_RELATIONS } from '../../constants/historicalLineage.js'
import { dateSeconds } from '../../utils/historicalLineageLayout.js'
import TrashIcon from '../icons/TrashIcon.vue'

const props = defineProps({
  node: { type: Object, required: true },
  selected: { type: Boolean, default: false },
  locked: { type: Boolean, default: false },
  image: { type: String, default: '' },
  targetMode: { type: Boolean, default: false },
  readOnly: { type: Boolean, default: false },
  projectCurrent: { type: Boolean, default: false },
  parentState: { type: Boolean, default: false },
  containerColor: { type: String, default: '' },
  containerParentName: { type: String, default: '' },
  containerParentColor: { type: String, default: '' },
  canSetProjectCurrent: { type: Boolean, default: false },
  canClearLinks: { type: Boolean, default: false },
  contextOnly: { type: Boolean, default: false },
  embedded: { type: Boolean, default: false },
  sidebar: { type: Boolean, default: false }
})

const emit = defineEmits(['select', 'link', 'clear-links', 'remove', 'set-current'])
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
    :class="{ 'is-current': node.current, 'is-selected': selected, 'is-locked': locked, 'is-target': targetMode, 'is-read-only': readOnly, 'is-context-only': contextOnly, 'has-container': Boolean(containerColor), 'is-embedded': embedded }"
    :style="containerColor ? { '--container-color': containerColor } : null"
    :role="readOnly || contextOnly ? 'button' : undefined"
    :tabindex="readOnly || contextOnly ? 0 : undefined"
    @click="emit('select')"
    @keydown.enter.prevent="(readOnly || contextOnly) && emit('select')"
    @keydown.space.prevent="(readOnly || contextOnly) && emit('select')"
  >
    <span
      v-if="parentState"
      class="lineage-state-tab"
      :style="{ '--container-color': containerColor || '#8b5cf6' }"
      :title="$t('entryForm.periods.sovereignLabel')"
    ><span class="lineage-state-tab-label">{{ $t('entryForm.periods.sovereignLabel') }}</span></span>
    <span
      v-else-if="containerParentName"
      class="lineage-state-tab"
      :style="{ '--container-color': containerParentColor || '#8b5cf6' }"
      :title="$t('entryForm.periods.constituentOf', { name: containerParentName })"
    ><span class="lineage-state-tab-label">{{ $t('entryForm.periods.constituentLabel') }}</span></span>
    <div class="lineage-card-content">
      <header class="lineage-card-header">
        <img v-if="image" class="lineage-card-image" :src="image" alt="" />
        <span v-else class="lineage-card-image lineage-card-image--empty" aria-hidden="true"></span>
        <div class="lineage-card-text">
          <strong>{{ node.nameMain || $t('entryForm.periods.stageWithoutName') }}<template v-if="node.nameTitle">, {{ node.nameTitle }}</template></strong>
          <span>{{ rangeLabel() }}</span>
        </div>
        <div class="lineage-card-pills">
          <span v-if="node.current" class="lineage-current-pill">{{ $t('entryForm.periods.current') }}</span>
        </div>
      </header>
    <footer v-if="sidebar || (!readOnly && !contextOnly && !node.system)" class="lineage-card-toolbar">
      <template v-if="sidebar">
        <span class="lineage-unlinked-label">{{ $t('entryForm.periods.unlinked') }}</span>
        <button
          v-if="!node.current"
          class="lineage-card-action lineage-card-delete"
          type="button"
          :aria-label="$t('entryForm.periods.removeStage')"
          :title="$t('entryForm.periods.removeStage')"
          @click.stop="emit('remove')"
        ><TrashIcon class="lineage-trash-icon" /></button>
      </template>
      <template v-else>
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
      </template>
    </footer>
    </div>
  </article>
</template>

<style scoped src="../../styles/components/HistoricalLineageStageCard.css"></style>
