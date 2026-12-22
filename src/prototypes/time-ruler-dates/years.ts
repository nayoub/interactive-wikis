import type { NavEvent } from '@/components/viz/navigate/events'
import { yearLabel } from '@/components/viz/navigate/time'

export interface Year {
  label: string
  events: NavEvent[]
  gap: number
}

/** One position per starting year. Keep full precision in the expanded details.
 * Count from the latest end of any preceding span, including overlapping spans. */
export function groupYears(events: NavEvent[]): Year[] {
  const groups = new Map<number, Year>()
  let lastEnd: number | undefined
  const ordinal = (year: number) => (year < 0 ? year + 1 : year)
  for (const event of [...events].sort((a, b) => a.date.start.y - b.date.start.y)) {
    const year = event.date.start.y
    if (!groups.has(year)) {
      groups.set(year, {
        label: yearLabel(year),
        events: [],
        gap: lastEnd === undefined ? 0 : Math.max(0, ordinal(year) - ordinal(lastEnd)),
      })
    }
    groups.get(year)!.events.push(event)
    lastEnd = Math.max(lastEnd ?? year, event.date.end?.y ?? year)
  }
  return [...groups.values()]
}

export function gapThreshold(groups: Year[]) {
  const gaps = groups
    .map((g) => g.gap)
    .filter((n) => n > 0)
    .sort((a, b) => a - b)
  const mid = Math.floor(gaps.length / 2)
  if (!gaps.length) return Infinity
  const median = gaps.length % 2 ? gaps[mid] : (gaps[mid - 1] + gaps[mid]) / 2
  return Math.max(2, median * 2)
}
