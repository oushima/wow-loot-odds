import { makeBackup, mergeBackup, parseBackup, restoreHistory, type TransferResult } from './backup'
import type { KillWeek } from './history'
import { completedChanged, database, nameKey, PlanError } from './plans'

// File I/O, JSON and the full collection stay in this short-lived worker.
// The UI only receives a download Blob or a summary of the merge.
async function transfer(file: File | null): Promise<TransferResult> {
  const backup = file ? parseBackup(await file.text()) : null
  const db = await database()
  if (!backup) {
    const tx = db.transaction(['plans', 'completed', 'preferences', 'history'])
    const store = tx.objectStore('plans')
    const completed = tx.objectStore('completed')
    const [activeKeys, active, doneKeys, done, last] = await Promise.all([
      store.getAllKeys(), store.getAll(), completed.getAllKeys(), completed.getAll(), tx.objectStore('preferences').get('last'),
    ])
    const keys = activeKeys.concat(doneKeys)
    const rows = active.concat(done)
    const past = new Map<string, KillWeek[]>()
    await Promise.all(rows.map(async row => {
      const log = row?.log
      if (!log?.archived) return
      const range = IDBKeyRange.bound([log.id, 1], [log.id, log.archived])
      const weeks = await tx.objectStore('history').getAll(range)
      past.set(log.id, weeks)
    }))
    const data = makeBackup(new Map(keys.map((key, index) => [key, rows[index]])), last, past)
    const blob = new Blob([JSON.stringify(data)], { type: 'application/json' })
    return { file: blob, count: data.plans.length, skipped: rows.length - data.plans.length }
  }

  const tx = db.transaction(['plans', 'completed', 'preferences', 'history'], 'readwrite')
  const store = tx.objectStore('plans')
  const completed = tx.objectStore('completed')
  const prefs = tx.objectStore('preferences')
  try {
    const [activeKeys, active, doneKeys, done] = await Promise.all([
      store.getAllKeys(), store.getAll(), completed.getAllKeys(), completed.getAll(),
    ])
    const keys = activeKeys.concat(doneKeys)
    const rows = active.concat(done)
    const local = new Map(keys.map((key, index) => [key, rows[index]]))

    // Validate before writing and commit all additions together. A failed
    // write must leave the entire collection and resume preference unchanged.
    const { additions, duplicates, renamed, resume } = mergeBackup(local, backup)
    const writes: Promise<unknown>[] = []
    let completedCount = 0
    for (const [key, record] of additions) {
      const { plan, weeks } = restoreHistory(record)
      if (plan.obtained) completedCount++
      writes.push((plan.obtained ? completed : store).add(plan, key))
      const log = plan.log
      if (log) weeks.forEach((week, i) => writes.push(tx.objectStore('history').add(week, [log.id, i + 1])))
    }
    if (resume) writes.push(prefs.put(nameKey(resume), 'last'))
    await Promise.all([...writes, tx.done])
    if (completedCount) completedChanged()
    const onlyCompleted = additions.size ? completedCount === additions.size : undefined
    return { added: additions.size, duplicates, renamed, resume, onlyCompleted }
  } catch (error) {
    try { tx.abort() } catch { /* The browser may already have aborted the transaction. */ }
    await tx.done.catch(() => {})
    throw error
  }
}

self.onmessage = async (event: MessageEvent<File | null>) => {
  try {
    self.postMessage(await transfer(event.data))
  } catch (reason) {
    const error = reason instanceof PlanError ? reason.message : event.data
      ? 'Import failed. Check the file and available browser storage. No plans were changed.'
      : 'Export failed. Check that this browser allows site storage.'
    self.postMessage({ error })
  }
}
