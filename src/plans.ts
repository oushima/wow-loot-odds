import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import { editions, itemKey, type Item } from './catalog'
import { scheduleFromLink, type Schedule } from './odds'
import { matchSources, type Source } from './sources'
import { logEdit, seedHistory, totals, type ArchivedWeek, type KillLog } from './history'
import { applyWeekly, isRegion, reconcileWeekly, validWeekly, type Region, type Weekly, type WeeklyEdit } from './weekly'

export type Snapshot = { item: Item, choices: Source[], query: string }
export type SavedPlan = Snapshot & { name: string, weekly?: Weekly, log?: KillLog }
export type LoadedPlan = { saved: SavedPlan, schedule: Schedule, source?: Source }

interface PlanDatabase extends DBSchema {
  plans: { key: string, value: SavedPlan }
  history: { key: [string, number], value: ArchivedWeek }
  preferences: { key: 'last' | 'region', value: string }
}

const databaseName = 'wow-loot-odds'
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
  return saved.weekly !== undefined && !validWeekly(saved.weekly, plan) ? null : plan
}

let connection: Promise<IDBPDatabase<PlanDatabase>> | undefined

export function database() {
  connection ??= openDB<PlanDatabase>(databaseName, 2, {
    upgrade(db, oldVersion) {
      if (oldVersion < 1) {
        db.createObjectStore('plans')
        db.createObjectStore('preferences')
      }
      if (oldVersion < 2) db.createObjectStore('history')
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

export async function savedPlans(after?: string) {
  const pageSize = 6
  const range = after ? IDBKeyRange.lowerBound(after, true) : undefined
  // KEEP: paginate by database key. A damaged sixth record used to hide every
  // later plan in the small-screen storage test in verifyPlanSafety.
  const store = (await database()).transaction('plans').store
  const [page, keys] = await Promise.all([store.getAll(range, pageSize), store.getAllKeys(range, pageSize + 1)])
  const plans = page.map(decodePlan).filter((record, i): record is LoadedPlan =>
    record !== null && nameKey(record.saved.name) === keys[i])
  return {
    plans,
    skipped: page.length !== plans.length,
    next: keys.length > pageSize ? keys[pageSize - 1] : undefined,
  }
}

export class PlanError extends Error {}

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

export async function readHistory(name: string, page = 0) {
  const tx = (await database()).transaction(['plans', 'history'])
  const plan = decodePlan(await tx.objectStore('plans').get(nameKey(name)))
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
  return { saved: plan.saved, rows, weeks, page, pages: Math.ceil(weeks / size) }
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
    const now = Date.now()
    const weekly = applyWeekly(plan, region, edit, now)
    if (!weekly) throw new PlanError('The checklist changed or a new week started. Check the latest counts and try again.')
    const archived = logEdit(plan, weekly, edit, now)
    const log = plan.saved.log
    if (archived && log) await tx.objectStore('history').add(archived, [log.id, log.archived])
    plan.saved.weekly = weekly
    await store.put(plan.saved, key)
    if (edit.kind === 'region') await tx.objectStore('preferences').put(weekly.region, 'region')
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
async function change(action: 'save' | 'open' | 'rename' | 'delete', previous?: SavedPlan, next?: SavedPlan) {
  const db = await database()
  const tx = db.transaction(['plans', 'preferences', 'history'], 'readwrite')
  const plans = tx.objectStore('plans')
  const preferences = tx.objectStore('preferences')
  const before = previous && nameKey(previous.name)
  const after = next && nameKey(next.name)
  try {
    const current = before ? await plans.get(before) : undefined
    if (previous && (!current || current.query !== previous.query || current.name !== previous.name)) {
      throw new PlanError(stalePlan)
    }
    if (current && next) {
      const updated = decodePlan(next)
      const original = decodePlan(current)
      if (!updated || !original || updated.schedule.item !== original.schedule.item) throw new PlanError(stalePlan)
      seedHistory(original)
      if (current.log) next.log = current.log
      if (current.weekly) next.weekly = reconcileWeekly(current.weekly, updated, Date.now())
    }
    if (action === 'delete' && current?.log?.archived) {
      const { id, archived } = current.log
      await tx.objectStore('history').delete(IDBKeyRange.bound([id, 1], [id, archived]))
    }
    if (after && after !== before && await plans.getKey(after) !== undefined) {
      throw new PlanError('A plan already has that name. Choose another name.')
    }
    const last = await preferences.get('last')
    if (next && after) await plans.put(next, after)
    if (before && action !== 'open' && before !== after) await plans.delete(before)
    if (action === 'open' && before) await preferences.put(before, 'last')
    if (after && (action === 'save' || last === before)) await preferences.put(after, 'last')
    if (action === 'delete' && before === last) await preferences.delete('last')
    await tx.done
    return current
  } catch (error) {
    try { tx.abort() } catch { /* The browser may already have aborted the transaction. */ }
    await tx.done.catch(() => {})
    throw error
  }
}

export async function savePlan(name: string, data: Snapshot, previous?: SavedPlan) {
  const saved = { ...snapshot(data.item, data.choices, data.query), name: name.trim() }
  if (!decodePlan(saved)) throw new PlanError('Check the plan name and drop sources before saving.')
  await change('save', previous, saved)
  return saved
}

export async function renamePlan(previous: SavedPlan, name: string) {
  if (!name.trim()) throw new PlanError('Enter a plan name.')
  const saved = { ...snapshot(previous.item, previous.choices, previous.query), name: name.trim() }
  await change('rename', previous, saved)
  return saved
}

export async function openPlan(plan: SavedPlan) {
  const latest = decodePlan(await change('open', plan))
  if (!latest) throw new PlanError(stalePlan)
  return latest
}
export const deletePlan = (plan: SavedPlan) => change('delete', plan)
export async function forgetLast(name: string) {
  const db = await database()
  const tx = db.transaction('preferences', 'readwrite')
  if (await tx.store.get('last') === nameKey(name)) await tx.store.delete('last')
  await tx.done
}
