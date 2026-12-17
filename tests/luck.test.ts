import assert from 'node:assert/strict'
import test from 'node:test'
import { compareLuck, expectedAttempts } from '../src/luck'
import { defaultPlan, scheduleParams, type Combined } from '../src/odds'
import { outcomeStats } from '../src/obtained'
import { decodePlan, snapshot } from '../src/plans'
import { weekStart } from '../src/weekly'

function rotation(...rows: [number, number][]): Combined {
  return { item: '19395', characters: 2, weeks: 4,
    kills: rows.map(([rate, runs], index) => ({ key: 'boss' + index, rate, runs })) }
}

function completed(attempts: number, route = rotation([10, 2], [20, 1])) {
  const item = { id: '19395', edition: 'retail' as const, name: 'Test item', icon: '', quality: 4, group: '4' }
  const sources = route.kills.map(({ key }) => ({ key, boss: key, instance: 'Raid', modes: ['Normal'], rate: 50 }))
  const plan = decodePlan({ name: 'Farm', ...snapshot(item, sources, scheduleParams(route).toString()) })!
  plan.saved.obtained = { attempts, character: 'Pine', slot: 1, boss: 'boss0', key: 'boss0',
    detail: 'Raid', alreadyLogged: false, at: 1 }
  return plan
}

function near(value: number, expected: number) {
  assert.ok(Math.abs(value - expected) < 1e-10 * Math.max(1, expected), value + ' differs from ' + expected)
}

test('one rate uses the mean including the winning roll, independent of characters or weeks', () => {
  near(expectedAttempts(defaultPlan), 100 / 0.77)
  for (const rate of [0.000001, 1, 2.5, 37, 98, 100]) {
    near(expectedAttempts({ ...defaultPlan, rate, weeks: 1, runs: 99999, characters: 99999 }), 100 / rate)
    near(expectedAttempts(rotation([rate, 3], [rate, 8])), 100 / rate)
  }
  assert.equal(expectedAttempts({ ...defaultPlan, rate: 0 }), Infinity)
})

test('mixed rates respect order and repeat counts without truncating at the forecast horizon', () => {
  near(expectedAttempts(rotation([10, 1], [20, 1])), 1.9 / 0.28)
  near(expectedAttempts(rotation([20, 1], [10, 1])), 1.8 / 0.28)
  near(expectedAttempts(rotation([10, 2], [20, 1])), 2.71 / 0.352)
  near(expectedAttempts(rotation([10.69, 1], [12.78, 1], [12.39, 1])), 8.414576544262239)
  near(expectedAttempts({ ...rotation([10, 2], [20, 1]), characters: 99999, weeks: 99999 }), 2.71 / 0.352)
  near(expectedAttempts(rotation([0, 99999], [0.000001, 1])), 1e13)
})

test('zero and guaranteed rolls use their exact positions, and invalid results are flagged', () => {
  near(expectedAttempts(rotation([0, 1], [50, 1])), 4)
  near(expectedAttempts(rotation([50, 1], [0, 1])), 3)
  near(expectedAttempts(rotation([10, 1], [100, 4], [50, 2])), 1.9)
  assert.equal(expectedAttempts(rotation([0, 4], [0, 1])), Infinity)
  for (const route of [rotation([0, 1], [0, 1]), rotation([0, 1], [50, 1]), rotation([10, 1], [100, 1])]) {
    const result = compareLuck(completed(3, route))
    assert.equal(result?.tone, 'invalid')
    assert.doesNotMatch(JSON.stringify(result), /Infinity|NaN/)
  }
  assert.equal(compareLuck(completed(1, rotation([100, 1], [20, 1])))?.tone, 'even')
})

test('the comparison uses the reported attempt, saved overrides and unrounded mean', () => {
  const plan = completed(43)
  assert.deepEqual(compareLuck(plan), { actual: '43', expected: '7.7', tone: 'unlucky',
    label: 'Unlucky', difference: '458.5% more attempts' })
  plan.saved.weekly = { week: weekStart('eu', Date.now()), region: 'eu', names: {}, counts: { '1:boss0': 1 } }
  assert.deepEqual(outcomeStats(plan), { attempts: 2, chance: '19.00%' })
  assert.equal(compareLuck(plan)?.actual, '43')
  plan.saved.obtained!.alreadyLogged = true
  assert.deepEqual(outcomeStats(plan), { attempts: 1, chance: '10.00%' })
  assert.equal(compareLuck(plan)?.actual, '43')
  plan.saved.obtained!.attempts = 2
  assert.equal(compareLuck(plan)?.difference, '74% fewer attempts')
  delete plan.saved.obtained
  assert.equal(compareLuck(plan), null)
})

test('one percent gives a neutral comparison at 100 and sensible labels on both sides', () => {
  const plan = completed(100)
  plan.schedule = { ...defaultPlan, rate: 1 }
  assert.equal(compareLuck(plan)?.label, 'As expected')
  plan.saved.obtained!.attempts = 40
  assert.equal(compareLuck(plan)?.difference, '60% fewer attempts')
  plan.saved.obtained!.attempts = 150
  assert.equal(compareLuck(plan)?.difference, '50% more attempts')
  plan.schedule.rate = 0.000001
  assert.equal(compareLuck(plan)?.difference, '>99.9% fewer attempts')
  plan.saved.obtained!.attempts = 99999999
  assert.equal(compareLuck(plan)?.difference, '<0.1% fewer attempts')
})
