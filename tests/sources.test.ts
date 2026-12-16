import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { gunzipSync } from 'node:zlib'
import { type Edition, type Item } from '../src/catalog'
import { sourcesFor, type Encounter } from '../src/sources'

const indexes = new Map<Edition, Record<string, Encounter[]>>()
for (const edition of ['retail', 'classic', 'tbc', 'mop'] as const) {
  const blob = readFileSync('src/data/drops/' + edition + '.bin')
  indexes.set(edition, JSON.parse(gunzipSync(blob).toString()))
}

function item(edition: Edition, id: string): Item {
  return { edition, id, group: '', icon: '', name: '', quality: 4, encounters: indexes.get(edition)?.[id] }
}

test('encounter rows have distinct share keys, usable labels and no guaranteed estimates', () => {
  for (const [edition, index] of indexes) {
    assert.ok(Object.keys(index).length > 1000)
    for (const id of Object.keys(index)) {
      const rows = sourcesFor(item(edition, id))
      const keys = new Set(rows.map(row => row.key))
      assert.equal(rows.length, keys.size, edition + ' ' + id)
      for (const row of rows) {
        assert.ok(row.boss && row.instance && row.modes.length)
        if (row.rate !== undefined) assert.ok(row.rate > 0 && row.rate < 100 && row.credit)
      }
    }
  }
})

test('encounter difficulty links include Heroic-only and Mythic-only items', () => {
  for (const [id, boss, mode] of [
    ['50818', 'The Lich King', '25-player Heroic'],
    ['32768', 'Anzu', 'Heroic'],
    ['116660', 'Blackhand', 'Mythic'],
    ['142236', 'Attumen the Huntsman', 'Mythic'],
  ]) {
    const row = item('retail', id).encounters![0]
    assert.equal(row.boss, boss)
    assert.deepEqual(row.modes, [mode])
  }
})

test('multi-source rates stay paired with edition and boss', () => {
  const classic = sourcesFor(item('classic', '19395'))
  assert.deepEqual(classic.map(s => [s.boss, s.rate]), [
    ['Firemaw', 10.69], ['Ebonroc', 12.78], ['Flamegor', 12.39],
  ])
  assert.equal(sourcesFor(item('retail', '19395'))[0].rate, 8.8077)
  assert.equal(sourcesFor(item('mop', '19395'))[0].rate, 6.6159)
  assert.ok(sourcesFor(item('tbc', '19395'), 'Drop Chance: 15%').every(s => s.rate === undefined))
  assert.equal(sourcesFor(item('classic', '20520')).find(s => s.boss === 'Instructor Malicia')?.rate, 11.82)
  assert.equal(sourcesFor(item('tbc', '20520')).find(s => s.boss === 'Instructor Malicia')?.rate, 12.97)
})

test('the same boss can have separate rates for Normal and Heroic', () => {
  const rows = sourcesFor(item('tbc', '27794'))
  assert.deepEqual(rows.map(s => [s.modes[0], s.rate]), [['Normal', 20.09], ['Heroic', 17.13]])
})

test('pooled estimates cannot fill individual difficulties or other bosses', () => {
  const onyxia = sourcesFor(item('retail', '49636'))
  assert.deepEqual(onyxia.map(row => row.rate), [1.45, undefined, undefined])
  assert.equal(onyxia[0].pooled, true)
  const mammoth = sourcesFor(item('retail', '43959')).filter(s => s.pooled)
  assert.equal(mammoth.length, 4)
  assert.equal(mammoth[0].rate, 1.0611)
  const weapon = item('retail', '19364')
  assert.equal(sourcesFor(weapon, 'Dropped by: Other<br>Drop Chance: 11%')[0].rate, undefined)
  assert.equal(sourcesFor(weapon, '<div>Dropped by: Nefarian</div><div>Drop Chance: 11.21%</div>')[0].rate, 11.21)
})

test('Mists keeps the post-Cataclysm mount conditions and rejects historical mixed rates', () => {
  const rows = sourcesFor(item('mop', '50818'), 'Dropped by: The Lich King<br>Drop Chance: 24.48%')
  assert.equal(rows[0].instance, 'Icecrown Citadel')
  assert.equal(rows[0].rate, undefined)
  assert.ok(sourcesFor(item('mop', '45693'))[0].modes[0].includes('no Keepers'))
})

test('a tooltip without journal data can supply a boss but does not invent a difficulty', () => {
  const source = sourcesFor(item('retail', '999999'), '<br><span>Drop: </span>A Boss<br>Zone: The Vault<div>Drop Chance: 2%</div>')[0]
  assert.equal(source.instance, 'The Vault')
  assert.equal(source.boss, 'A Boss')
  assert.deepEqual(source.modes, ['Difficulty not listed'])
  assert.deepEqual(sourcesFor(item('titan', '50818')), [])
})
