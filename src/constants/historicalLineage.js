export const HISTORICAL_LINEAGE_RELATIONS = [
  {
    type: 'continuity',
    icon: '↪',
    color: '#94a3b8',
    strokeWidth: 2.5,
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
    strokeWidth: 3,
    dashArray: '',
    translationKey: 'entryForm.periods.relation.fusion'
  },
  {
    type: 'split',
    icon: '⑂',
    color: '#64b5a5',
    strokeWidth: 3,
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
  }
]

export const HISTORICAL_LINEAGE_RELATIONS_BY_TYPE = Object.fromEntries(
  HISTORICAL_LINEAGE_RELATIONS.map((relation) => [relation.type, relation])
)

export const DEFAULT_HISTORICAL_LINEAGE_RELATION = HISTORICAL_LINEAGE_RELATIONS_BY_TYPE.continuity
