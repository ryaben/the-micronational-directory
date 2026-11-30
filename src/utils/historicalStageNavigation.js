import { findPeriodById } from './historicalPeriods.js'

/** Keep profile routes aligned with the entry that owns the selected stage. */
export function navigateToHistoricalStage({
  router,
  route,
  entry,
  resolvedEntry,
  stageId,
  stageIndex,
  isCurrent = false,
  directories,
  routeName,
  routeParam,
  preview = false
}) {
  if (preview || !router || !route || !routeName || !routeParam) return false

  const stageOwner = !isCurrent && stageId
    ? findPeriodById(stageId, entry, directories)?.owner
    : null
  const destination = isCurrent ? resolvedEntry || entry : stageOwner || resolvedEntry || entry
  if (!destination) return false

  const stage = isCurrent
    ? undefined
    : stageId
      ? `id:${stageId}`
      : stageIndex != null
        ? `index:${stageIndex}`
        : undefined
  const currentId = entry?.id
  const destinationId = destination?.id
  const sameEntry = currentId != null && destinationId != null
    ? String(currentId) === String(destinationId)
    : destination?.name?.main === entry?.name?.main

  if (sameEntry) {
    router.replace({ query: { ...route.query, stage } })
    return false
  }

  const destinationName = destination?.name?.main || destinationId
  if (!destinationName) return false
  router.replace({
    name: routeName,
    params: { ...route.params, [routeParam]: destinationName },
    query: { ...route.query, stage },
    hash: route.hash
  })
  return true
}
