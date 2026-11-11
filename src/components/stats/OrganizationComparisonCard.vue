<script setup>
import { ref } from 'vue'
import AnimateHeight from 'vue-animate-height'
import MemberSource from '../directory/MemberSource.vue'

defineProps({
  title: { type: String, required: true },
  logo: { type: String, default: '' },
  subtitle: { type: String, default: '' },
  members: { type: Array, default: () => [] },
  variant: { type: String, default: 'organization' },
  actionLabel: { type: String, default: '' },
  actionDisabled: { type: Boolean, default: false },
  removable: { type: Boolean, default: false },
  dragging: { type: Boolean, default: false }
})
const emit = defineEmits(['compare', 'connect', 'remove'])
const expanded = ref(false)

function memberHref(member) { return `/directory/${encodeURIComponent(member.name)}` }
</script>

<template>
  <article class="comparison-card interactive-card interactive-card--subtle" :class="[`comparison-card--${variant}`, { 'is-dragging': dragging }]">
    <span class="card-drag-handle" :title="$t('stats.networkDragCard')" :aria-label="$t('stats.networkDragCard')">⠿</span>
    <div class="card-content">
      <button class="card-title-toggle" type="button" :aria-expanded="expanded" @click="expanded = !expanded">
        <img v-if="logo" class="organization-logo" :src="logo" alt="" />
        <span class="title-block">
          <span class="card-title">{{ title }}</span>
          <span class="card-subtitle">{{ subtitle }}</span>
        </span>
        <span class="disclosure-indicator" aria-hidden="true">{{ expanded ? '−' : '+' }}</span>
      </button>

      <AnimateHeight class="card-members-collapse" :duration="260" :height="expanded ? 'auto' : 0" :animate-opacity="true">
        <div v-if="members.length" class="member-grid">
          <MemberSource v-for="member in members" :key="member.id || member.name" :href="memberHref(member)"
            :flag-source="member.flag || '/images/missing-flag.png'" :width="60" :height="40"
            :micronation-name="member.name" icon="flag" />
        </div>
        <p v-else class="empty-members">{{ $t(variant === 'comparison' ? 'stats.networkNoShared' : 'stats.networkAllMembersCompared') }}</p>
      </AnimateHeight>

      <footer v-if="actionLabel || removable" class="card-actions">
        <button v-if="actionLabel" class="card-action-button color-transition" type="button" :disabled="actionDisabled"
          @click="variant === 'comparison' ? emit('connect') : emit('compare')">{{ actionLabel }}</button>
        <button v-if="removable" class="remove-card-button color-transition" type="button"
          :aria-label="$t(variant === 'comparison' ? 'stats.networkRemoveComparison' : 'stats.networkRemoveCard', { name: title })" @click="emit('remove')">
          {{ variant === 'comparison' ? $t('stats.networkDelete') : '×' }}
        </button>
      </footer>
    </div>
  </article>
</template>

<style scoped>
.comparison-card { display: grid; grid-template-columns: 34px minmax(0, 1fr); min-width: 0; overflow: hidden; border: 1px solid var(--color-border); border-radius: var(--radius-lg); background: var(--color-surface-raised); }
.comparison-card--comparison { border-color: color-mix(in srgb, #e5a93c 65%, var(--color-border)); background: color-mix(in srgb, #e5a93c 7%, var(--color-surface-raised)); }
.card-drag-handle { grid-column: 1; grid-row: 1; display: flex; align-items: center; justify-content: center; min-height: 100%; border-right: 1px solid var(--color-border); color: var(--color-muted); cursor: grab; touch-action: none; user-select: none; -webkit-user-select: none; }
.card-drag-handle:active { cursor: grabbing; }
.card-content { grid-column: 2; min-width: 0; }
.is-dragging, .is-dragging * { user-select: none !important; -webkit-user-select: none !important; }
.card-title-toggle { display: flex; align-items: center; gap: 10px; width: 100%; min-width: 0; padding: 14px; border: 0; border-radius: 0; color: inherit; background: transparent; text-align: left; cursor: pointer; }
.card-title-toggle:hover { background: var(--navbar-tab-background-color-hover); }
.organization-logo { flex: 0 0 52px; width: 52px; height: 46px; object-fit: contain; border-radius: 5px; background: var(--color-surface); }
.title-block { display: grid; flex: 1; min-width: 0; gap: 4px; }
.card-title { color: var(--color-heading); font-size: 14px; font-weight: 700; overflow-wrap: anywhere; }
.card-subtitle { color: var(--color-muted); font-size: 12px; }
.disclosure-indicator { flex: 0 0 auto; margin-left: 4px; color: var(--color-accent); font-weight: 700; }
.member-grid { display: flex; flex-wrap: wrap; align-items: start; gap: 12px 10px; padding: 14px; border-top: 1px solid var(--color-border); }
.member-grid > :deep(.source-container) { margin: 0; }
.empty-members { margin: 0; padding: 12px 14px; border-top: 1px solid var(--color-border); color: var(--color-muted); font-size: 12px; }
.card-actions { display: flex; justify-content: flex-end; gap: 8px; padding: 9px 12px; border-top: 1px solid var(--color-border); }
.card-action-button, .remove-card-button { min-height: 32px; padding: 6px 10px; border: 1px solid var(--color-border); border-radius: var(--radius-md); color: var(--color-link); background: var(--color-surface); font: inherit; font-size: 12px; cursor: pointer; }
.card-action-button:hover:not(:disabled), .remove-card-button:hover { transform: translateY(-1px); border-color: var(--color-accent); background: var(--navbar-tab-background-color-hover); box-shadow: var(--shadow-soft); }
.card-action-button:disabled { cursor: default; opacity: .65; }
.remove-card-button { min-width: 32px; color: var(--color-muted); font-size: 18px; line-height: 1; }
.comparison-card--comparison .remove-card-button { color: var(--color-text); font-size: 12px; }
</style>
