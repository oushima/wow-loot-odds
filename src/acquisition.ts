import type { Edition, Item } from './catalog'
import type { Encounter } from './sources'

type Requirement = { id: string, name: string, instruction: string }
const eye = { id: '17204', name: 'Eye of Sulfuras', instruction: 'Combine the Eye with a Sulfuron Hammer to craft Sulfuras.' }

// Each quest takes one Desecrated token and additional materials. Group by
// the three sets of eligible classes. Rings drop directly.
const tier3 = new Map<string, Requirement>()
function token(id: number, slot: string, ...rewards: number[]) {
  const component = { id: String(id), name: 'Desecrated ' + slot, instruction: 'Turn in the token with the required scraps and crafting materials.' }
  for (const reward of rewards) tier3.set(String(reward), component)
}
token(22349, 'Breastplate', 22416, 22476)
token(22352, 'Legplates', 22417, 22477)
token(22353, 'Helmet', 22418, 22478)
token(22354, 'Pauldrons', 22419, 22479)
token(22358, 'Sabatons', 22420, 22480)
token(22357, 'Gauntlets', 22421, 22481)
token(22356, 'Waistguard', 22422, 22482)
token(22355, 'Bracers', 22423, 22483)

token(22350, 'Tunic', 22425, 22436, 22464, 22488)
token(22359, 'Legguards', 22427, 22437, 22465, 22489)
token(22360, 'Headpiece', 22428, 22438, 22466, 22490)
token(22361, 'Spaulders', 22429, 22439, 22467, 22491)
token(22365, 'Boots', 22430, 22440, 22468, 22492)
token(22364, 'Handguards', 22426, 22441, 22469, 22493)
token(22363, 'Girdle', 22431, 22442, 22470, 22494)
token(22362, 'Wristguards', 22424, 22443, 22471, 22495)

token(22351, 'Robe', 22496, 22504, 22512)
token(22366, 'Leggings', 22497, 22505, 22513)
token(22367, 'Circlet', 22498, 22506, 22514)
token(22368, 'Shoulderpads', 22499, 22507, 22515)
token(22372, 'Sandals', 22500, 22508, 22516)
token(22371, 'Gloves', 22501, 22509, 22517)
token(22370, 'Belt', 22502, 22510, 22518)
token(22369, 'Bindings', 22503, 22511, 22519)

export function requiredDrop({ edition, id }: Pick<Item, 'edition' | 'id'>): Requirement | undefined {
  if (id === '17182' && edition !== 'titan') return eye
  return edition === 'classic' ? tier3.get(id) : undefined
}

export function trackedDrop(item: Item) {
  const drop = requiredDrop(item)
  return drop ? 'Tracking ' + drop.name : ''
}

// Wowhead item 17204 tooltip snapshots. Each applies only to original
// 40-player Molten Core. Classic Era already has a rate in the AtlasLoot index.
const eyeRates = { retail: 3.70, tbc: 6.67, mop: 3.15 }

export function dropEncounters(edition: Edition, id: string, loot: Record<string, Encounter[]>) {
  // KEEP: the finished hammer has no boss loot row. Resolve the component
  // inside the same edition's index, keeping the target ID for links and plans.
  // The catalog tests compare the hammer and Eye in every supported edition.
  const dropId = requiredDrop({ edition, id })?.id ?? id
  const rows = loot[dropId]
  if (dropId !== eye.id || edition === 'classic' || edition === 'titan') return rows
  const sources = rows ?? [{ key: 'tooltip', boss: 'Ragnaros', instance: 'Molten Core', modes: ['40-player'] }]
  return sources.map(row => row.boss === 'Ragnaros' && row.instance === 'Molten Core'
    && row.modes.length === 1 && row.modes[0] === '40-player' && row.rate === undefined
    ? { ...row, rate: eyeRates[edition], credit: 'Wowhead' as const } : row)
}
