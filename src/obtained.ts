import type { LoadedPlan } from './plans'
import { legacyWeek, totals, type Entry } from './history'
import { logMissForRuns, weeklyPercent } from './odds'
import { weeklyRows } from './weekly'
import { matchesProfile, normalizeName, profileKey, type Profile } from './roster'

export type Obtained = {
  slot: number
  character: string
  profile?: Profile
  key: string
  boss: string
  detail: string
  attempts: number
  alreadyLogged: boolean
  at: number
}

export function validDrop(value: Obtained, plan: LoadedPlan) {
  if (value?.profile !== undefined && !matchesProfile(value.profile, value.character)) return false
  if (!value || !Number.isSafeInteger(value.slot) || value.slot < 1 || value.slot > plan.schedule.characters
    || !Number.isSafeInteger(value.attempts) || value.attempts < 1
    || !Number.isSafeInteger(value.at) || value.at <= 0 || !Number.isFinite(new Date(value.at).getTime())
    || typeof value.alreadyLogged !== 'boolean'
    || ![value.character, value.boss, value.detail].every(text => typeof text === 'string' && text.trim())) return false
  const row = weeklyRows(plan).find(source => source.key === value.key)
  return !!row && (!row.source || row.source.boss === 'Boss not listed' || row.source.boss === value.boss)
}

export function loggedAttempts(plan: LoadedPlan) {
  const log = plan.saved.log
  return log ? totals(log.latest, log.before).attempts : totals(legacyWeek(plan)).attempts
}

export function matchesRecipient(entry: Entry, slot: number | null, member?: Profile) {
  return member ? profileKey(member) === normalizeName(entry.character) : slot === entry.slot
}

export function defaults(plan: LoadedPlan) {
  const { saved, schedule } = plan
  const logged = loggedAttempts(plan)
  const rows = weeklyRows(plan)
  const latest = saved.log?.latest?.entries.at(-1)
  const memberSlot = latest?.profile && Object.entries(saved.weekly?.profiles ?? {})
    .find(([, profile]) => matchesRecipient(latest, null, profile))?.[0]
  const slot = saved.obtained?.slot ?? (memberSlot ? Number(memberSlot) : latest && latest.slot <= schedule.characters ? latest.slot : 1)
  const key = saved.obtained?.key ?? rows.find(row => row.key === latest?.key)?.key ?? rows[0].key
  return { slot, key, logged }
}

// A win recorded outside the checklist contributes one roll. A manually
// entered lifetime count cannot supply the rates of earlier, untracked runs.
export function outcomeStats(plan: LoadedPlan) {
  const { saved } = plan
  const { attempts, logMiss } = saved.log ? totals(saved.log.latest, saved.log.before) : totals(legacyWeek(plan))
  const win = saved.obtained
  if (!win || win.alreadyLogged) return { attempts, chance: weeklyPercent(logMiss, 1) }
  const row = weeklyRows(plan).find(source => source.key === win.key)!
  return { attempts: attempts + 1, chance: weeklyPercent(logMiss + logMissForRuns(row.rate, 1), 1) }
}

export function attemptInput(value: string) {
  const number = Number(value)
  return /^\d+$/.test(value.trim()) && Number.isSafeInteger(number) && number > 0 ? number : null
}

export const obtainedDate = (time: number) => new Date(time).toLocaleDateString('en-GB', {
  day: 'numeric', month: 'short', year: 'numeric',
})
