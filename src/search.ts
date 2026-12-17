import { normalize, pageSize, type Query, type SearchResult } from './catalog'
import { dropEncounters } from './acquisition'
import type { Encounter } from './sources'

// Only the current edition is kept in the worker. Only visible items cross to Vue.
export function createIndex(text: string, loot: Record<string, Encounter[]> = {}) {
  const lines = text.split('\n')
  const names: string[] = []
  const groups: string[] = []
  const ids = new Map<number, number>()
  for (let i = 0; i < lines.length; i++) {
    const [id, , group, , name] = lines[i].split('\t')
    ids.set(Number(id), i)
    names.push(normalize(name))
    groups.push(group)
  }
  let previous = ''
  let matches: number[] | undefined

  return function search({ edition, term, group, page }: Query): SearchResult {
    const id = term.trim().match(/^#?(\d+)$/)?.[1] ?? term.match(/(?:^|\|H)item:(\d+)/i)?.[1]
    const query = normalize(term)
    const key = group + ':' + (id ? '#' + id : query)
    if (previous !== key) {
      previous = key
      if (id) {
        const row = ids.get(Number(id))
        matches = row === undefined || (group && groups[row] !== group) ? [] : [row]
      } else if (query || group) {
        const exact: number[] = []
        const prefix: number[] = []
        const other: number[] = []
        const terms = query.split(' ').slice(0, 20)
        for (let i = 0; i < names.length; i++) {
          if (group && groups[i] !== group) continue
          const name = names[i]
          if (name === query) exact.push(i)
          else if (name.startsWith(query)) prefix.push(i)
          else if (terms.every(word => name.includes(word))) other.push(i)
        }
        matches = exact.concat(prefix, other)
      } else {
        matches = undefined
      }
    }
    const total = matches?.length ?? lines.length
    const items = []
    const start = page * pageSize
    for (let i = start; i < Math.min(total, start + pageSize); i++) {
      const [id, quality, group, icon, name] = lines[matches ? matches[i] : i].split('\t')
      items.push({ id, name, edition, group, icon, quality: Number(quality), encounters: dropEncounters(edition, id, loot) })
    }
    return { items, total }
  }
}
