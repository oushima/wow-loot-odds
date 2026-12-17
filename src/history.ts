import type { LoadedPlan } from './plans'
import { logMissForRuns, weeklyPercent } from './odds'
import { sourceLabel } from './sources'
import { canLink, copyProfile, matchesProfile, normalizeName, type Profile } from './roster'
import { isRegion, weeklyRows, weekStart, type Region, type Weekly, type WeeklyEdit } from './weekly'

export type Entry = {
  slot: number
  key: string
  character: string
  profile?: Profile
  boss: string
  detail: string
  count: number
  rate: number
}
export type KillWeek = { region: Region, week: number, entries: Entry[] }
type Totals = { attempts: number, logMiss: number }
export type ArchivedWeek = KillWeek & { through: Totals }
export type KillLog = { id: string, archived: number, before: Totals, latest?: KillWeek }

const zero: Totals = { attempts: 0, logMiss: 0 }

export function totals(week?: KillWeek, previous = zero): Totals {
  let { attempts, logMiss } = previous
  for (const entry of week?.entries ?? []) {
    attempts += entry.count
    logMiss += logMissForRuns(entry.rate, entry.count)
  }
  return { attempts, logMiss }
}

export function cumulative(log?: KillLog) {
  const { attempts, logMiss } = totals(log?.latest, log?.before)
  return { attempts, chance: weeklyPercent(logMiss, 1) }
}

export function newLog(): KillLog {
  // getRandomValues is available over plain LAN HTTP as well as HTTPS.
  return { id: crypto.getRandomValues(new Uint32Array(4)).join('-'), archived: 0, before: zero }
}

export function archive(log: KillLog): ArchivedWeek {
  const last = log.latest!
  log.before = totals(last, log.before)
  log.archived++
  delete log.latest
  return { ...last, through: log.before }
}

function entry(plan: LoadedPlan, progress: Weekly, slot: number, key: string, count: number): Entry {
  const { source, rate } = weeklyRows(plan).find(row => row.key === key)!
  return {
    slot, key, character: progress.names[slot] || 'Character ' + slot,
    profile: progress.profiles?.[slot],
    boss: source?.boss ?? 'Custom run', detail: source ? sourceLabel(source) : plan.saved.item.name,
    rate, count,
  }
}

// Old plans have just one stored checklist. Read it before normalizing the
// week, even when the visible checklist has already reset.
export function legacyWeek(plan: LoadedPlan): KillWeek | undefined {
  const progress = plan.saved.weekly
  if (!progress?.region) return
  const entries = Object.entries(progress.counts).map(([cell, count]) => {
    const [slot, key] = cell.split(':')
    return entry(plan, progress, Number(slot), key, count)
  })
  if (entries.length) return { region: progress.region, week: progress.week, entries }
}

export function seedHistory(plan: LoadedPlan) {
  if (plan.saved.log) return
  const latest = legacyWeek(plan)
  if (latest) plan.saved.log = { ...newLog(), latest }
}

function record(entries: Entry[], attempt: Entry) {
  let delta = attempt.count
  for (let i = entries.length - 1; i >= 0; i--) {
    const row = entries[i]
    // KEEP: a roster slot can change owners. See the same-boss swap and
    // undo test in roster.test.ts. Never transfer kills between realms.
    if (row.slot !== attempt.slot || row.key !== attempt.key || normalizeName(row.character) !== normalizeName(attempt.character)) continue
    if (delta > 0) {
      if (row.rate !== attempt.rate) break
      row.count += delta
      // KEEP: A, B, A must suggest A for the drop even though repeated
      // kills share a row. See the latest-kill test in obtained.test.ts.
      if (i !== entries.length - 1) entries.push(...entries.splice(i, 1))
      return
    }
    const removed = Math.min(row.count, -delta)
    row.count -= removed
    delta += removed
    if (!row.count) entries.splice(i, 1)
    if (!delta) return
  }
  if (delta > 0) entries.push(attempt)
}

// KEEP: record only the committed count change before replacing the checklist.
// Fast steps at the cap and a reset must not add phantom kills. See history.test.ts.
export function logEdit(plan: LoadedPlan, next: Weekly, edit: WeeklyEdit, now: number): ArchivedWeek | undefined {
  if (!next.region) return
  seedHistory(plan)
  const previous = plan.saved.weekly
  const latest = plan.saved.log?.latest
  if (edit.kind === 'region' || edit.kind === 'name' || edit.kind === 'assign') {
    if (latest && previous?.region && latest.week === previous.week && latest.region === previous.region
      && previous.week === weekStart(previous.region, now)) {
      if (edit.kind === 'region') {
        latest.region = next.region
        latest.week = next.week
      } else if (edit.kind === 'name' || (edit.profile && canLink(previous.names[edit.slot], edit.profile))) {
        for (const row of latest.entries) {
          if (row.slot !== edit.slot || row.character !== (previous.names[edit.slot] || 'Character ' + edit.slot)) continue
          row.character = next.names[edit.slot] || 'Character ' + edit.slot
          row.profile = next.profiles?.[edit.slot]
        }
      }
    }
    return
  }
  const cell = edit.slot + ':' + edit.key
  const prior = previous?.week === next.week ? previous.counts[cell] ?? 0 : 0
  const delta = (next.counts[cell] ?? 0) - prior
  if (!delta) return
  const log = plan.saved.log ??= newLog()
  let closed: ArchivedWeek | undefined
  if (latest && (latest.week !== next.week || latest.region !== next.region)) closed = archive(log)
  const week = log.latest ??= { region: next.region, week: next.week, entries: [] }
  record(week.entries, entry(plan, next, edit.slot, edit.key, delta))
  if (!week.entries.length) delete log.latest
  if (!log.latest && !log.archived) delete plan.saved.log
  return closed
}

export function historyWeek(value: KillWeek): KillWeek | null {
  if (!value || !isRegion(value.region) || !Number.isSafeInteger(value.week)
    || !Number.isFinite(new Date(value.week).getTime()) || weekStart(value.region, value.week) !== value.week
    || !Array.isArray(value.entries) || !value.entries.length) return null
  const entries: Entry[] = []
  for (const row of value.entries) {
    if (!row || !Number.isSafeInteger(row.count) || row.count < 1 || !Number.isSafeInteger(row.slot) || row.slot < 1
      || !Number.isFinite(row.rate) || row.rate < 0 || row.rate > 100
      || ![row.character, row.boss, row.detail, row.key].every(text => typeof text === 'string' && text.trim())
      || !/^[\w.-]+$/.test(row.key)) return null
    const { slot, key, character, boss, detail, count, rate } = row
    if (row.profile !== undefined && !matchesProfile(row.profile, character)) return null
    entries.push({ slot, key, character, boss, detail, count, rate, profile: row.profile && copyProfile(row.profile) })
  }
  return { region: value.region, week: value.week, entries }
}
