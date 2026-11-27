import { WIKI_SOURCE_IDS } from '../constants/wikiSources.js'

export async function loadWikiSource(sourceId) {
  if (sourceId === WIKI_SOURCE_IDS.MICRAS) {
    const { micrasWikiMicronations } = await import('../assets/sources/micrasWikiSources.js')
    return micrasWikiMicronations
  }
  if (sourceId === WIKI_SOURCE_IDS.MICRO_WIKI) {
    const { microWikiMicronations } = await import('../assets/sources/microWikiSources.js')
    return microWikiMicronations
  }
  throw new Error(`Unknown wiki source: ${sourceId}`)
}
