<script setup>
import { computed } from 'vue'
import { buildStages } from '../../utils/historicalPeriods.js'
import { formatDate, translate } from '../../i18n.js'

const props = defineProps({
  entry: { type: Object, required: true },
  entryType: { type: String, default: 'micronation' },
  selectedKey: { type: String, default: '' }
})
const emit = defineEmits(['select'])

const stages = computed(() => buildStages(props.entry))

function rangeLabel(card) {
  const from = card.from != null ? formatDate({ _seconds: card.from }) : '…'
  const to = card.to != null ? formatDate({ _seconds: card.to }) : translate('directory.present')
  return `${from} – ${to}`
}

function selectCard(card, stage) {
  emit('select', {
    resolved: card.resolved,
    name: card.name,
    key: card.key,
    stageIndex: stage.stageIndex,
    stageId: card.period?.id || card.period?.ref || null,
    isCurrent: stage.isCurrent
  })
}
</script>

<template>
  <div class="historical-timeline" role="list" :aria-label="$t('directory.lineage')">
    <template v-for="(stage, stageIndex) in stages" :key="stage.key || stageIndex">
      <span v-if="stageIndex > 0" class="lineage-arrow" aria-hidden="true">→</span>
      <div
        class="lineage-stage"
        :class="{ 'lineage-stage--parallel': stage.parallel }"
        role="listitem"
      >
        <button
          v-for="card in stage.cards"
          :key="card.key"
          type="button"
          class="lineage-card"
          :class="{ 'lineage-card--selected': card.key === selectedKey }"
          @click="selectCard(card, stage)"
        >
          <img
            v-if="card.image"
            :src="card.image"
            class="lineage-card-flag"
            alt=""
            loading="lazy"
          />
          <span v-else class="lineage-card-flag lineage-card-flag--empty" aria-hidden="true"></span>
          <span class="lineage-card-text">
            <span class="lineage-card-name">{{ card.name }}</span>
            <span class="lineage-card-dates">{{ rangeLabel(card) }}</span>
            <span v-if="card.ownerName" class="lineage-card-owner">{{ card.ownerName }}</span>
          </span>
        </button>
      </div>
    </template>
  </div>
</template>

<style scoped>
.historical-timeline {
  display: flex;
  align-items: center;
  gap: 10px;
  overflow-x: auto;
  padding: 4px 2px 8px;
}

.lineage-stage {
  display: flex;
  flex: 0 0 auto;
  flex-direction: column;
  gap: 8px;
}

.lineage-arrow {
  flex: 0 0 auto;
  color: var(--color-muted);
  font-size: 18px;
  font-weight: 700;
}

.lineage-card {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 210px;
  padding: 8px 12px 8px 8px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-surface-raised);
  color: var(--color-text);
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition:
    border-color var(--transition-base) ease,
    box-shadow var(--transition-base) ease,
    transform var(--transition-base) ease;
}

.lineage-card:hover {
  border-color: var(--color-accent);
  transform: translateY(-1px);
}

.lineage-card--selected {
  border-color: var(--color-accent);
  box-shadow: 0 0 0 1px var(--color-accent);
}

.lineage-card-flag {
  flex: 0 0 auto;
  width: 44px;
  height: 33px;
  object-fit: cover;
  border-radius: 4px;
  border: 1px solid var(--color-border);
  background: var(--color-background-soft);
}

.lineage-card-flag--empty {
  display: inline-block;
}

.lineage-card-text {
  display: grid;
  min-width: 0;
  gap: 1px;
}

.lineage-card-name {
  overflow: hidden;
  color: var(--color-heading);
  font-size: 13px;
  font-weight: 650;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.lineage-card-dates {
  overflow: hidden;
  color: var(--color-muted);
  font-size: 11px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.lineage-card-owner {
  overflow: hidden;
  color: var(--color-muted);
  font-size: 10px;
  font-style: italic;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
