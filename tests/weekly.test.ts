import assert from 'node:assert/strict'
import test from 'node:test'
import { makeBackup, mergeBackup, parseBackup } from '../src/backup'
import { decodePlan, snapshot, type LoadedPlan, type SavedPlan } from '../src/plans'
import { scheduleParams } from '../src/odds'
import { applyWeekly, currentWeekly, nextReset, reconcileWeekly, weekStart, weeklyTotal, type Region } from '../src/weekly'

const times: [Region, string, string][] = [
  ['us', '2026-12-15T15:00Z', '2026-07-14T15:00Z'],
  ['eu', '2026-12-16T04:00Z', '2026-07-15T04:00Z'],
  ['kr', '2026-12-16T23:00Z', '2026-07-15T23:00Z'],
  ['tw', '2026-12-16T23:00Z', '2026-07-15T23:00Z'],
  ['cn', '2026-12-16T23:00Z', '2026-07-15T23:00Z'],
]
for (const [region, winter, summer] of times) {
  test(region + ' reset is exact in winter and summer across local clock changes', () => {
    for (const date of [winter, summer]) {
      const t = Date.parse(date)
      assert.equal(nextReset(region, t - 1), t)
      assert.equal(weekStart(region, t), t)
      assert.equal(nextReset(region, t), t + 604800000)
      assert.equal(weekStart(region, t + 604799999), t)
    }
  })
}

function sample(): SavedPlan {
  const item = { id: '27794', edition: 'tbc' as const, name: 'Test item', quality: 3, icon: '', group: '4' }
  const choices = ['Normal', 'Heroic'].map(mode =>
    ({ key: mode, boss: 'Test boss', instance: 'The Steamvault', modes: [mode] }))
  const query = scheduleParams({ item: 'tbc:27794', characters: 2, weeks: 8, kills: [
    { key: 'Normal', runs: 4, rate: 10 }, { key: 'Heroic', runs: 1, rate: 20 },
  ] }).toString()
  return { name: 'Farm', ...snapshot(item, choices, query) }
}

function checked(now: number): LoadedPlan {
  const plan = decodePlan(sample())!
  plan.saved.weekly = { names: { 1: 'Thorn', 2: 'Mist' }, region: 'eu', week: weekStart('eu', now),
    counts: { '1:Normal': 3, '1:Heroic': 1, '2:Normal': 2 } }
  return plan
}

test('expired checks clear while names persist and a late edit cannot count toward a new week', () => {
  const t = Date.parse('2026-12-16T04:00Z')
  const plan = checked(t - 1)
  assert.deepEqual(weeklyTotal(plan, t - 1), { done: 6, total: 10 })
  assert.deepEqual(weeklyTotal(plan, t), { done: 0, total: 10 })
  assert.deepEqual(currentWeekly(plan.saved.weekly!, t).names, { 1: 'Thorn', 2: 'Mist' })
  const check = { kind: 'count' as const, slot: 1, key: 'Heroic', value: 1, week: weekStart('eu', t - 1) }
  assert.equal(applyWeekly(plan, 'eu', check, t), null)
  assert.equal(applyWeekly(plan, 'us', check, t - 1), null)
  assert.deepEqual(applyWeekly(plan, 'eu', { ...check, week: t }, t)?.counts, { '1:Heroic': 1 })
})

test('changing order, difficulty, character counts and run targets keeps only matching kills', () => {
  const now = Date.now()
  const plan = checked(now)
  const before = plan.saved.weekly!
  assert.ok('kills' in plan.schedule)
  plan.schedule.kills.reverse()
  assert.deepEqual(reconcileWeekly(before, plan, now), before)
  const updated = decodePlan({ ...sample(), query: scheduleParams({
    item: 'tbc:27794', weeks: 3, characters: 1, runs: 2, rate: 7.5,
  }, 'Normal').toString() })!
  assert.deepEqual(reconcileWeekly(before, updated, now),
    { region: 'eu', week: before.week, names: { 1: 'Thorn' }, counts: { '1:Normal': 2 } })
})

test('backups preserve current checks, reject invalid counts and never revive old kills', () => {
  const now = Date.now()
  const plan = checked(now)
  const file = makeBackup(new Map([['farm', plan.saved]]), 'farm')
  const copy = parseBackup(JSON.stringify(file))
  const progress = copy.plans[0].weekly!
  assert.deepEqual(progress, plan.saved.weekly)
  assert.equal(mergeBackup(new Map([['farm', sample()]]), copy).duplicates, 1)
  for (const change of [{ region: 'x' }, { week: -1 }, { names: { 3: 'Extra' } },
    { counts: { '1:Heroic': 3 } }, { counts: { '1:Wrong': 1 } }, { counts: { '1:Normal': -1 } }]) {
    const bad = { ...file, plans: [{ ...plan.saved, weekly: { ...progress, ...change } }] }
    assert.throws(() => parseBackup(JSON.stringify(bad)), /plan 1/)
  }
  progress.week -= 604800000
  assert.deepEqual(parseBackup(JSON.stringify(copy)).plans[0].weekly?.counts, {})
  assert.equal(decodePlan(sample())?.saved.weekly, undefined)
})
