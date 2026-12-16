import { estimate, normalize, preset, type Item } from './catalog'

export type Encounter = {
  key: string
  boss: string
  instance: string
  modes: string[]
  rate?: number
  credit?: 'Wowhead' | 'AtlasLoot'
  sample?: [number, number]
}

export type Source = Encounter & { pooled?: boolean }

// Parse only the text fields. External tooltip HTML never enters the document.
function tooltipFields(html: string) {
  const lines = html.replace(/<(?:br\b|\/?div\b|\/td)[^>]*>/gi, '\n').replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/gi, ' ').replace(/&(?:apos|#39);/gi, "'").replace(/&amp;/gi, '&')
  return {
    boss: lines.match(/(?:^|\n)\s*(?:Drop|Dropped by):[ \t]*([^\n]+)/i)?.[1].trim(),
    instance: lines.match(/(?:^|\n)\s*(?:Location|Zone):[ \t]*([^\n]+)/i)?.[1].trim(),
  }
}

function annotate(records: Encounter[], tooltip: string): Encounter[] {
  const { boss, instance } = tooltipFields(tooltip)
  const rate = estimate(tooltip)
  if (records.length === 0) {
    if (!boss && rate === null) return []
    return [{ key: 'tooltip', boss: boss || 'Boss not listed', instance: instance || 'Instance not listed',
      modes: ['Difficulty not listed'], rate: rate ?? undefined, credit: 'Wowhead' }]
  }
  if (rate === null) return records
  const matching = boss ? records.filter(row => normalize(row.boss) === normalize(boss)
    || normalize(row.boss).startsWith(normalize(boss) + ' ')) : records
  // KEEP: never copy an item-wide rate to several bosses or split difficulty rows.
  // The multi-source and pooled tests exercise both cases.
  if (matching.length !== 1) return records
  return records.map(row => row === matching[0] && row.rate === undefined
    ? { ...row, rate, credit: 'Wowhead' } : row)
}

export function sourcesFor(item: Item, tooltip?: string | null): Source[] {
  const known = preset(item)
  const rows: Encounter[] = known ? [{ ...known, credit: 'Wowhead' }] : item.encounters ?? []
  const sources: Source[] = []
  for (const row of tooltip && !known && !historicalRate(item) ? annotate(rows, tooltip) : rows) {
    if (row.modes.length === 1) {
      sources.push(row)
      continue
    }
    if (row.rate !== undefined) sources.push({ ...row, pooled: true })
    for (const mode of row.modes) {
      sources.push({ key: row.key + '.' + normalize(mode).replaceAll(' ', '-'),
        boss: row.boss, instance: row.instance, modes: [mode] })
    }
  }
  return sources
}

// KEEP: Blizzard reduced these drops after Wrath. The Mists tooltip still showed
// 24.48% for Invincible. The post-Cataclysm test guards against using that figure.
export function historicalRate(item: Item) {
  return item.edition === 'mop' && ['50818', '45693'].includes(item.id)
}

export function sourceLabel(source: Source) {
  return [source.instance, source.modes.join(' / ')].join(' — ')
}

// A pooled estimate is an alternative to its constituent modes. Legacy Retail
// raid sizes also share a lockout, while separate dungeon difficulties can coexist.
export function conflicts(a: Source, b: Source, edition: Item['edition']) {
  if (a.key === b.key) return true
  if (a.boss !== b.boss || a.instance !== b.instance) return false
  if (a.pooled || b.pooled) return true
  const sizedRaid = /^(10|25)-player/
  return edition === 'retail' && sizedRaid.test(a.modes[0]) && sizedRaid.test(b.modes[0])
}

export function matchSources(choices: Source[], keys: string[], edition: Item['edition']) {
  const selected: Source[] = []
  for (const key of keys) {
    const row = choices.find(entry => entry.key === key)
    if (!row || selected.some(other => conflicts(row, other, edition))) return null
    selected.push(row)
  }
  return selected
}
