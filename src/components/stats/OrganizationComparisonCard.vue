<script setup>
import { computed, ref } from 'vue'
import AnimateHeight from 'vue-animate-height'
import MemberSource from '../directory/MemberSource.vue'
import AddIcon from '../icons/AddIcon.vue'
import CancelIcon from '../icons/CancelIcon.vue'
import CompareIcon from '../icons/CompareIcon.vue'
import ConnectIcon from '../icons/ConnectIcon.vue'
import TrashIcon from '../icons/TrashIcon.vue'

const props = defineProps({
  title: { type: String, required: true },
  logo: { type: String, default: '' },
  profileHref: { type: String, default: '' },
  subtitle: { type: String, default: '' },
  members: { type: Array, default: () => [] },
  variant: { type: String, default: 'organization' },
  actionLabel: { type: String, default: '' },
  actionIcon: { type: String, default: '' },
  actionDisabled: { type: Boolean, default: false },
  removable: { type: Boolean, default: false },
  dragging: { type: Boolean, default: false }
})
const emit = defineEmits(['compare', 'connect', 'remove'])
const expanded = ref(false)

const actionIcons = {
  add: AddIcon,
  cancel: CancelIcon,
  compare: CompareIcon,
  connect: ConnectIcon
}

const resolvedProfileHref = computed(() => {
  if (props.profileHref) return props.profileHref
  if (props.variant === 'organization') {
    return `/organizations/${encodeURIComponent(props.title)}`
  }
  return ''
})

function memberHref(member) {
  return `/directory/${encodeURIComponent(member.name)}`
}
</script>

<template>
  <article
    class="comparison-card interactive-card interactive-card--subtle"
    :class="[`comparison-card--${variant}`, { 'is-dragging': dragging }]"
  >
    <span
      class="card-drag-handle"
      :title="$t('stats.networkDragCard')"
      :aria-label="$t('stats.networkDragCard')"
      >⠿</span
    >
    <div class="card-content">
      <div class="card-header" @click="expanded = !expanded">
        <MemberSource
          v-if="logo || resolvedProfileHref"
          class="organization-logo-source"
          :flag-source="logo || '/images/missing-flag.png'"
          :href="resolvedProfileHref"
          :width="60"
          :height="40"
          :micronation-name="title"
          icon="flag"
        />
        <button
          class="card-title-toggle"
          type="button"
          :aria-expanded="expanded"
          @click.stop="expanded = !expanded"
        >
          <span class="title-block">
            <span class="card-title">{{ title }}</span>
            <span class="card-subtitle">{{ subtitle }}</span>
          </span>
          <span class="disclosure-indicator" aria-hidden="true">{{ expanded ? '−' : '+' }}</span>
        </button>
      </div>

      <AnimateHeight
        class="card-members-collapse"
        :duration="260"
        :height="expanded ? 'auto' : 0"
        :animate-opacity="true"
      >
        <div v-if="members.length" class="member-grid">
          <MemberSource
            v-for="member in members"
            :key="member.id || member.name"
            :href="memberHref(member)"
            :flag-source="member.flag || '/images/missing-flag.png'"
            :width="60"
            :height="40"
            :micronation-name="member.name"
            icon="flag"
          />
        </div>
        <p v-else class="empty-members">
          {{
            $t(
              variant === 'comparison' ? 'stats.networkNoShared' : 'stats.networkAllMembersCompared'
            )
          }}
        </p>
      </AnimateHeight>

      <footer v-if="actionLabel || removable" class="card-actions">
        <button
          v-if="actionLabel"
          class="card-action-button color-transition"
          :class="{ 'card-action-button--icon': actionIcon }"
          type="button"
          :disabled="actionDisabled"
          :aria-label="actionIcon ? actionLabel : undefined"
          :title="actionIcon ? actionLabel : undefined"
          @click="variant === 'comparison' ? emit('connect') : emit('compare')"
        >
          <component :is="actionIcons[actionIcon]" v-if="actionIcon" class="card-action-icon" />
          <span v-else>{{ actionLabel }}</span>
        </button>
        <button
          v-if="removable"
          class="remove-card-button color-transition"
          type="button"
          :aria-label="
            $t(
              variant === 'comparison'
                ? 'stats.networkRemoveComparison'
                : 'stats.networkRemoveCard',
              { name: title }
            )
          "
          @click="emit('remove')"
        >
          <TrashIcon class="remove-card-icon" />
        </button>
      </footer>
    </div>
  </article>
</template>

<style scoped>
.comparison-card {
  display: grid;
  grid-template-columns: 34px minmax(0, 1fr);
  min-width: 0;
  overflow: hidden;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  background: var(--color-surface-raised);
}
.comparison-card--comparison {
  border-color: color-mix(in srgb, #e5a93c 65%, var(--color-border));
  background: color-mix(in srgb, #e5a93c 7%, var(--color-surface-raised));
}
.card-drag-handle {
  grid-column: 1;
  grid-row: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 100%;
  border-right: 1px solid var(--color-border);
  color: var(--color-muted);
  cursor: grab;
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
}
.card-drag-handle:active {
  cursor: grabbing;
}
.card-content {
  grid-column: 2;
  min-width: 0;
}
.is-dragging,
.is-dragging * {
  user-select: none !important;
  -webkit-user-select: none !important;
}
.card-header {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  min-width: 0;
  padding: 14px;
  cursor: pointer;
}
.card-header:hover {
  background: var(--navbar-tab-background-color-hover);
}
.organization-logo-source {
  flex: 0 0 60px;
  margin: 0 !important;
}
.card-title-toggle {
  display: flex;
  align-items: center;
  flex: 1;
  min-width: 0;
  padding: 0;
  border: 0;
  border-radius: 0;
  color: inherit;
  background: transparent;
  text-align: left;
  cursor: pointer;
}
.title-block {
  display: grid;
  flex: 1;
  min-width: 0;
  gap: 4px;
}
.card-title {
  color: var(--color-heading);
  font-size: 14px;
  font-weight: 700;
  overflow-wrap: anywhere;
}
.card-subtitle {
  color: var(--color-muted);
  font-size: 12px;
}
.disclosure-indicator {
  flex: 0 0 auto;
  margin-left: 4px;
  color: var(--color-accent);
  font-weight: 700;
}
.member-grid {
  display: grid;
  grid-template-columns: repeat(4, 60px);
  justify-content: space-between;
  align-items: start;
  gap: 12px 10px;
  padding: 14px;
  border-top: 1px solid var(--color-border);
}
.member-grid > :deep(.source-container) {
  margin: 0;
}
.empty-members {
  margin: 0;
  padding: 12px 14px;
  border-top: 1px solid var(--color-border);
  color: var(--color-muted);
  font-size: 12px;
}
.card-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  padding: 9px 12px;
  border-top: 1px solid var(--color-border);
}
.card-action-button,
.remove-card-button {
  min-height: 32px;
  padding: 6px 10px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  color: var(--color-link);
  background: var(--color-surface);
  font: inherit;
  font-size: 12px;
  cursor: pointer;
}
.card-action-button--icon {
  display: grid;
  width: 34px;
  min-width: 34px;
  padding: 6px;
  place-items: center;
}
.card-action-icon {
  display: block;
  width: 17px;
  height: 17px;
}
.card-action-button:hover:not(:disabled),
.remove-card-button:hover {
  transform: translateY(-1px);
  border-color: var(--color-accent);
  background: var(--navbar-tab-background-color-hover);
  box-shadow: var(--shadow-soft);
}
.card-action-button:disabled {
  cursor: default;
  opacity: 0.65;
}
.remove-card-button {
  display: grid;
  width: 34px;
  min-width: 34px;
  padding: 6px;
  place-items: center;
  color: var(--color-muted);
}
.remove-card-icon {
  display: block;
  width: 16px;
  height: 16px;
}
</style>
