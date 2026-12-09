import { findPeriodById, resolveCurrentStageId } from './historicalPeriods.js'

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

  // A stage that is current in the destination entry needs no ?stage param:
  // emitting one anyway makes the destination canonicalize the URL with a
  // second navigation (the double load users see when jumping between
  // connected entries).
  const stageIsCurrent =
    isCurrent ||
    (stageId != null && String(stageId) === resolveCurrentStageId(destination))
  const stage = stageIsCurrent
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
    const currentStage = route.query.stage
    const currentStageValue = Array.isArray(currentStage) ? currentStage[0] : currentStage
    const nextStageValue = stage == null ? undefined : String(stage)
    const currentStageText = currentStageValue == null ? undefined : String(currentStageValue)
    if (nextStageValue === currentStageText) return false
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
