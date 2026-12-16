import assert from 'node:assert/strict'
import test from 'node:test'
import { defaultPlan, scheduleParams, type Combined } from '../src/odds'
import { decodePlan, hasPlanParams, nameKey, snapshot } from '../src/plans'
import type { Item } from '../src/catalog'
import type { Source } from '../src/sources'

const item: Item = { id: '19395', name: 'Rejuvenating Gem', group: '4', edition: 'classic', icon: 'gem', quality: 4 }
const choices: Source[] = [
  { key: 'first', boss: 'Firemaw', instance: 'Blackwing Lair', modes: ['40-player'], rate: 10.69 },
  { key: 'second', boss: 'Ebonroc', instance: 'Blackwing Lair', modes: ['40-player'], rate: 12.78 },
]
const schedule: Combined = { item: 'classic:19395', weeks: 4, characters: 2, kills: [
  { key: 'first', rate: 4.5, runs: 1 }, { key: 'second', rate: 8, runs: 2 },
] }

test('a saved multi-source farm is a detached copy with personal rates and per-character kills', () => {
  const sources = structuredClone(choices)
  const data = snapshot(item, sources, scheduleParams(schedule).toString())
  const saved = { name: 'Tuesday raid', ...data }
  sources[0].modes[0] = 'Changed'
  sources[1].rate = 3
  const loaded = decodePlan(saved)
  assert.deepEqual(loaded?.schedule, schedule)
  assert.deepEqual(loaded?.saved.choices, choices)
  assert.equal(loaded?.source, undefined)
  assert.doesNotMatch(saved.query, /Tuesday/)
})

test('single-source identity survives the same rate on different encounters', () => {
  for (const row of choices) {
    const params = scheduleParams({ ...defaultPlan, item: schedule.item, rate: 2.5 }, row.key)
    const result = decodePlan({ name: row.boss, ...snapshot(item, choices, params.toString()) })
    assert.deepEqual(result?.source, row)
    assert.equal(result && 'rate' in result.schedule && result.schedule.rate, 2.5)
  }
})

test('invalid saved records cannot attach the wrong item, missing bosses or rates', () => {
  const saved = { name: 'Raid', ...snapshot(item, choices, scheduleParams(schedule).toString()) }
  assert.equal(decodePlan(undefined), null)
  assert.equal(decodePlan({ ...saved, name: '  ' }), null)
  assert.equal(decodePlan({ ...saved, choices: choices.slice(1) }), null)
  assert.equal(decodePlan({ ...saved, item: { ...item, edition: 'retail' } }), null)
  assert.equal(decodePlan({ ...saved, query: 'item=custom&weeks=4' }), null)
  assert.equal(decodePlan({ ...saved, query: 'item=classic:19395&source=missing&weeks=4&rate=2&runs=2' }), null)
})

test('explicit shared plans take precedence, unrelated query parameters do not', () => {
  assert.ok(hasPlanParams('?item=50818'))
  assert.ok(hasPlanParams('?kill=bad'))
  assert.ok(!hasPlanParams('?utm_source=bookmark'))
  assert.equal(nameKey('  BLACKWING LAIR  '), nameKey('Blackwing Lair'))
})
