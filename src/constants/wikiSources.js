export const WIKI_SOURCE_IDS = Object.freeze({
  MICRAS: 'micras',
  MICRO_WIKI: 'microwiki'
})

export const WIKI_SOURCE_CONFIG = Object.freeze({
  [WIKI_SOURCE_IDS.MICRAS]: Object.freeze({
    arrayKey: 'micrasArray',
    tabTranslationKey: 'sectionTabs.micras',
    defaultMemberships: ['Micronational Cartography Society'],
    fictionalType: true
  }),
  [WIKI_SOURCE_IDS.MICRO_WIKI]: Object.freeze({
    arrayKey: 'microWikiArray',
    tabTranslationKey: 'sectionTabs.microWiki',
    defaultMemberships: [],
    fictionalType: false
  })
})
