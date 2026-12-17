import type { Item } from './catalog'
import type { CharacterPage } from './characters'
import { describeLuck, measureLuck, type Luck } from './luck'
import { count } from './odds'
import { decodePlan, nameKey, type SavedPlan } from './plans'

export type Side = 'lucky' | 'unlucky'
type Drop = { name: string, item: Item, character: string, boss: string, luck: Luck }
type Ranking = { ratio: number, drops: Drop[] }

export function newStats() {
  const ranking = (): Ranking => ({ ratio: 0, drops: [] })
  return {
    items: 0, attempts: 0n, skipped: 0,
    counts: { lucky: 0, even: 0, unlucky: 0, invalid: 0 },
    lucky: ranking(), unlucky: ranking(),
  }
}
type Stats = ReturnType<typeof newStats>

export function addCompleted(stats: Stats, key: string, saved: SavedPlan) {
  const plan = decodePlan(saved)
  if (!plan || !saved.obtained || nameKey(saved.name) !== key) {
    stats.skipped++
    return
  }
  const luck = measureLuck(plan)!
  stats.items++
  stats.attempts += BigInt(luck.actual)
  stats.counts[luck.tone]++
  if (luck.tone === 'invalid' || luck.tone === 'even') return

  // KEEP: rank by the unrounded ratio. One common drop can take fewer kills
  // than a rarer, luckier one. See the ranking and close-score tests.
  const rank = stats[luck.tone]
  const ratio = luck.actual / luck.mean
  const difference = ratio - rank.ratio
  const tied = Math.abs(difference) <= Number.EPSILON * 4 * Math.max(ratio, rank.ratio)
  if (rank.drops.length && !tied && (luck.tone === 'lucky' ? difference > 0 : difference < 0)) return
  if (!tied) {
    rank.ratio = ratio
    rank.drops.length = 0
  }
  const { name, item, obtained } = saved
  const { id, edition, group, quality, icon } = item
  rank.drops.push({ name, item: { id, edition, name: item.name, group, quality, icon },
    character: obtained.character, boss: obtained.boss, luck })
}

function average(attempts: bigint, items: number) {
  if (!items) return '—'
  const n = BigInt(items)
  const hundredths = (attempts * 100n + n / 2n) / n
  const fraction = String(hundredths % 100n).padStart(2, '0').replace(/0+$/, '')
  return count(hundredths / 100n) + (fraction ? '.' + fraction : '')
}

function highlight({ drops }: Ranking, index: number) {
  if (!drops.length) return null
  const { name, item, character, boss, luck } = drops[index]
  return { name, item, character, boss, ...describeLuck(luck), index, tied: drops.length }
}

export function overview(stats: Stats, selected: Record<Side, number>) {
  return {
    items: stats.items, attempts: stats.attempts, average: average(stats.attempts, stats.items),
    counts: stats.counts, skipped: stats.skipped,
    lucky: highlight(stats.lucky, selected.lucky),
    unlucky: highlight(stats.unlucky, selected.unlucky),
  }
}

export type Overview = ReturnType<typeof overview>
export type StatsRequest = { side: Side, delta: 1 | -1 } | { page: number } | null
export type StatsResponse = Overview | CharacterPage | { error: true }
