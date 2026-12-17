import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { gunzipSync } from 'node:zlib'
import { dropEncounters, requiredDrop } from '../src/acquisition'
import { itemKey, type Edition } from '../src/catalog'
import { createIndex } from '../src/search'
import { sourcesFor, type Encounter } from '../src/sources'

const load = (name: string) => gunzipSync(readFileSync('src/data/' + name + '.bin')).toString()
function catalog(edition: Edition) {
  const loot: Record<string, Encounter[]> = edition === 'titan' ? {} : JSON.parse(load('drops/' + edition))
  const search = createIndex(load(edition), loot)
  return (term: string) => search({ term, edition, group: '', page: 0 }).items[0]
}

test('Sulfuras uses the Eye from the same edition and keeps the selected weapon in share links', () => {
  for (const [edition, rate] of [['classic', 8.05], ['tbc', 6.67], ['mop', 3.15], ['retail', 3.70]] as const) {
    const find = catalog(edition)
    const hammer = find('17182')
    const eye = find('17204')
    assert.equal(itemKey(hammer), edition === 'retail' ? '17182' : edition + ':17182')
    assert.equal(requiredDrop(hammer)?.name, eye.name)
    const sources = sourcesFor(hammer)
    assert.deepEqual(sources, sourcesFor(eye))
    assert.equal(sources.length, 1)
    const [row] = sources
    assert.deepEqual([row.boss, row.instance, row.modes, row.rate, row.credit],
      ['Ragnaros', 'Molten Core', ['40-player'], rate, edition === 'classic' ? 'AtlasLoot' : 'Wowhead'])
    assert.equal(requiredDrop(find('17193')), undefined)
    assert.equal(requiredDrop(find('19019')), undefined)
  }
  assert.deepEqual(sourcesFor(catalog('titan')('17182')), [])
})

test('the Eye snapshot cannot leak to Firelands or overwrite an indexed rate', () => {
  const other = { key: 'other', boss: 'Ragnaros', instance: 'Firelands', modes: ['Heroic'] }
  const newer = { key: 'j1528', boss: 'Ragnaros', instance: 'Molten Core', modes: ['40-player'], rate: 4 }
  assert.deepEqual(dropEncounters('retail', '17182', { 17204: [other, newer] }), [other, newer])
})

test('all 72 Classic Era Tier 3 armor rewards use their own token, boss and rate, excluding direct rings', () => {
  const find = catalog('classic')
  const ids = new Set<string>()
  const tokens = new Set<string>()
  for (const start of [22416, 22424, 22436, 22464, 22476, 22488, 22496, 22504, 22512]) {
    for (let id = start; id < start + 8; id++) {
      const reward = find(String(id))
      const part = requiredDrop(reward)
      assert.ok(part, reward.name)
      const token = find(part.id)
      const slot = reward.name.replace(/ of Faith$/, '').split(' ').at(-1)
      assert.equal(part.name, 'Desecrated ' + slot)
      assert.equal(token.name, part.name)
      const sources = sourcesFor(reward)
      assert.deepEqual(sources, sourcesFor(token))
      assert.ok(sources.length && sources.every(row => row.instance === 'Naxxramas' && row.rate && row.credit === 'AtlasLoot'))
      ids.add(reward.id)
      tokens.add(part.id)
      assert.equal(requiredDrop({ edition: 'retail', id: reward.id }), undefined)
    }
  }
  assert.equal(ids.size, 72)
  assert.equal(tokens.size, 24)
  for (let id = 23059; id <= 23067; id++) {
    const ring = find(String(id))
    assert.equal(requiredDrop(ring), undefined)
    assert.equal(sourcesFor(ring)[0].boss, "Kel'Thuzad")
  }
})
