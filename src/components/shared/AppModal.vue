<script setup>
import { onBeforeUnmount, watch } from 'vue'

const props = defineProps({
  open: { type: Boolean, default: false },
  title: { type: String, required: true },
  eyebrow: { type: String, default: '' },
  ariaLabel: { type: String, default: '' },
  closeDisabled: { type: Boolean, default: false },
  closeOnOutside: { type: Boolean, default: true },
  scrollContent: { type: Boolean, default: false },
  size: {
    type: String,
    default: 'default',
    validator: (value) => ['default', 'wide'].includes(value)
  },
  titleAlign: {
    type: String,
    default: 'left',
    validator: (value) => ['left', 'center', 'right'].includes(value)
  }
})
const emit = defineEmits(['close'])

function close() {
  if (!props.closeDisabled) emit('close')
}

function onKeydown(event) {
  if (event.key === 'Escape' && props.closeOnOutside) close()
}

watch(() => props.open, (open) => {
  if (open) window.addEventListener('keydown', onKeydown)
  else window.removeEventListener('keydown', onKeydown)
}, { immediate: true })

onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))
</script>

<template>
  <Teleport to="body">
    <Transition name="opacity">
      <div v-if="open" class="app-modal-overlay" role="presentation" @click.self="closeOnOutside && close()">
        <section class="app-modal" :class="{ 'app-modal--wide': size === 'wide', 'app-modal--scroll-content': scrollContent }" role="dialog" aria-modal="true" :aria-label="ariaLabel || title">
          <header class="app-modal-header" :class="`app-modal-header--${titleAlign}`">
            <div class="app-modal-heading">
              <span v-if="eyebrow" class="app-modal-eyebrow">{{ eyebrow }}</span>
              <h2>{{ title }}</h2>
            </div>
            <div class="app-modal-actions">
              <slot name="actions" />
              <button type="button" class="app-modal-close" :disabled="closeDisabled" :aria-label="$t('common.close')" @click="close">
                <span aria-hidden="true">×</span>
              </button>
            </div>
          </header>
          <div class="app-modal-content"><slot /></div>
        </section>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.app-modal-overlay { position: fixed; z-index: 1000; inset: 0; display: grid; place-items: center; padding: 24px; background: rgb(10 15 25 / 68%); }
.app-modal { display: flex; width: min(1100px, 100%); max-height: min(90vh, 100%); flex-direction: column; overflow: hidden; border: 1px solid var(--color-border); border-radius: var(--radius-lg); background: var(--color-surface); box-shadow: var(--shadow-soft); }
.app-modal--wide { width: min(1600px, 100%); max-height: min(96vh, 100%); }
.app-modal--wide .app-modal-content { overflow: hidden; padding: 0; }
.app-modal--wide.app-modal--scroll-content .app-modal-content { overflow: auto; padding: 18px; }
.app-modal-header { position: relative; display: flex; flex: 0 0 auto; flex-direction: row; align-items: center; justify-content: space-between; gap: 16px; padding: 18px; border-bottom: 1px solid var(--color-border); text-align: left; line-height: normal; }
.app-modal-heading { min-width: 0; flex: 1 1 auto; }
.app-modal-header--right .app-modal-heading { text-align: right; }
.app-modal-header--center .app-modal-heading { position: absolute; top: 50%; left: 50%; width: calc(100% - 150px); transform: translate(-50%, -50%); text-align: center; }
.app-modal-eyebrow { color: var(--color-muted); font-size: 12px; }
.app-modal-header h2 { margin: 2px 0 0; color: var(--color-heading); font-size: 1.2rem; }
.app-modal-actions { display: flex; flex: 0 0 auto; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: 12px; margin-left: auto; }
.app-modal-close { display: inline-flex; width: 38px; height: 38px; flex: 0 0 38px; align-items: center; justify-content: center; border: 1px solid var(--color-border); border-radius: var(--radius-full); color: var(--color-muted); background: var(--color-surface); font: inherit; cursor: pointer; }
.app-modal-close span { font-size: 22px; font-weight: 400; line-height: 1; }
.app-modal-close:hover { color: #b3261e; border-color: #b3261e; background: color-mix(in srgb, #b3261e 8%, var(--color-surface)); }
.app-modal-close:disabled { cursor: wait; opacity: .65; }
.app-modal-content { min-height: 0; overflow: auto; padding: 18px; }
@media (max-width: 600px) { .app-modal-overlay { padding: 10px; } .app-modal-header { padding: 14px; } .app-modal-header--center .app-modal-heading { width: calc(100% - 96px); } .app-modal-actions { gap: 6px; } .app-modal-content { padding: 14px; } }
@media (max-width: 900px) and (orientation: landscape) { .app-modal-overlay { padding: 4px; } .app-modal--wide { width: 100%; height: calc(100dvh - 8px); max-height: calc(100dvh - 8px); border-radius: var(--radius-md); } .app-modal-header { padding: 8px 12px; } .app-modal--wide .app-modal-content { padding: 8px; } }
</style>
