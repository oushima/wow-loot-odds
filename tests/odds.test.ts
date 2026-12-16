import test from 'node:test'
import assert from 'node:assert/strict'
import { asDraft, chance, defaultPlan, fromLink, maxCount, mounts, parseCount, parseRate, percent, runsToReach, targets, units } from '../src/odds'

test('five 1% runs are independent, with a 4.90099501% chance across the plan', () => {
  assert.ok(Math.abs(chance(1, 5) - 0.0490099501) < 1e-14)
  assert.equal(chance(1, 1), 0.01)
  assert.equal(percent(1, 100), '63.40%')
  assert.equal(percent(1, 100, true), '36.60%')
})

test('the legacy 224-week cutoff was not a guaranteed drop', () => {
  assert.equal(percent(0.77, 4 * 224), '99.90%')
  assert.equal(percent(0.77, 4 * 224, true), '0.10%')
  assert.equal(percent(0.77, maxCount ** 2), '>99.99%')
  assert.equal(percent(0.77, maxCount ** 2, true), '<0.01%')
})

test('complements add up even on half-centesimal boundaries', () => {
  for (const [rate, hit, miss] of [[0.125, '0.13%', '99.87%'], [0.015, '0.02%', '99.98%']] as const) {
    assert.equal(percent(rate, 1), hit)
    assert.equal(percent(rate, 1, true), miss)
  }
})

test('exact boundaries and tiny probabilities', () => {
  assert.equal(chance(100, 0), 0)
  assert.equal(percent(0, 1000), '0%')
  assert.equal(percent(100, 1), '100%')
  assert.equal(percent(0, 1, true), '100%')
  assert.equal(percent(100, 1, true), '0%')
  assert.equal(percent(0.000001, 1), '<0.01%')
  assert.ok(Math.abs(chance(0.000001, 10) - 9.99999955e-8) < 1e-20)
  assert.equal(runsToReach(100, 99), 1)
  assert.equal(runsToReach(0, 50), Infinity)
  assert.equal(runsToReach(1, 100), Infinity)
})

test('first eligible run at each threshold, including 90% / 99%', () => {
  assert.equal(runsToReach(90, 99), 2)
  assert.equal(runsToReach(50, 75), 2)
  assert.equal(runsToReach(1, 50), 69)
  for (const rate of [0.000001, 0.1, 1, 5, 25, 50, 75, 90, 99.999999, ...mounts.map(m => m.rate)]) {
    for (const target of targets) {
      const n = runsToReach(rate, target)
      assert.ok(chance(rate, n) >= target / 100 - 1e-14)
      assert.ok(chance(rate, n - 1) < target / 100)
    }
  }
})

test('custom decimal input, no partial parses, integer attempts only', () => {
  for (const s of ['0.77', '0,77', '.77', ',77', ' 00.77 ']) assert.equal(parseRate(s), 0.77)
  for (const s of ['1.2.3', '1e2', '1%', '-', '', ' ', '.', '100.1', '0.0000001']) assert.equal(parseRate(s), null)
  for (const s of ['1.1', '1e3', '0', '-1', '100000', '']) assert.equal(parseCount(s), null)
  assert.equal(parseCount('02'), 2)
  assert.equal(units(1, 'run'), '1 run')
  assert.equal(units(0, 'week'), '0 weeks')
})

test('links round trip and reject invalid plans', () => {
  const params = new URLSearchParams(asDraft(defaultPlan))
  assert.deepEqual(fromLink('?' + params), defaultPlan)
  params.set('item', '../bad')
  assert.equal(fromLink(params.toString()), null)
  assert.equal(fromLink('?weeks=2'), null)
})
