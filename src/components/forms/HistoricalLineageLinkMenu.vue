<script setup>
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { HISTORICAL_LINEAGE_RELATIONS } from '../../constants/historicalLineage.js'

defineProps({
  canClearLinks: { type: Boolean, default: false }
})

const emit = defineEmits(['link', 'clear-links'])
const menuOpen = ref(false)
const linkButton = ref(null)
const linkMenu = ref(null)
const menuPosition = ref({ left: '0px', top: '0px' })
// Teleported overlays must live inside the fullscreen element: the browser
// top layer hides anything teleported to body while fullscreen is active.
const menuTeleportTarget = ref('body')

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
    menuTeleportTarget.value = document.fullscreenElement || 'body'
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

function chooseLink(type) {
  closeLinkMenu()
  emit('link', type)
}
</script>

<template>
  <div class="lineage-link-menu-wrap">
    <button
      ref="linkButton"
      class="lineage-card-action"
      type="button"
      aria-haspopup="menu"
      :aria-expanded="menuOpen"
      @click.stop="toggleLinkMenu"
    >
      <span aria-hidden="true">↗</span><span>{{ $t('entryForm.periods.link') }}</span>
    </button>
    <Teleport :to="menuTeleportTarget">
      <div v-if="menuOpen" ref="linkMenu" class="lineage-link-menu" :style="menuPosition" role="menu" @click.stop>
        <button v-for="option in HISTORICAL_LINEAGE_RELATIONS" :key="option.type" type="button" role="menuitem" :style="{ '--link-color': option.color }" @click="chooseLink(option.type)">
          <span aria-hidden="true">{{ option.icon }}</span>{{ $t(`entryForm.periods.relation.${option.type}`) }}
        </button>
        <hr class="lineage-link-menu-divider" />
        <button type="button" role="menuitem" :disabled="!canClearLinks" @click="closeLinkMenu(); emit('clear-links')">
          <span aria-hidden="true">×</span>{{ $t('entryForm.periods.clearLinks') }}
        </button>
      </div>
    </Teleport>
  </div>
</template>

<style scoped src="../../styles/components/HistoricalLineageLinkMenu.css"></style>
