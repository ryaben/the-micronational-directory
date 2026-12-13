// Picks which card of a parallel rank group belongs to a given directory
// entry. Merged lineages (e.g. the Nemkhavia and Pristinia sides of a
// federation) place both branches' stages in the same group; showing
// cards[0] arbitrarily favors whichever branch was authored first. The
// entry's own side is identified by its current-stage name.

const STOPWORDS = new Set([
  'republic', 'republics', 'federal', 'federation', 'federated', 'confederation',
  'socialist', 'empire', 'imperial', 'kingdom', 'royal', 'duchy', 'grand',
  'principality', 'union', 'state', 'autonomous', 'free', 'freedom', 'commonwealth',
  'territory', 'overseas', 'protectorate', 'constitutional', 'democratic',
  'soviet', 'people', "people's", 'of', 'the', 'and', 'de', 'la', 'el', 'los',
  'las', 'del', 'von', 'van', 'der', 'den', 'het', 'en', 'y', 'e', 'di', 'des',
  'du', 'das', 'dem', 'ten', 'ter', 'op', 'av', 'och', 'ja', 'nei'
])

function pushName(names, value) {
  if (!value) return
  if (typeof value === 'string') {
    names.push(value)
    return
  }
  names.push(value.main, value.title)
  for (const alt of value.alt || []) pushName(names, alt)
}

function nameTokens(names) {
  const tokens = new Set()
  for (const name of names) {
    for (const word of String(name || '').toLowerCase().match(/[a-zà-ÿ']+/g) || []) {
      if (word.length >= 5 && !STOPWORDS.has(word)) tokens.add(word)
    }
  }
  return [...tokens]
}

export function entryIdentityNameTokens(entry) {
  const names = []
  pushName(names, entry?.name)
  const lineage = entry?.historicalLineage
  const currentId = String(lineage?.currentId || '')
  for (const stage of lineage?.stages || []) {
    const occurrence = (stage?.occurrences || []).find(
      (item) => String(item?.id) === currentId
    )
    if (String(stage?.id) === currentId || occurrence) {
      pushName(names, occurrence?.name || stage?.period?.name)
    }
  }
  return nameTokens(names)
}

export function stageCardNameWords(card) {
  const parts = [
    card?.name,
    card?.ownerName,
    card?.resolved?.name?.main,
    card?.resolved?.name?.title,
    card?.period?.name?.main,
    card?.period?.name?.title,
    ...(card?.period?.name?.alt || []).map((alt) => alt?.main || alt)
  ]
  const words = new Set()
  for (const part of parts) {
    for (const word of String(part || '').toLowerCase().match(/[a-zà-ÿ']+/g) || []) {
      if (word.length >= 4) words.add(word)
    }
  }
  return [...words]
}

// Returns the card of `cards` that best matches the entry's identity, or
// cards[0] when there is no discriminating name (single card, generic
// names, or no token overlap).
export function pickStageCardForEntry(cards, entry) {
  if (!Array.isArray(cards) || cards.length < 2) return cards?.[0] || null
  const tokens = entryIdentityNameTokens(entry)
  if (!tokens.length) return cards[0]
  let best = null
  let bestScore = 0
  for (const card of cards) {
    const words = stageCardNameWords(card)
    const score = tokens.filter((token) =>
      words.some((word) => word.includes(token) || token.includes(word))
    ).length
    if (score > bestScore) {
      best = card
      bestScore = score
    }
  }
  return best || cards[0]
}
