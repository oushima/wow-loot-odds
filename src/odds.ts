export type Plan = { item: string, rate: number, runs: number, weeks: number }
export type Draft = { [K in keyof Plan]: string }

export const mounts = [
  { id: '50818', name: 'Invincible’s Reins', key: 'j1636', instance: 'Icecrown Citadel', boss: 'The Lich King', modes: ['25-player Heroic'], rate: 0.77 },
  { id: '32458', name: 'Ashes of Al’ar', key: 'j1576', instance: 'Tempest Keep, The Eye', boss: 'Kael’thas Sunstrider', modes: ['25-player Normal'], rate: 1.7 },
  { id: '45693', name: 'Mimiron’s Head', key: 'j1649', instance: 'Ulduar', boss: 'Yogg-Saron', modes: ['Normal, no Keepers assisting'], rate: 0.98 },
  { id: '49636', name: 'Reins of the Onyxian Drake', key: 'j1651', instance: 'Onyxia’s Lair', boss: 'Onyxia', modes: ['10-player Normal', '25-player Normal'], rate: 1.45 },
  { id: '32768', name: 'Reins of the Raven Lord', key: 'j542', instance: 'Sethekk Halls', boss: 'Anzu', modes: ['Heroic'], rate: 1.61 },
]
export const defaultPlan: Plan = { item: mounts[0].id, rate: mounts[0].rate, runs: 5, weeks: 40 }
export const maxCount = 99999
export const targets = [50, 75, 90, 99]

export function asDraft(plan: Plan): Draft {
  return { item: plan.item, rate: String(plan.rate), runs: String(plan.runs), weeks: String(plan.weeks) }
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

export function parsePlan({ item, rate, runs, weeks }: Draft): Plan | null {
  const p = parseRate(rate)
  const r = parseCount(runs)
  const w = parseCount(weeks)
  if (p === null || !r || !w || !/^(?:custom|(?:(?:classic|tbc|mop|titan):)?[1-9]\d{0,7})$/.test(item)) return null
  return { item, rate: p, runs: r, weeks: w }
}

export function fromLink(query: string) {
  const params = new URLSearchParams(query)
  return parsePlan({
    item: params.get('item') ?? '', rate: params.get('rate') ?? '',
    runs: params.get('runs') ?? '', weeks: params.get('weeks') ?? '',
  })
}

// Rate is a percentage throughout the UI. Probabilities here are fractions.
export function chance(rate: number, runs: number) {
  if (runs === 0 || rate === 0) return 0
  return -Math.expm1(runs * Math.log1p(-rate / 100))
}

export function runsToReach(rate: number, target: number) {
  if (rate === 100) return 1
  if (rate === 0 || target === 100) return Infinity
  const n = Math.log1p(-target / 100) / Math.log1p(-rate / 100)
  // KEEP: an exact threshold can land just above an integer. See the 90% / 99% test.
  const nearest = Math.round(n)
  return Math.abs(n - nearest) <= Number.EPSILON * 4 * n ? nearest : Math.ceil(n)
}

const integer = new Intl.NumberFormat('en-US')
export const count = (n: number) => integer.format(n)
export const units = (n: number, word: string) => count(n) + ' ' + word + (n === 1 ? '' : 's')

// KEEP: rounding must never promise a drop. The old 224-week result is a regression test.
export function percent(rate: number, runs: number, miss = false) {
  if (rate === 0 || runs === 0) return miss ? '100%' : '0%'
  if (rate === 100) return miss ? '0%' : '100%'
  const scaled = chance(rate, runs) * 10000
  const hit = Math.round(scaled + Number.EPSILON * scaled)
  const points = miss ? 10000 - hit : hit
  if (points === 10000) return '>99.99%'
  if (points === 0) return '<0.01%'
  return (points / 100).toFixed(2) + '%'
}
