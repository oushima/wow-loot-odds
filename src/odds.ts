type Farm = { item: string, characters: number, weeks: number }
export type Plan = Farm & { rate: number, runs: number }
export type Draft = { [K in keyof Plan]: string }
export type Kill = { key: string, rate: number, runs: number }
export type Combined = Farm & { kills: Kill[] }
export type Schedule = Plan | Combined

export const mounts = [
  { id: '50818', name: 'Invincible’s Reins', key: 'j1636', instance: 'Icecrown Citadel', boss: 'The Lich King', modes: ['25-player Heroic'], rate: 0.77 },
  { id: '32458', name: 'Ashes of Al’ar', key: 'j1576', instance: 'Tempest Keep, The Eye', boss: 'Kael’thas Sunstrider', modes: ['25-player Normal'], rate: 1.7 },
  { id: '45693', name: 'Mimiron’s Head', key: 'j1649', instance: 'Ulduar', boss: 'Yogg-Saron', modes: ['Normal, no Keepers assisting'], rate: 0.98 },
  { id: '49636', name: 'Reins of the Onyxian Drake', key: 'j1651', instance: 'Onyxia’s Lair', boss: 'Onyxia', modes: ['10-player Normal', '25-player Normal'], rate: 1.45 },
  { id: '32768', name: 'Reins of the Raven Lord', key: 'j542', instance: 'Sethekk Halls', boss: 'Anzu', modes: ['Heroic'], rate: 1.61 },
]
export const defaultPlan: Plan = { item: mounts[0].id, rate: mounts[0].rate, characters: 5, runs: 1, weeks: 40 }
export const maxCount = 99999
export const targets = [50, 75, 90, 99]

export function asDraft(plan: Plan): Draft {
  return { item: plan.item, rate: String(plan.rate), runs: String(plan.runs),
    characters: String(plan.characters), weeks: String(plan.weeks) }
}

export function parseRate(input: string) {
  const clean = input.trim().replace(',', '.')
  if (!/^(?:\d+(?:\.\d{0,6})?|\.\d{1,6})$/.test(clean)) return null
  const value = Number(clean)
  return value >= 0 && value <= 100 ? value : null
}

export function parseCount(input: string) {
  const value = Number(input)
  return /^\d+$/.test(input.trim()) && value >= 1 && value <= maxCount ? value : null
}

export function parsePlan({ item, rate, runs, weeks, characters }: Draft): Plan | null {
  const p = parseRate(rate)
  const r = parseCount(runs)
  const w = parseCount(weeks)
  const c = parseCount(characters)
  if (p === null || !r || !w || !c || !/^(?:custom|(?:(?:classic|tbc|mop|titan):)?[1-9]\d{0,7})$/.test(item)) return null
  return { item, rate: p, runs: r, weeks: w, characters: c }
}

export function fromLink(query: string) {
  const params = new URLSearchParams(query)
  return singleFromParams(params)
}

function singleFromParams(params: URLSearchParams) {
  return parsePlan({
    item: params.get('item') ?? '', rate: params.get('rate') ?? '',
    runs: params.get('runs') ?? '', weeks: params.get('weeks') ?? '',
    characters: params.get('characters') ?? '1',
  })
}

export function scheduleFromLink(query: string): Schedule | null {
  const params = new URLSearchParams(query)
  const rows = params.getAll('kill')
  if (!rows.length) return singleFromParams(params)
  const item = params.get('item') ?? ''
  const weeks = parseCount(params.get('weeks') ?? '')
  const characters = parseCount(params.get('characters') ?? '1')
  if (!characters || !weeks || rows.length < 2 || !/^(?:(?:classic|tbc|mop|titan):)?[1-9]\d{0,7}$/.test(item)) return null
  const seen = new Set<string>()
  const kills: Kill[] = []
  for (const row of rows) {
    const [key, p = '', n = '', extra] = row.split(':')
    const rate = parseRate(p)
    const runs = parseCount(n)
    if (!/^[\w.-]+$/.test(key) || extra !== undefined || seen.has(key) || rate === null || !runs) return null
    seen.add(key)
    kills.push({ key, rate, runs })
  }
  return { item, weeks, characters, kills }
}

export function scheduleParams(plan: Schedule, source?: string) {
  if ('kills' in plan) {
    const params = new URLSearchParams({ item: plan.item, weeks: String(plan.weeks), characters: String(plan.characters) })
    for (const row of plan.kills) params.append('kill', [row.key, row.rate, row.runs].join(':'))
    return params
  }
  const params = new URLSearchParams(asDraft(plan))
  if (source) params.set('source', source)
  return params
}

export function sameSchedule(a: Schedule, b: Schedule) {
  if (a.item !== b.item || a.weeks !== b.weeks || a.characters !== b.characters) return false
  if ('kills' in a && 'kills' in b) {
    if (a.kills === b.kills) return true
    if (a.kills.length !== b.kills.length) return false
    const saved = new Map(b.kills.map(row => [row.key, row]))
    return a.kills.every(row => {
      const last = saved.get(row.key)
      return last?.rate === row.rate && last.runs === row.runs
    })
  }
  return 'rate' in a && 'rate' in b && a.rate === b.rate && a.runs === b.runs
}

// KEEP: a completed guaranteed drop contributes zero remaining rolls.
// Multiplying log(0) by zero gives NaN. See the 100% checklist test.
export function logMissForRuns(rate: number, runs: number) {
  return runs === 0 ? 0 : runs * Math.log1p(-rate / 100)
}

// KEEP: sum the log of each miss probability once per plan. Rounding a combined
// percentage before exponentiation changes long plans. See the mixed-rate tests.
export function forecast(plan: Schedule) {
  const rows = 'kills' in plan ? plan.kills : [plan]
  let logMiss = 0
  let attempts = 0
  for (const row of rows) {
    logMiss += logMissForRuns(row.rate, row.runs)
    attempts += row.runs
  }
  // KEEP: source counts stay per character. Scale only the finished weekly totals
  // so edits and shared links never compound a previous multiplier. See combined.test.ts.
  return { weeks: plan.weeks, logMiss: logMiss * plan.characters,
    attempts: attempts * plan.characters, multiple: 'kills' in plan }
}
export type Forecast = ReturnType<typeof forecast>

export function totalAttempts(weekly: number, weeks: number) {
  const total = weekly * weeks
  return Number.isSafeInteger(total) ? total : BigInt(weekly) * BigInt(weeks)
}

export function weeklyChance(logMiss: number, weeks: number) {
  return weeks === 0 || logMiss === 0 ? 0 : -Math.expm1(logMiss * weeks)
}

// Rate is a percentage throughout the UI. Probabilities here are fractions.
export function chance(rate: number, runs: number) {
  return weeklyChance(Math.log1p(-rate / 100), runs)
}

export function runsToReach(rate: number, target: number) {
  return periodsToReach(Math.log1p(-rate / 100), target)
}

export function periodsToReach(logMiss: number, target: number) {
  if (logMiss === -Infinity) return 1
  if (logMiss === 0 || target === 100) return Infinity
  const n = Math.log1p(-target / 100) / logMiss
  // KEEP: an exact threshold can land just above an integer. See the 90% / 99% test.
  const nearest = Math.round(n)
  return Math.abs(n - nearest) <= Number.EPSILON * 4 * n ? nearest : Math.ceil(n)
}

const integer = new Intl.NumberFormat('en-US')
export const count = (n: number | bigint) => integer.format(n)
export const units = (n: number | bigint, word: string) => count(n) + ' ' + word + (n === 1 || n === 1n ? '' : 's')

export function percent(rate: number, runs: number, miss = false) {
  return weeklyPercent(Math.log1p(-rate / 100), runs, miss)
}

// KEEP: rounding must never promise a drop. The old 224-week result is a regression test.
export function weeklyPercent(logMiss: number, weeks: number, miss = false) {
  if (logMiss === 0 || weeks === 0) return miss ? '100%' : '0%'
  if (logMiss === -Infinity) return miss ? '0%' : '100%'
  const scaled = weeklyChance(logMiss, weeks) * 10000
  const hit = Math.round(scaled + Number.EPSILON * scaled)
  const points = miss ? 10000 - hit : hit
  if (points === 10000) return '>99.99%'
  if (points === 0) return '<0.01%'
  return (points / 100).toFixed(2) + '%'
}
