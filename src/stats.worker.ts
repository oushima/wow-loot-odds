import { database } from './plans'
import { addCompleted, newStats, overview, type StatsRequest } from './stats'

const stats = newStats()
const selected = { lucky: 0, unlucky: 0 }

// One read-only snapshot, independent of the six plans visible on screen.
// Keep large records and tied groups off the UI thread.
async function collect() {
  const batchSize = 100
  const tx = (await database()).transaction('completed')
  let range: IDBKeyRange | undefined
  for (;;) {
    const [plans, keys] = await Promise.all([
      tx.store.getAll(range, batchSize), tx.store.getAllKeys(range, batchSize),
    ])
    for (let i = 0; i < plans.length; i++) addCompleted(stats, keys[i], plans[i])
    if (keys.length < batchSize) break
    range = IDBKeyRange.lowerBound(keys[keys.length - 1], true)
  }
  await tx.done
}

self.onmessage = async ({ data }: MessageEvent<StatsRequest>) => {
  try {
    if (!data) await collect()
    else {
      const { side, delta } = data
      const length = stats[side].drops.length
      if (length) selected[side] = (selected[side] + delta + length) % length
    }
    self.postMessage(overview(stats, selected))
  } catch {
    self.postMessage({ error: true })
  }
}
