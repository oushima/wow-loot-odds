import { editions, groups, type Item } from './catalog'
import { scheduleParams } from './odds'
import { decodePlan, nameKey, PlanError, type SavedPlan } from './plans'
import type { Source } from './sources'
import { currentWeekly } from './weekly'
import { copyProfile, profileKey, validProfile, type Profile } from './roster'
import { archive, historyWeek, legacyWeek, newLog, totals, type ArchivedWeek, type KillWeek } from './history'

const format = 'wow-loot-odds'
const version = 1
type PortablePlan = Omit<SavedPlan, 'log'> & { history?: KillWeek[] }
export type Backup = { format: string, version: number, last: string | null, plans: PortablePlan[], roster?: Profile[] }
export type TransferResult =
  | { file: Blob, count: number, skipped: number, rosterCount: number }
  | { added: number, duplicates: number, renamed: number, resume?: string, onlyCompleted?: boolean, rosterAdded: number, rosterSkipped: number }
  | { error: string }

function validText(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0
}

function validItem(item: Item) {
  return item && typeof item.edition === 'string' && Object.hasOwn(editions, item.edition)
    && typeof item.id === 'string' && (/^[1-9]\d{0,7}$/.test(item.id) || (item.id === 'custom' && item.edition === 'retail'))
    && validText(item.name) && typeof item.icon === 'string' && /^[\w-]*$/.test(item.icon)
    && typeof item.group === 'string' && (item.group === '' || Object.hasOwn(groups, item.group))
    && Number.isInteger(item.quality) && item.quality >= 0 && item.quality <= 8
}

function validSource(row: Source) {
  if (!row || typeof row.key !== 'string' || !/^[\w.-]+$/.test(row.key)
    || !validText(row.boss) || !validText(row.instance)
    || !Array.isArray(row.modes) || !row.modes.length || !row.modes.every(validText)) return false
  const { rate, credit, pooled, sample } = row
  return (rate === undefined || (Number.isFinite(rate) && rate >= 0 && rate <= 100))
    && (credit === undefined || credit === 'Wowhead' || credit === 'AtlasLoot')
    && (pooled === undefined || typeof pooled === 'boolean')
    && (sample === undefined || (Array.isArray(sample) && sample.length === 2
      && sample.every(Number.isSafeInteger) && sample[0] >= 0 && sample[1] > 0 && sample[0] <= sample[1]))
}

// Project both local and imported snapshots onto the same portable fields.
// Only canonical share parameters can select a source or supply a personal rate.
function portable(value: unknown): SavedPlan | null {
  if (!value || typeof value !== 'object') return null
  const record = value as SavedPlan
  const { item, choices, name, query } = record
  if (!validText(name) || !validItem(item) || !Array.isArray(choices)
    || (item.id === 'custom' && choices.length) || !choices.every(validSource)
    || new Set(choices.map(row => row.key)).size !== choices.length) return null
  const plan = decodePlan(record)
  if (!plan || scheduleParams(plan.schedule, plan.source?.key).toString() !== query) return null
  const { id, edition, group, quality, icon } = item
  const progress = record.weekly && currentWeekly(record.weekly, Date.now())
  const drop = record.obtained
  // KEEP: old plans omit profile properties. Adding empty fields broke
  // the existing obtained and weekly backup round-trip tests.
  const profiles = progress?.profiles && Object.fromEntries(
    Object.entries(progress.profiles).map(([slot, member]) => [slot, copyProfile(member)]))
  return {
    name: name.trim(), query, item: { id, name: item.name, edition, group, quality, icon },
    obtained: drop && { slot: drop.slot, character: drop.character, ...(drop.profile && { profile: copyProfile(drop.profile) }),
      key: drop.key, boss: drop.boss,
      detail: drop.detail, attempts: drop.attempts, alreadyLogged: drop.alreadyLogged, at: drop.at },
    weekly: progress && { region: progress.region, week: progress.week, names: progress.names, counts: progress.counts,
      ...(profiles && { profiles }) },
    choices: choices.map(({ key, boss, instance, modes, rate, credit, pooled, sample }) =>
      ({ key, boss, instance, modes, rate, credit, pooled, sample })),
  }
}

export function makeBackup(records: Map<string, SavedPlan>, last?: string, past = new Map<string, KillWeek[]>(), roster: Profile[] = []): Backup {
  const plans: PortablePlan[] = []
  let resume = null
  for (const [key, record] of records) {
    const plan = portable(record)
    if (!plan || nameKey(plan.name) !== key) continue
    // KEEP: project archived rows here so backup callers cannot include cached
    // totals. The history round-trip test supplies raw IndexedDB records.
    const history = record.log ? (past.get(record.log.id) ?? []).map(({ region, week, entries }) =>
      ({ region, week, entries })) : []
    if (history.length !== (record.log?.archived ?? 0)) throw new PlanError('Could not read the full kill history.')
    const latest = record.log ? record.log.latest : legacyWeek(decodePlan(record)!)
    if (latest) history.push(latest)
    plans.push(history.length ? { ...plan, history } : plan)
    if (key === last && !plan.obtained) resume = plan.name
  }
  if (!plans.length && !roster.length) throw new PlanError('There are no readable plans or characters to export.')
  return { format, version, last: resume, plans, roster: roster.length ? roster : undefined }
}

export function parseBackup(text: string): Backup {
  let data: Backup
  try {
    data = JSON.parse(text)
  } catch {
    throw new PlanError('Could not read this file. Choose a JSON backup from WoW Loot Odds.')
  }
  if (data?.format !== format) throw new PlanError('Choose a backup exported from WoW Loot Odds.')
  if (data.version !== version) throw new PlanError('This backup version is not supported. No plans were imported.')
  if (data.roster !== undefined && (!Array.isArray(data.roster) || !data.roster.every(validProfile))) {
    throw new PlanError('Invalid character roster. No changes were made.')
  }
  const roster = data.roster?.map(copyProfile)
  if (roster && new Set(roster.map(profileKey)).size !== roster.length) throw new PlanError('Duplicate character in this backup.')
  if (!Array.isArray(data.plans) || (!data.plans.length && !roster?.length)) throw new PlanError('This backup contains no plans or characters.')
  const names = new Set<string>()
  const plans = data.plans.map((record, i) => {
    const plan = portable(record)
    if (!plan || names.has(nameKey(plan.name))) {
      throw new PlanError('Check plan ' + (i + 1) + ' in the backup. No plans were imported.')
    }
    names.add(nameKey(plan.name))
    // Older files only contain the last known checklist. Capture that week's
    // actual counts before the active checklist is reset on the destination.
    const rows = record.history
    if (rows === undefined) {
      const week = legacyWeek(decodePlan(record)!)
      if (!week && plan.obtained?.alreadyLogged) throw new PlanError('Missing winning kill in plan ' + (i + 1) + '.')
      return week ? { ...plan, history: [week] } : plan
    }
    const invalid = 'Invalid kill history in plan ' + (i + 1) + '. No plans were imported.'
    if (!Array.isArray(rows) || !rows.length) throw new PlanError(invalid)
    let attempts = 0
    const history = rows.map(row => {
      const week = historyWeek(row)
      if (!week) throw new PlanError(invalid)
      attempts += totals(week).attempts
      if (!Number.isSafeInteger(attempts)) throw new PlanError(invalid)
      return week
    })
    return { ...plan, history }
  })
  if (data.last !== null && (!validText(data.last) || !plans.some(plan => !plan.obtained && nameKey(plan.name) === nameKey(data.last!)))) {
    throw new PlanError('The last plan is missing from this backup. No plans were imported.')
  }
  return { format, version, plans, last: data.last, roster }
}

export function restoreHistory({ history, ...record }: PortablePlan) {
  const plan: SavedPlan = record
  const weeks: ArchivedWeek[] = []
  if (history?.length) {
    const log = newLog()
    for (const week of history) {
      if (log.latest) weeks.push(archive(log))
      log.latest = week
    }
    plan.log = log
  }
  return { plan, weeks }
}

function sameFarm(existing: SavedPlan, incoming: PortablePlan) {
  if (existing?.query !== incoming.query) return false
  const plan = portable(existing)
  // Ignore weekly progress, but keep different groups of the same size.
  return plan && JSON.stringify({ ...plan, name: incoming.name, weekly: plan.weekly?.profiles })
    === JSON.stringify({ ...incoming, weekly: incoming.weekly?.profiles, history: undefined })
}

export function mergeBackup(local: Map<string, SavedPlan>, backup: Backup) {
  const additions = new Map<string, PortablePlan>()
  const reserved = new Set(backup.plans.map(plan => nameKey(plan.name)))
  let renamed = 0
  for (const plan of backup.plans) {
    // Reserve original names across the whole file before numbering clashes.
    // A previous import may already have the same farm under that numbered name.
    let name = plan.name
    let key = nameKey(name)
    let suffix = 1
    while (local.has(key) || additions.has(key)) {
      const current = local.get(key)
      if (current && sameFarm(current, plan)) break
      do {
        suffix++
        name = plan.name + ' (' + suffix + ')'
        key = nameKey(name)
      } while (reserved.has(key))
    }
    if (local.has(key)) continue
    if (suffix > 1) renamed++
    additions.set(key, { ...plan, name })
  }
  const resume = !local.size && backup.last ? backup.last : undefined
  return { additions, duplicates: backup.plans.length - additions.size, renamed, resume }
}
