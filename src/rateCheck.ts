import { requiredDrop } from './acquisition'
import { itemKey, lookupTooltip, pageSize, type Item } from './catalog'
import { historicalRate, sourcesFor, type Source } from './sources'

export type ItemChoice = {
  item: Item
  sources: Source[]
  state: 'ready' | 'checking' | 'missing' | 'failed'
}

export function ratedSource(sources: Source[]) {
  return sources.find(row => row.rate !== undefined && row.rate > 0 && row.rate < 100)
}

// Retain only resolved source rows for up to 16 result pages in this tab.
// A failed request is retryable and never cached as a missing drop rate.
const cache = new Map<string, Source[]>()

function checked(item: Item, sources: Source[]): ItemChoice {
  return { item, sources, state: ratedSource(sources) ? 'ready' : 'missing' }
}

export function itemChoice(item: Item): ItemChoice {
  const sources = sourcesFor(item)
  if (ratedSource(sources)) return { item, sources, state: 'ready' }
  // Thunderfury is a quest reward requiring both bindings. Neither boss
  // has a single drop chance for the finished weapon.
  if (item.id === '19019' || item.edition === 'titan' || historicalRate(item)) {
    return { item, sources, state: 'missing' }
  }
  const cached = cache.get(itemKey(item))
  return cached ? checked(item, cached) : { item, sources, state: 'checking' }
}

export async function lookupSources(item: Item, signal: AbortSignal) {
  const drop = { edition: item.edition, id: requiredDrop(item)?.id ?? item.id }
  const tooltip = await lookupTooltip(drop, AbortSignal.any([signal, AbortSignal.timeout(6000)]))
  signal.throwIfAborted()
  return sourcesFor(item, tooltip)
}

// Check only the current page. Two consumers share the queue so one slow
// tooltip does not block the rest of the results or start a burst of requests.
export async function checkRates(rows: ItemChoice[], signal: AbortSignal) {
  const queue = rows.filter(row => row.state === 'checking')
  async function next() {
    while (!signal.aborted) {
      const row = queue.shift()
      if (!row) return
      try {
        const sources = await lookupSources(row.item, signal)
        if (signal.aborted) return
        const key = itemKey(row.item)
        if (cache.size >= pageSize * 16) cache.delete(cache.keys().next().value!)
        cache.set(key, sources)
        Object.assign(row, checked(row.item, sources))
      } catch {
        if (!signal.aborted) row.state = 'failed'
      }
    }
  }
  await Promise.all([next(), next()])
}
