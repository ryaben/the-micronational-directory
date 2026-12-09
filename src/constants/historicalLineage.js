export const HISTORICAL_LINEAGE_RELATIONS = [
  {
    type: 'continuity',
    icon: '↪',
    color: '#94a3b8',
    strokeWidth: 3,
    dashArray: '',
    translationKey: 'entryForm.periods.relation.continuity'
  },
  {
    type: 'refoundation',
    icon: '✳',
    color: '#dab653',
    strokeWidth: 3,
    dashArray: '10 5',
    translationKey: 'entryForm.periods.relation.refoundation'
  },
  {
    type: 'fusion',
    icon: '⇉',
    color: '#bf8cdd',
    strokeWidth: 3.5,
    dashArray: '',
    translationKey: 'entryForm.periods.relation.fusion'
  },
  {
    type: 'split',
    icon: '⑂',
    color: '#64b5a5',
    strokeWidth: 3.5,
    dashArray: '7 4',
    translationKey: 'entryForm.periods.relation.split'
  },
  {
    type: 'annexation',
    icon: '↳',
    color: '#db9b70',
    strokeWidth: 3,
    dashArray: '3 3',
    translationKey: 'entryForm.periods.relation.annexation'
  },
  {
    type: 'independence',
    icon: '↗',
    color: '#62b586',
    strokeWidth: 3,
    dashArray: '6 4',
    translationKey: 'entryForm.periods.relation.independence'
  }
]

export const HISTORICAL_LINEAGE_RELATIONS_BY_TYPE = Object.fromEntries(
  HISTORICAL_LINEAGE_RELATIONS.map((relation) => [relation.type, relation])
)

export const DEFAULT_HISTORICAL_LINEAGE_RELATION = HISTORICAL_LINEAGE_RELATIONS_BY_TYPE.continuity

export const HISTORICAL_PARENT_CONTAINER_COLORS = [
  '#ef4444',
  '#3b82f6',
  '#eab308',
  '#22c55e',
  '#f97316',
  '#8b5cf6',
  '#14b8a6',
  '#ec4899',
  '#06b6d4',
  '#f43f5e'
]

export const HISTORICAL_LINEAGE_LAYOUT = {
  stageCardContentWidth: 340,
  miniStageMinWidth: 12,
  laneSuccessionToleranceSeconds: 24 * 60 * 60,
  secondsPerDay: 24 * 60 * 60,
  rowGap: 230,
  containerRowGap: 164,
  containerMemberGap: 40,
  panMargin: 60,
  miniTooltipGap: 22
}

export const HISTORICAL_LINEAGE_EVENT_GUIDE_RELATIONS = new Set([
  'split',
  'fusion'
])

export const HISTORICAL_LINEAGE_INNER_LINK_RELATIONS = new Set([
  'continuity',
  'refoundation',
  'annexation',
  'independence'
])
