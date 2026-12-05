/**
 * Shared time-axis helpers for timeline-style views (stats timeline and the
 * historical lineage map). Works in unix seconds unless noted otherwise.
 */

export const SECONDS_PER_YEAR = 365.25 * 24 * 60 * 60

/**
 * Year tick density by visible span in years, ordered densest-first matching
 * the Stats timeline behaviour.
 */
export const TIMELINE_YEAR_TICK_INTERVALS = [
  { maximumSpan: 6, step: 1 },
  { maximumSpan: 12, step: 2 },
  { maximumSpan: 25, step: 5 },
  { maximumSpan: 60, step: 10 },
  { maximumSpan: 120, step: 20 },
  { maximumSpan: 300, step: 50 },
  { maximumSpan: Infinity, step: 100 }
]

/** Year label step for a span measured in years. */
export function pickYearTickStep(spanYears) {
  return (
    TIMELINE_YEAR_TICK_INTERVALS.find((interval) => spanYears <= interval.maximumSpan)?.step || 1
  )
}

/**
 * Year ticks covering [minSeconds, maxSeconds]. Each tick exposes the unix
 * second of Jan 1st so callers can map it to any position function.
 */
export function yearTickSeconds(minSeconds, maxSeconds, { step: requestedStep } = {}) {
  const startYear = new Date(minSeconds * 1000).getUTCFullYear()
  const endYear = new Date(maxSeconds * 1000).getUTCFullYear()
  // Density follows the continuous visible span, not the integer year
  // difference: panning a fixed-size window across a year boundary must not
  // flip the step and regenerate every tick at once.
  const step = requestedStep || pickYearTickStep(
    Math.max((maxSeconds - minSeconds) / SECONDS_PER_YEAR, 1)
  )
  const firstYear = Math.ceil(startYear / step) * step
  const ticks = []
  for (let year = firstYear; year <= endYear; year += step) {
    ticks.push({
      key: `year-${year}`,
      seconds: Date.UTC(year, 0, 1) / 1000,
      label: String(year),
      kind: 'year'
    })
  }
  return ticks
}

/**
 * Month ticks covering [minSeconds, maxSeconds], capped at `maxTicks`.
 * Callers decide when months are resolvable enough to show (visible span or
 * pixels-per-month threshold); this only generates them.
 */
export function monthTickSeconds(
  minSeconds,
  maxSeconds,
  { maxTicks = 25, locale = 'en-US', stepMonths = 1 } = {}
) {
  const start = new Date(minSeconds * 1000)
  const end = new Date(maxSeconds * 1000)
  const date = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), 1))
  // With a step, ticks align to absolute month indexes (Jan 1970 = 0) so the
  // emitted subset is stable: panning slides the same ticks instead of
  // re-phasing them against whatever month happens to be at the window edge.
  if (stepMonths > 1) {
    const index = date.getUTCFullYear() * 12 + date.getUTCMonth()
    const aligned = Math.ceil(index / stepMonths) * stepMonths
    date.setUTCMonth(date.getUTCMonth() + (aligned - index))
  }
  const formatter = new Intl.DateTimeFormat(locale, { month: 'short', timeZone: 'UTC' })
  const ticks = []
  while (date <= end && ticks.length < maxTicks) {
    ticks.push({
      key: `month-${date.getUTCFullYear()}-${date.getUTCMonth()}`,
      seconds: date.getTime() / 1000,
      label: formatter.format(date),
      isYearStart: date.getUTCMonth() === 0,
      kind: 'month'
    })
    date.setUTCMonth(date.getUTCMonth() + stepMonths)
  }
  return ticks
}
