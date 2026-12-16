import assert from 'node:assert/strict'
import test from 'node:test'
import {
  defaultPlan, forecast, maxCount, periodsToReach, sameSchedule, scheduleFromLink, scheduleParams, targets, totalAttempts,
  weeklyChance, weeklyPercent, type Combined,
} from '../src/odds'
import { conflicts, matchSources, sourcesFor, type Source } from '../src/sources'
import type { Item } from '../src/catalog'

const bwl: Combined = {
  item: 'classic:19395', weeks: 10, characters: 1,
  kills: [
    { key: 'a-blackwing_lair-firemaw-n', rate: 10.69, runs: 1 },
    { key: 'a-blackwing_lair-ebonroc-n', rate: 12.78, runs: 1 },
    { key: 'a-blackwing_lair-flamegor-n', rate: 12.39, runs: 1 },
  ],
}

test('mixed-rate Blackwing Lair plan counts three eligible kills per clear', () => {
  const { attempts, logMiss } = forecast(bwl)
  assert.equal(attempts, 3)
  assert.equal(weeklyPercent(logMiss, 1), '31.76%')
  assert.equal(weeklyPercent(logMiss, 2), '53.43%')
  assert.equal(weeklyPercent(logMiss, 10), '97.81%')
  assert.equal(weeklyPercent(logMiss, 10, true), '2.19%')
  assert.deepEqual(targets.map(t => periodsToReach(logMiss, t)), [2, 4, 7, 13])
  for (const target of targets) {
    const n = periodsToReach(logMiss, target)
    assert.ok(weeklyChance(logMiss, n - 1) < target / 100)
    assert.ok(weeklyChance(logMiss, n) >= target / 100)
  }
})

test('different counts and zero rates combine without rounding intermediate odds', () => {
  const plan = { ...bwl, kills: [
    { key: 'a', rate: 10, runs: 2 },
    { key: 'b', rate: 20, runs: 1 },
    { key: 'c', rate: 0, runs: 3 },
  ] }
  const { logMiss, attempts } = forecast(plan)
  assert.equal(attempts, 6)
  assert.equal(weeklyPercent(logMiss, 1), '35.20%')
  assert.equal(weeklyPercent(logMiss, 2), '58.01%')
  assert.equal(weeklyPercent(logMiss, 0), '0%')
  assert.equal(weeklyPercent(logMiss, 99999), '>99.99%')
  assert.equal(weeklyPercent(logMiss, 99999, true), '<0.01%')
  assert.ok(Math.abs(weeklyChance(logMiss, 3) - (1 - 0.9 ** 6 * 0.8 ** 3)) < 1e-14)
  assert.equal(weeklyPercent(forecast({ ...plan, kills: [...plan.kills].reverse() }).logMiss, 1), '35.20%')
  const certain = forecast({ ...plan, kills: [...plan.kills, { key: 'd', rate: 100, runs: 1 }] })
  assert.equal(weeklyPercent(certain.logMiss, 1), '100%')
  assert.equal(weeklyChance(certain.logMiss, 0), 0)
  assert.equal(periodsToReach(certain.logMiss, 99), 1)
  assert.equal(periodsToReach(0, 50), Infinity)
})

test('shared plans keep each source and reject malformed or duplicate combinations as a unit', () => {
  assert.ok(sameSchedule(bwl, structuredClone(bwl)))
  assert.ok(sameSchedule(bwl, { ...bwl, kills: [...bwl.kills].reverse() }))
  const edited = structuredClone(bwl)
  edited.kills[0].runs = 2
  assert.equal(sameSchedule(bwl, edited), false)
  const params = scheduleParams(bwl)
  assert.deepEqual(scheduleFromLink('?' + params), bwl)
  for (const invalid of ['a-blackwing_lair-firemaw-n:10:1', 'c:1:0', 'c:1:2.5', 'c::2', 'c:101:1', 'c:1:2:3']) {
    const bad = new URLSearchParams(params)
    bad.append('kill', invalid)
    assert.equal(scheduleFromLink(bad.toString()), null)
  }
  assert.deepEqual(scheduleFromLink('?item=classic:19395&source=a-blackwing_lair-ebonroc-n&rate=7.5&runs=2&weeks=10'),
    { item: 'classic:19395', rate: 7.5, runs: 2, weeks: 10, characters: 1 })
})

test('characters scale eligible weekly attempts once without changing the saved route', () => {
  const duo = { ...bwl, characters: 2 }
  const { attempts, logMiss } = forecast(duo)
  assert.equal(attempts, 6)
  assert.equal(weeklyPercent(logMiss, 1), '53.43%')
  assert.equal(weeklyPercent(logMiss, 2), '78.31%')
  assert.deepEqual(targets.map(t => periodsToReach(logMiss, t)), [1, 2, 4, 7])
  assert.equal(sameSchedule(duo, bwl), false)
  assert.deepEqual(duo.kills.map(row => row.runs), [1, 1, 1])
  const encoded = scheduleParams(duo)
  assert.deepEqual(scheduleFromLink(encoded.toString()), duo)
  encoded.delete('characters')
  assert.deepEqual(scheduleFromLink(encoded.toString()), bwl)
  for (const value of ['0', '1.5', '-2', '', '100000']) {
    encoded.set('characters', value)
    assert.equal(scheduleFromLink(encoded.toString()), null)
    assert.equal(scheduleFromLink('?item=custom&rate=1&weeks=10&runs=2&characters=' + value), null)
  }
})

test('different weekly frequencies and single-source runs scale equally', () => {
  const plan = { ...bwl, characters: 3, kills: [
    { key: 'a', rate: 10, runs: 2 }, { key: 'b', rate: 20, runs: 1 },
  ] }
  const multi = forecast(plan)
  assert.equal(multi.attempts, 9)
  assert.ok(Math.abs(weeklyChance(multi.logMiss, 2) - (1 - 0.9 ** 12 * 0.8 ** 6)) < 1e-14)
  const single = forecast(defaultPlan)
  assert.equal(single.attempts, 5)
  assert.equal(weeklyPercent(single.logMiss, single.weeks), '78.69%')
  assert.equal(forecast({ ...defaultPlan, characters: 4, runs: 2 }).attempts, 8)
  assert.equal(sameSchedule(defaultPlan, { ...defaultPlan, characters: 1 }), false)
  assert.equal(totalAttempts(77 * maxCount ** 2, maxCount), 77n * BigInt(maxCount) ** 3n)
})

test('pooled rows and shared sizes are alternatives, distinct boss kills remain eligible', () => {
  const item: Item = { id: '49636', edition: 'retail', group: 'mount', quality: 4, icon: '', name: 'Drake' }
  const rows = sourcesFor(item)
  assert.ok(conflicts(rows[0], rows[1], 'retail'))
  assert.ok(conflicts(rows[1], rows[2], 'retail'))
  assert.equal(matchSources(rows, [rows[0].key, rows[1].key], 'retail'), null)
  assert.equal(matchSources(rows, ['bogus'], 'retail'), null)
  const normal: Source = { key: 'a', instance: 'The Steamvault', boss: 'Steamrigger', modes: ['Normal'] }
  const heroic = { ...normal, key: 'b', modes: ['Heroic'] }
  assert.equal(conflicts(normal, heroic, 'tbc'), false)
  assert.equal(matchSources([normal, heroic], ['a', 'b'], 'tbc')?.length, 2)
  assert.equal(conflicts(rows[0], { ...rows[1], boss: 'Another boss' }, 'retail'), false)
})
