import type { Schedule } from './odds'
import { count, logMissForRuns } from './odds'
import type { LoadedPlan } from './plans'

const means = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 })
const percentages = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 })

// KEEP: sum the chance of reaching each attempt in one saved rotation, then
// repeat after a miss. Swapping the same two rates changes the mean. The
// order and repeat-count tests in luck.test.ts guard this calculation.
export function expectedAttempts(schedule: Schedule) {
  if ('rate' in schedule) return schedule.rate === 0 ? Infinity : 100 / schedule.rate

  let logMiss = 0
  let reached = 0
  for (const { rate, runs } of schedule.kills) {
    // Geometric sum for a whole block of identical rolls, including 0% runs.
    const block = logMissForRuns(rate, runs)
    const length = rate === 0 ? runs : -Math.expm1(block) / (rate / 100)
    reached += Math.exp(logMiss) * length
    logMiss += block
    if (rate === 100) break
  }
  return logMiss === 0 ? Infinity : reached / -Math.expm1(logMiss)
}

export type Luck = {
  actual: number
  mean: number
  tone: 'lucky' | 'unlucky' | 'even' | 'invalid'
  warning?: string
}

export function measureLuck({ saved, schedule }: LoadedPlan): Luck | null {
  const drop = saved.obtained
  if (!drop) return null
  const actual = drop.attempts
  const mean = expectedAttempts(schedule)
  const check = (warning: string): Luck => ({ actual, mean, tone: 'invalid', warning })

  if (!Number.isFinite(mean)) return check('All saved rates are 0%.')
  if ('kills' in schedule && schedule.kills.some(row => row.key === drop.key && row.rate === 0)) {
    return check('The winning boss has a 0% rate.')
  }
  const sources = 'kills' in schedule ? schedule.kills : [schedule]
  let first = 1
  for (const row of sources) {
    if (row.rate === 100) {
      if (actual > first) return check('The plan guarantees a drop by attempt ' + count(first) + '.')
      break
    }
    first += row.runs
  }

  const even = Math.abs(actual - mean) < 0.01 && count(actual) === means.format(mean)
  return { actual, mean, tone: even ? 'even' : actual < mean ? 'lucky' : 'unlucky' }
}

export function describeLuck({ actual, mean, tone, warning }: Luck) {
  const expected = Number.isFinite(mean) ? means.format(mean) : '—'
  const result = { actual: count(actual), expected, tone }
  if (tone === 'invalid') return { ...result, label: 'Check rates', difference: warning }
  if (tone === 'even') return { ...result, label: 'As expected', difference: '' }
  const lucky = tone === 'lucky'
  const difference = Math.abs(actual - mean) / mean * 100
  const percent = difference < 0.1 ? '<0.1' : lucky && difference > 99.9 ? '>99.9' : percentages.format(difference)
  return {
    ...result,
    label: lucky ? 'Lucky' : 'Unlucky',
    difference: percent + (lucky ? '% fewer attempts' : '% more attempts'),
  }
}

export function compareLuck(plan: LoadedPlan) {
  const luck = measureLuck(plan)
  return luck && describeLuck(luck)
}
