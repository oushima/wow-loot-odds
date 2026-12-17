import type { LoadedPlan } from './plans'
import { logMissForRuns, weeklyPercent } from './odds'

export const regions = {
  us: 'Americas & Oceania',
  eu: 'Europe',
  kr: 'Korea',
  tw: 'Taiwan',
  cn: 'China',
}
export type Region = keyof typeof regions
export const isRegion = (value: unknown): value is Region =>
  typeof value === 'string' && Object.hasOwn(regions, value)

const week = 7 * 86400000
// KEEP: use fixed UTC reset instants, then localize only for display. See
// reference/sources.md and the winter/summer boundary tests in weekly.test.ts.
const anchors = {
  us: Date.UTC(1970, 0, 6, 15),
  eu: Date.UTC(1970, 0, 7, 4),
  kr: Date.UTC(1970, 0, 7, 23),
  tw: Date.UTC(1970, 0, 7, 23),
  cn: Date.UTC(1970, 0, 7, 23),
}

export function weekStart(region: Region, now: number) {
  const anchor = anchors[region]
  return anchor + Math.floor((now - anchor) / week) * week
}
export const nextReset = (region: Region, now: number) => weekStart(region, now) + week

export type Weekly = {
  region: Region
  week: number
  names: Record<string, string>
  counts: Record<string, number>
}
export type WeeklyEdit =
  | { kind: 'region', region: Region }
  | { kind: 'name', slot: number, name: string }
  | { kind: 'count', slot: number, key: string, value: number, week: number }
  | { kind: 'step', slot: number, key: string, delta: 1 | -1, week: number }

function targets({ schedule, source }: LoadedPlan) {
  return 'kills' in schedule ? schedule.kills
    : [{ key: source?.key ?? 'manual', runs: schedule.runs, rate: schedule.rate }]
}

export function weeklyRows(plan: LoadedPlan) {
  return targets(plan).map(row => ({ ...row, source: plan.saved.choices.find(source => source.key === row.key) }))
}

export function currentWeekly(progress: Weekly, now: number): Weekly {
  const start = weekStart(progress.region, now)
  return start === progress.week ? progress : { ...progress, week: start, counts: {} }
}

export function remainingOdds(rows: { rate: number, runs: number, completed: number }[]) {
  let total = 0
  let done = 0
  let logMiss = 0
  for (const { rate, runs, completed } of rows) {
    total += runs
    done += completed
    logMiss += logMissForRuns(rate, runs - completed)
  }
  return { done, total, chance: weeklyPercent(logMiss, 1) }
}

export function weeklyTotal(plan: LoadedPlan, now: number) {
  // Count every checked slot, including characters on other pages. The plan
  // supplies the rate, which may be a personal override of the source estimate.
  const completed = new Map<string, number>()
  const progress = plan.saved.weekly
  if (progress && progress.week === weekStart(progress.region, now)) {
    for (const cell in progress.counts) {
      const key = cell.slice(cell.indexOf(':') + 1)
      completed.set(key, (completed.get(key) ?? 0) + progress.counts[cell])
    }
  }
  return remainingOdds(targets(plan).map(({ key, runs, rate }) => ({
    runs: runs * plan.schedule.characters, rate, completed: completed.get(key) ?? 0,
  })))
}

function validSlot(slot: string, characters: number) {
  return /^[1-9]\d*$/.test(slot) && Number(slot) <= characters
}

export function validWeekly(progress: Weekly, plan: LoadedPlan) {
  if (!progress || !isRegion(progress.region) || !Number.isSafeInteger(progress.week)
    || weekStart(progress.region, progress.week) !== progress.week) return false
  const { names, counts } = progress
  if (!names || !counts || typeof names !== 'object' || typeof counts !== 'object'
    || Array.isArray(names) || Array.isArray(counts)) return false
  const { characters } = plan.schedule
  if (!Object.entries(names).every(([slot, name]) =>
    validSlot(slot, characters) && typeof name === 'string' && name.trim())) return false
  const limits = new Map(targets(plan).map(row => [row.key, row.runs]))
  return Object.entries(counts).every(([cell, value]) => {
    const [slot, key, extra] = cell.split(':')
    return extra === undefined && validSlot(slot, characters) && Number.isInteger(value)
      && value > 0 && value <= (limits.get(key) ?? 0)
  })
}

// Preserve matching slots and source keys across edits. A different difficulty
// has its own key, even when both difficulties have the same boss and rate.
export function reconcileWeekly(previous: Weekly, plan: LoadedPlan, now: number): Weekly {
  const { region, week, names, counts } = currentWeekly(previous, now)
  const limits = new Map(targets(plan).map(row => [row.key, row.runs]))
  const result: Weekly = { region, week, names: {}, counts: {} }
  for (const [slot, name] of Object.entries(names)) {
    if (validSlot(slot, plan.schedule.characters)) result.names[slot] = name
  }
  for (const [cell, count] of Object.entries(counts)) {
    const [slot, key] = cell.split(':')
    const limit = limits.get(key)
    if (limit && validSlot(slot, plan.schedule.characters)) result.counts[cell] = Math.min(count, limit)
  }
  return result
}

export function applyWeekly(plan: LoadedPlan, region: Region, edit: WeeklyEdit, now: number): Weekly | null {
  const existing = plan.saved.weekly
  if (existing && existing.region !== region) return null
  const progress: Weekly = existing ? currentWeekly(existing, now)
    : { region, week: weekStart(region, now), names: {}, counts: {} }
  if (edit.kind === 'region') return { ...progress, region: edit.region, week: weekStart(edit.region, now) }
  if (!validSlot(String(edit.slot), plan.schedule.characters)) return null
  if (edit.kind === 'name') {
    const names = { ...progress.names }
    const name = edit.name.trim()
    if (name) names[edit.slot] = name
    else delete names[edit.slot]
    return { ...progress, names }
  }
  const row = targets(plan).find(row => row.key === edit.key)
  if (progress.week !== edit.week || !row) return null
  const counts = { ...progress.counts }
  const cell = edit.slot + ':' + edit.key
  // KEEP: three rapid plus clicks wrote the same count three times. Apply the
  // step to the latest stored value. See verifyWeekly in tests/weekly.mjs.
  const value = edit.kind === 'step'
    ? Math.max(0, Math.min(row.runs, (counts[cell] ?? 0) + edit.delta))
    : edit.value
  if (!Number.isInteger(value) || value < 0 || value > row.runs) return null
  if (value) counts[cell] = value
  else delete counts[cell]
  return { ...progress, counts }
}
