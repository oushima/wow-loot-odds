import assert from 'node:assert/strict'
import test from 'node:test'
import { makeBackup, mergeBackup, parseBackup } from '../src/backup'
import { decodePlan, nameKey, PlanError, snapshot, type SavedPlan } from '../src/plans'
import { defaultPlan, scheduleParams } from '../src/odds'
import { sourcesFor } from '../src/sources'
import type { Item } from '../src/catalog'

const item: Item = { edition: 'retail', id: '49636', quality: 4, name: 'Reins of the Onyxian Drake', group: 'mount', icon: '' }
const choices = sourcesFor(item)
function farm(name: string, characters = 3) {
  const params = scheduleParams({ ...defaultPlan, item: item.id, characters, rate: 1.234567 }, choices[2].key)
  return { name, ...snapshot(item, choices, params.toString()) }
}
function library(...plans: SavedPlan[]) {
  return new Map(plans.map(plan => [nameKey(plan.name), plan]))
}

test('backups preserve every page, the last farm, difficulty choices and a personal rate', () => {
  const local = library(...Array.from({ length: 14 }, (_, i) => farm('Raid ' + i)))
  const data = parseBackup(JSON.stringify(makeBackup(local, 'raid 9')))
  const restored = mergeBackup(new Map(), data)
  assert.equal(restored.additions.size, local.size)
  assert.equal(restored.resume, 'Raid 9')
  const loaded = decodePlan(restored.additions.get('raid 9'))
  assert.deepEqual(loaded?.source?.modes, ['25-player Normal'])
  assert.equal(loaded?.saved.choices[0].pooled, true)
  assert.equal(loaded && 'rate' in loaded.schedule && loaded.schedule.rate, 1.234567)
  assert.equal(makeBackup(local).last, null)
  assert.equal(mergeBackup(local, data).duplicates, 14)
  assert.equal(mergeBackup(local, data).resume, undefined)
})

test('name collisions keep both farms without occupying another name in the file or multiplying on reimport', () => {
  const local = library(farm('Raid', 1), farm('Café'))
  const data = makeBackup(library(farm('RAID', 4), farm('RAID (2)', 8), farm('Cafe\u0301')), 'raid')
  const result = mergeBackup(local, data)
  assert.equal(result.renamed, 1)
  assert.equal(result.duplicates, 1)
  assert.equal(result.resume, undefined)
  assert.equal(decodePlan(local.get('raid'))?.schedule.characters, 1)
  assert.equal(decodePlan(result.additions.get('raid (2)'))?.schedule.characters, 8)
  assert.equal(decodePlan(result.additions.get('raid (3)'))?.schedule.characters, 4)
  const repeat = mergeBackup(new Map([...local, ...result.additions]), data)
  assert.equal(repeat.additions.size, 0)
  assert.equal(repeat.duplicates, 3)
})

test('a malformed or incompatible backup is rejected as a whole before the merge', () => {
  const data = makeBackup(library(farm('One'), farm('Two')))
  for (const text of ['{', 'null', '[]', '{}', JSON.stringify({ ...data, version: 2 }),
    JSON.stringify({ ...data, last: 'Unknown' }), JSON.stringify({ ...data, plans: [] })]) {
    assert.throws(() => parseBackup(text), PlanError)
  }
  const plan = data.plans[1]
  const row = plan.choices[0]
  for (const bad of [null, { ...plan, name: ' One ' }, { ...plan, choices: [] },
    { ...plan, query: plan.query + '&rate=1' }, { ...plan, item: { ...item, icon: 'invalid/path' } },
    { ...plan, item: { ...item, id: 'classic:49636' }, query: plan.query.replace('49636', 'classic%3A49636') },
    { ...plan, item: { ...item, edition: ['retail'] } }, { ...plan, item: { ...item, quality: {} } },
    { ...plan, choices: [...plan.choices, row] },
    ...[{ sample: [1] }, { sample: {} }, { rate: '1' }, { rate: 102 }, { modes: [null] }, { credit: 'unknown' }]
      .map(change => ({ ...plan, choices: [{ ...row, ...change }, ...plan.choices.slice(1)] }))]) {
    const text = JSON.stringify({ ...data, plans: [data.plans[0], bad] })
    assert.throws(() => parseBackup(text), /plan 2/)
  }
})

test('export skips damaged entries without attaching the last pointer to another plan', () => {
  const records = library(farm('Valid'))
  records.set('bad', farm('Mismatch'))
  const data = makeBackup(records, 'bad')
  assert.deepEqual(data.plans.map(row => row.name), ['Valid'])
  assert.equal(data.last, null)
  assert.throws(() => makeBackup(new Map()), PlanError)
})
