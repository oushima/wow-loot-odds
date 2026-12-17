import versions from './data/versions.json'
import { mounts, parseRate } from './odds'
import type { Encounter } from './sources'

export const editions = {
  retail: 'Retail',
  classic: 'Classic Era',
  tbc: 'Burning Crusade Classic',
  mop: 'Mists of Pandaria Classic',
  titan: 'Titan Reforged',
}
export type Edition = keyof typeof editions
export { versions }
const paths = { retail: '', classic: 'classic/', tbc: 'tbc/', mop: 'mop-classic/', titan: null }
export const groups: Record<string, string> = {
  mount: 'Mount', 0: 'Consumable', 1: 'Container', 2: 'Weapon', 3: 'Gem', 4: 'Armor',
  5: 'Reagent', 6: 'Projectile', 7: 'Trade goods', 8: 'Item enhancement', 9: 'Recipe',
  10: 'Currency', 11: 'Quiver', 12: 'Quest', 13: 'Key', 14: 'Permanent', 15: 'Miscellaneous',
  16: 'Glyph', 17: 'Battle pet', 18: 'WoW Token', 19: 'Profession', 20: 'Housing',
}

export type Item = {
  id: string
  name: string
  icon: string
  quality: number
  group: string
  edition: Edition
  encounters?: Encounter[]
}

export type Query = { edition: Edition, term: string, group: string, page: number }
export type SearchResult = { items: Item[], total: number }
export const pageSize = 8

export function itemKey(item: Item) {
  return item.edition === 'retail' ? item.id : item.edition + ':' + item.id
}

export function itemLink(item: Pick<Item, 'edition' | 'id'>) {
  const path = paths[item.edition]
  return path === null ? '' : 'https://www.wowhead.com/' + path + 'item=' + item.id
}

export function preset(item: Item) {
  return item.edition === 'retail' ? mounts.find(row => row.id === item.id) : undefined
}

export function imageUrl(item: Item) {
  if (preset(item) || item.id === 'custom') return './icons/' + item.id + '.jpg'
  if (!item.icon || item.icon === 'inv_1215_jewelry_ring_kithix') return './icons/custom.jpg'
  const useWowhead = item.icon.startsWith('inv_121_') || item.icon === 'inv_catskybornemount_green'
  const base = useWowhead ? 'https://wow.zamimg.com/images/wow/icons/large/'
    : 'https://render.worldofwarcraft.com/us/icons/56/'
  return base + encodeURIComponent(item.icon) + '.jpg'
}

export function fallbackIcon(event: Event) {
  const image = event.target as HTMLImageElement
  if (!image.src.endsWith('/icons/custom.jpg')) image.src = './icons/custom.jpg'
}

export function parseLink(value: string) {
  const url = value.trim().match(/^(?:https?:\/\/)?(?:www\.)?wowhead\.com\/(classic\/|tbc\/|mop-classic\/)?(?:[a-z]{2}\/)?item=(\d+)(?:[/?#&]|$)/i)
  if (!url) return null
  const edition = (Object.keys(paths) as Edition[]).find(key => paths[key] === (url[1] ?? '').toLowerCase())
  return { edition: edition ?? 'retail', id: url[2] }
}

export function normalize(value: string) {
  return value.normalize('NFKD').toLowerCase().replace(/[\u0300-\u036f'’]/g, '').replace(/[^\p{L}\d]+/gu, ' ').trim()
}

export function estimate(tooltip: string) {
  const text = tooltip.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ')
  const match = text.match(/\bDrop Chance:\s*(\d+(?:[.,]\d+)?)\s*%/i)
  if (!match) return null
  const value = parseRate(match[1])
  // A rounded observation of zero or 100% cannot establish impossibility or certainty.
  return value && value < 100 ? value : null
}

export async function lookupTooltip(item: Pick<Item, 'edition' | 'id'>, signal: AbortSignal) {
  const path = paths[item.edition]
  if (path === null) return null
  const response = await fetch('https://nether.wowhead.com/' + path + 'tooltip/item/' + item.id, {
    signal, credentials: 'omit', referrerPolicy: 'no-referrer',
  })
  if (!response.ok) throw new Error('Tooltip unavailable')
  const data = await response.json()
  return typeof data.tooltip === 'string' ? data.tooltip : null
}
