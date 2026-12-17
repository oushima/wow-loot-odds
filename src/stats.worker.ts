import { database, decodePlan, nameKey } from './plans'
import { characterFarm, characterPage, newRoster, rankCharacters } from './characters'
import { addCompleted, newStats, overview, type StatsRequest } from './stats'

const stats = newStats()
const selected = { lucky: 0, unlucky: 0 }
let counted = false
let ranking: ReturnType<typeof rankCharacters> | undefined

// One read-only snapshot, independent of the six plans visible on screen.
// Keep large records and tied groups off the UI thread.
async function collect(characters: boolean) {
  const batchSize = 100
  const roster = characters ? newRoster() : null
  const tx = (await database()).transaction(['completed', 'history'])
  const completed = tx.objectStore('completed')
  let range: IDBKeyRange | undefined
  for (;;) {
    const [plans, keys] = await Promise.all([
      completed.getAll(range, batchSize), completed.getAllKeys(range, batchSize),
    ])
    for (const [i, saved] of plans.entries()) {
      if (!roster) {
        addCompleted(stats, keys[i], saved)
        continue
      }
      const plan = decodePlan(saved)
      if (!plan || !saved.obtained || nameKey(saved.name) !== keys[i]) {
        roster.skipped++
        continue
      }
      const farm = characterFarm(plan)
      const log = saved.log
      if (log?.archived) {
        let read = 0
        while (read < log.archived) {
          const end = Math.min(read + batchSize, log.archived)
          const weeks = await tx.objectStore('history').getAll(IDBKeyRange.bound([log.id, read + 1], [log.id, end]))
          if (weeks.length !== end - read) break
          for (const week of weeks) farm.read(week)
          read = end
        }
        if (read !== log.archived) {
          roster.skipped++
          continue
        }
      }
      farm.finish(roster)
    }
    if (keys.length < batchSize) break
    range = IDBKeyRange.lowerBound(keys[keys.length - 1], true)
  }
  await tx.done
  if (roster) ranking = rankCharacters(roster)
  else counted = true
}

self.onmessage = async ({ data }: MessageEvent<StatsRequest>) => {
  try {
    if (data && 'page' in data) {
      if (!ranking) await collect(true)
      self.postMessage(characterPage(ranking!, data.page))
      return
    }
    if (!counted) await collect(false)
    if (data) {
      const { side, delta } = data
      const length = stats[side].drops.length
      if (length) selected[side] = (selected[side] + delta + length) % length
    }
    self.postMessage(overview(stats, selected))
  } catch {
    self.postMessage({ error: true })
  }
}
