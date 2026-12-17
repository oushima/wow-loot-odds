import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import { editions, itemKey, type Item } from './catalog'
import { loggedAttempts, validDrop, type Obtained } from './obtained'
import { copyProfile, fullName, normalizeName, profileKey, validProfile, type Profile } from './roster'
import { maxCount, scheduleFromLink, type Schedule } from './odds'
import { matchSources, type Source } from './sources'
import { logEdit, seedHistory, totals, type ArchivedWeek, type KillLog } from './history'
import { applyWeekly, isRegion, lineupWeekly, reconcileWeekly, validWeekly, type Region, type Weekly, type WeeklyEdit } from './weekly'

export type Snapshot = { item: Item, choices: Source[], query: string }
export type SavedPlan = Snapshot & { name: string, weekly?: Weekly, log?: KillLog, obtained?: Obtained }
export type LoadedPlan = { saved: SavedPlan, schedule: Schedule, source?: Source }

interface PlanDatabase extends DBSchema {
  roster: { key: string, value: Profile }
  plans: { key: string, value: SavedPlan }
  completed: { key: string, value: SavedPlan }
  history: { key: [string, number], value: ArchivedWeek }
  preferences: { key: 'last' | 'region', value: string }
}

const databaseName = 'wow-loot-odds'
export function statsUpdates() {
  try { return new BroadcastChannel(databaseName + '-completed') }
  catch { return undefined }
}

// An open overview in another tab only needs to refresh after a committed
// change. Older browsers without channels still read fresh data on open.
export function completedChanged() {
  const channel = statsUpdates()
  channel?.postMessage(null)
  channel?.close()
}
export const nameKey = (name: string) => name.trim().normalize('NFC').toLowerCase()
export const storageError = 'This browser could not store plans. Check site storage settings or keep a share link instead.'

export function hasPlanParams(search: string) {
  const params = new URLSearchParams(search)
  return ['item', 'source', 'rate', 'runs', 'weeks', 'characters', 'kill'].some(key => params.has(key))
}

// Store the item and its choices alongside the canonical share parameters. A
// saved boss and a typed rate must survive a missing or changed tooltip.
export function snapshot(item: Item, choices: Source[], query: string): Snapshot {
  const { id, name, edition, group, quality, icon } = item
  return {
    item: { id, name, edition, group, quality, icon }, query,
    choices: choices.map(row => {
      const copy = { ...row, modes: [...row.modes] }
      if (row.sample) copy.sample = [...row.sample]
      return copy
    }),
  }
}

export function decodePlan(saved?: SavedPlan): LoadedPlan | null {
  if (!saved || typeof saved.name !== 'string' || !saved.name.trim() || typeof saved.query !== 'string') return null
  const { item, choices, query } = saved
  const schedule = scheduleFromLink(query)
  if (!schedule || !item || !Object.hasOwn(editions, item.edition) || itemKey(item) !== schedule.item ||
      typeof item.name !== 'string' || typeof item.icon !== 'string' || !Array.isArray(choices)) return null
  if (choices.some(row => !row || typeof row.key !== 'string' || typeof row.boss !== 'string' ||
      typeof row.instance !== 'string' || !Array.isArray(row.modes) || !row.modes.length ||
      row.modes.some(mode => typeof mode !== 'string'))) return null
  const key = new URLSearchParams(query).get('source')
  const source = choices.find(row => row.key === key)
  if (key && !source) return null
  if ('kills' in schedule && !matchSources(choices, schedule.kills.map(row => row.key), item.edition)) return null
  const plan = { saved, schedule, source }
  if (saved.obtained !== undefined && !validDrop(saved.obtained, plan)) return null
  return saved.weekly !== undefined && !validWeekly(saved.weekly, plan) ? null : plan
}

let connection: Promise<IDBPDatabase<PlanDatabase>> | undefined

export function database() {
  connection ??= openDB<PlanDatabase>(databaseName, 4, {
    upgrade(db, oldVersion) {
      if (oldVersion < 1) {
        db.createObjectStore('plans')
        db.createObjectStore('preferences')
      }
      if (oldVersion < 2) db.createObjectStore('history')
      if (oldVersion < 3) db.createObjectStore('completed')
      if (oldVersion < 4) db.createObjectStore('roster')
    },
    blocking(_old, _next, event) {
      (event.target as IDBDatabase).close()
      connection = undefined
    },
    terminated() { connection = undefined },
  }).catch(error => {
    connection = undefined
    throw error
  })
  return connection
}

export async function lastPlan() {
  const db = await database()
  const tx = db.transaction(['plans', 'preferences'])
  const key = await tx.objectStore('preferences').get('last')
  return key ? decodePlan(await tx.objectStore('plans').get(key)) : null
}

export async function savedPlans(after?: string, completed = false) {
  const pageSize = 6
  const range = after ? IDBKeyRange.lowerBound(after, true) : undefined
  // KEEP: paginate by database key. A damaged sixth record used to hide every
  // later plan in the small-screen storage test in verifyPlanSafety.
  const tx = (await database()).transaction(['plans', 'completed', 'roster'])
  const store = tx.objectStore(completed ? 'completed' : 'plans')
  const [page, keys, other, roster] = await Promise.all([
    store.getAll(range, pageSize), store.getAllKeys(range, pageSize + 1),
    tx.objectStore(completed ? 'plans' : 'completed').getAllKeys(undefined, 1),
    tx.objectStore('roster').getAllKeys(undefined, 1),
  ])
  const plans = page.map(decodePlan).filter((record, i): record is LoadedPlan =>
    record !== null && nameKey(record.saved.name) === keys[i])
  return {
    plans,
    hasAny: !!(page.length || other.length || after),
    hasRoster: !!roster.length,
    skipped: page.length !== plans.length,
    next: keys.length > pageSize ? keys[pageSize - 1] : undefined,
  }
}

export class PlanError extends Error {}

export async function rosterPage(term = '', after?: string, size = 6) {
  const prefix = normalizeName(term)
  const range = IDBKeyRange.bound(after ?? prefix, prefix + '\uffff', !!after)
  const entries = await (await database()).getAll('roster', range, size + 1)
  return {
    profiles: entries.slice(0, size),
    next: entries.length > size ? profileKey(entries[size - 1]) : undefined,
  }
}

export async function changeProfile(previous?: Profile, next?: Profile) {
  if (next && !validProfile(next)) throw new PlanError('Enter a name, realm and class.')
  const tx = (await database()).transaction('roster', 'readwrite')
  const before = previous && profileKey(previous)
  const after = next && profileKey(next)
  try {
    if (before && JSON.stringify(await tx.store.get(before)) !== JSON.stringify(copyProfile(previous!))) {
      throw new PlanError('This character changed in another tab. Reopen the roster.')
    }
    if (after && after !== before && await tx.store.getKey(after) !== undefined) {
      throw new PlanError('This character is already on your roster for that realm.')
    }
    if (after && next) await tx.store.put(copyProfile(next), after)
    if (before && before !== after) await tx.store.delete(before)
    await tx.done
  } catch (error) {
    try { tx.abort() } catch { /* The browser may already have aborted the transaction. */ }
    await tx.done.catch(() => {})
    throw error
  }
}

const stalePlan = 'This plan changed in another tab. Reopen My plans to get the latest version.'

export async function readChecklist(name: string) {
  const tx = (await database()).transaction(['plans', 'preferences'])
  const [record, preferred] = await Promise.all([
    tx.objectStore('plans').get(nameKey(name)), tx.objectStore('preferences').get('region'),
  ])
  const plan = decodePlan(record)
  if (!plan) throw new PlanError(stalePlan)
  seedHistory(plan)
  return { plan, region: plan.saved.weekly?.region ?? (isRegion(preferred) ? preferred : undefined) }
}

export async function readForDrop(saved: SavedPlan) {
  const store = saved.obtained ? 'completed' : 'plans'
  const plan = decodePlan(await (await database()).get(store, nameKey(saved.name)))
  if (!plan || plan.saved.name !== saved.name || plan.saved.query !== saved.query) throw new PlanError(stalePlan)
  seedHistory(plan)
  return plan
}

export async function readHistory(name: string, page = 0) {
  const tx = (await database()).transaction(['plans', 'completed', 'history'])
  const key = nameKey(name)
  const plan = decodePlan(await tx.objectStore('plans').get(key) ?? await tx.objectStore('completed').get(key))
  if (!plan) throw new PlanError(stalePlan)
  seedHistory(plan)
  const log = plan.saved.log
  const size = 6
  const weeks = (log?.archived ?? 0) + (log?.latest ? 1 : 0)
  const newest = weeks - page * size
  const rows: ArchivedWeek[] = []
  if (log && newest > 0) {
    if (!page && log.latest) rows.push({ ...log.latest, through: totals(log.latest, log.before) })
    const high = Math.min(newest, log.archived)
    if (high > 0) {
      const range = IDBKeyRange.bound([log.id, Math.max(1, newest - size + 1)], [log.id, high])
      rows.push(...(await tx.objectStore('history').getAll(range, size)).reverse())
    }
  }
  return { plan, saved: plan.saved, rows, weeks, page, pages: Math.ceil(weeks / size) }
}

export async function editChecklist(previous: SavedPlan, region: Region, edit: WeeklyEdit) {
  const tx = (await database()).transaction(['plans', 'preferences', 'history'], 'readwrite')
  const store = tx.objectStore('plans')
  const key = nameKey(previous.name)
  try {
    // Apply just this edit to the latest copy. Two tabs may check different
    // bosses without having seen each other's changes.
    const plan = decodePlan(await store.get(key))
    if (!plan || plan.saved.name !== previous.name || plan.saved.query !== previous.query) throw new PlanError(stalePlan)
    if (edit.kind !== 'region') {
      const before = previous.weekly?.profiles?.[edit.slot]
      const current = plan.saved.weekly?.profiles?.[edit.slot]
      if ((before && profileKey(before)) !== (current && profileKey(current))) throw new PlanError(stalePlan)
    }
    const now = Date.now()
    const weekly = applyWeekly(plan, region, edit, now)
    if (!weekly) throw new PlanError('The checklist changed or a new week started. Check the latest counts and try again.')
    const archived = logEdit(plan, weekly, edit, now)
    const log = plan.saved.log
    if (archived && log) await tx.objectStore('history').add(archived, [log.id, log.archived])
    plan.saved.weekly = weekly
    await store.put(plan.saved, key)
    if (edit.kind === 'region') await tx.objectStore('preferences').put(edit.region, 'region')
    await tx.done
    return plan
  } catch (error) {
    try { tx.abort() } catch { /* The browser may already have aborted the transaction. */ }
    await tx.done.catch(() => {})
    throw error
  }
}

// Keep each plan change and the resume pointer in the same transaction. Check
// the previous version before replacing or deleting a plan from another tab.
async function change(action: 'save' | 'open' | 'rename' | 'delete', previous?: SavedPlan,
  updated?: LoadedPlan, lineup?: Profile[], copyFrom?: Weekly) {
  const next = updated?.saved
  const db = await database()
  const tx = db.transaction(['plans', 'completed', 'preferences', 'history', 'roster'], 'readwrite')
  const completed = !!previous?.obtained
  const plans = tx.objectStore(completed ? 'completed' : 'plans')
  const other = tx.objectStore(completed ? 'plans' : 'completed')
  const preferences = tx.objectStore('preferences')
  const before = previous && nameKey(previous.name)
  const after = next && nameKey(next.name)
  try {
    if (completed && (action === 'open' || action === 'save')) throw new PlanError(stalePlan)
    const current = before ? await plans.get(before) : undefined
    if (previous && (!current || current.query !== previous.query || current.name !== previous.name)) {
      throw new PlanError(stalePlan)
    }
    if (current && next && updated) {
      const original = decodePlan(current)
      if (!original || updated.schedule.item !== original.schedule.item) throw new PlanError(stalePlan)
      seedHistory(original)
      if (current.log) next.log = current.log
      if (current.obtained) next.obtained = current.obtained
    }
    // KEEP: copies reuse roster assignments, but free-text slots and kills
    // start empty. See the copy checks in multiselect.mjs and weekly.mjs.
    const progress = current?.weekly ?? (copyFrom?.profiles && {
      ...copyFrom, counts: {},
      names: Object.fromEntries(Object.entries(copyFrom.profiles).map(([slot, member]) => [slot, fullName(member)])),
    })
    if (lineup && next && updated) {
      if (JSON.stringify(previous?.weekly?.names ?? {}) !== JSON.stringify(current?.weekly?.names ?? {})
        || JSON.stringify(previous?.weekly?.profiles ?? {}) !== JSON.stringify(current?.weekly?.profiles ?? {})) {
        throw new PlanError(stalePlan)
      }
      const prior = new Map(Object.values(progress?.profiles ?? {}).map(p => [profileKey(p), p]))
      const roster = tx.objectStore('roster')
      await Promise.all(lineup.map(async member => {
        const key = profileKey(member)
        const snapshot = JSON.stringify(copyProfile(member))
        if (JSON.stringify(prior.get(key)) !== snapshot && JSON.stringify(await roster.get(key)) !== snapshot) {
          throw new PlanError('The roster changed. Choose characters again before saving.')
        }
      }))
      next.weekly = lineupWeekly(updated, lineup, progress, Date.now())
      if (!validWeekly(next.weekly, updated)) throw new PlanError('Choose each character only once.')
    } else if (progress && next && updated) next.weekly = reconcileWeekly(progress, updated, Date.now())
    if (action === 'delete' && current?.log?.archived) {
      const { id, archived } = current.log
      await tx.objectStore('history').delete(IDBKeyRange.bound([id, 1], [id, archived]))
    }
    if (after && after !== before && (await plans.getKey(after) !== undefined || await other.getKey(after) !== undefined)) {
      throw new PlanError('A plan already has that name. Choose another name.')
    }
    const last = await preferences.get('last')
    if (next && after) await plans.put(next, after)
    if (before && action !== 'open' && before !== after) await plans.delete(before)
    if (action === 'open' && before) await preferences.put(before, 'last')
    if (!completed && after && (action === 'save' || last === before)) await preferences.put(after, 'last')
    if (action === 'delete' && before === last) await preferences.delete('last')
    await tx.done
    if (completed) completedChanged()
    return current
  } catch (error) {
    try { tx.abort() } catch { /* The browser may already have aborted the transaction. */ }
    await tx.done.catch(() => {})
    throw error
  }
}

export async function savePlan(name: string, data: Snapshot, active?: SavedPlan, lineup?: Profile[]) {
  const query = new URLSearchParams(data.query)
  if (lineup) {
    if (!lineup.length || lineup.length > maxCount || !lineup.every(validProfile)) throw new PlanError('Check the selected characters.')
    query.set('characters', String(lineup.length))
  }
  const saved: SavedPlan = { ...snapshot(data.item, data.choices, query.toString()), name: name.trim() }
  const plan = decodePlan(saved)
  if (!plan) throw new PlanError('Check the plan name and drop sources before saving.')
  const previous = active && nameKey(active.name) === nameKey(name) ? active : undefined
  await change('save', previous, plan, lineup, previous ? undefined : active?.weekly)
  return plan
}

export async function renamePlan(previous: SavedPlan, name: string) {
  if (!name.trim()) throw new PlanError('Enter a plan name.')
  const saved = { ...snapshot(previous.item, previous.choices, previous.query), name: name.trim() }
  const plan = decodePlan(saved)
  if (!plan) throw new PlanError(stalePlan)
  await change('rename', previous, plan)
  return saved
}

export async function openPlan(plan: SavedPlan) {
  const latest = decodePlan(await change('open', plan))
  if (!latest) throw new PlanError(stalePlan)
  return latest
}
export const deletePlan = (plan: SavedPlan) => change('delete', plan)

// Completing and reopening move the same record. Archived weeks are linked
// by log ID and are never copied or discarded during this transition.
export async function setObtained(previous: SavedPlan, outcome?: Obtained) {
  const tx = (await database()).transaction(['plans', 'completed', 'preferences'], 'readwrite')
  const key = nameKey(previous.name)
  const from = previous.obtained ? 'completed' : 'plans'
  const to = outcome ? 'completed' : 'plans'
  try {
    const plan = decodePlan(await tx.objectStore(from).get(key))
    const original = decodePlan(previous)
    if (!plan || !original || plan.saved.name !== previous.name || plan.saved.query !== previous.query
      || JSON.stringify(plan.saved.obtained) !== JSON.stringify(previous.obtained)
      || JSON.stringify(plan.saved.weekly) !== JSON.stringify(previous.weekly)
      || loggedAttempts(plan) !== loggedAttempts(original)) throw new PlanError(stalePlan)
    seedHistory(plan)
    if (outcome) {
      if (!validDrop(outcome, plan) || (outcome.alreadyLogged && !loggedAttempts(plan))) {
        throw new PlanError('Check the character, boss and attempt count.')
      }
      plan.saved.obtained = outcome
    } else delete plan.saved.obtained
    if (from !== to) {
      await tx.objectStore(to).add(plan.saved, key)
      await tx.objectStore(from).delete(key)
    } else await tx.objectStore(to).put(plan.saved, key)
    const preferences = tx.objectStore('preferences')
    if (outcome && await preferences.get('last') === key) await preferences.delete('last')
    await tx.done
    completedChanged()
    return plan.saved
  } catch (error) {
    try { tx.abort() } catch { /* The browser may already have aborted the transaction. */ }
    await tx.done.catch(() => {})
    throw error
  }
}

export async function forgetLast(name: string) {
  const db = await database()
  const tx = db.transaction('preferences', 'readwrite')
  if (await tx.store.get('last') === nameKey(name)) await tx.store.delete('last')
  await tx.done
}
