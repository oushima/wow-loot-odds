import assert from 'node:assert/strict'
import test from 'node:test'
import { scheduleParams } from '../src/odds'
import { nameKey, snapshot, type SavedPlan } from '../src/plans'
import { addCompleted, newStats, overview } from '../src/stats'

function drop(name: string, rate: number, attempts: number): SavedPlan {
  return {
    ...snapshot({ id: 'custom', name: 'Custom item', quality: 1, group: '', icon: '', edition: 'retail' }, [],
      scheduleParams({ item: 'custom', rate, weeks: 4, runs: 1, characters: 2 }).toString()),
    name,
    obtained: { slot: 1, character: 'Pine', key: 'manual', boss: 'Rare spawn', detail: 'Custom item',
      attempts, alreadyLogged: false, at: 1 },
  }
}

function collect(...plans: SavedPlan[]) {
  const result = newStats()
  for (const plan of plans) addCompleted(result, nameKey(plan.name), plan)
  return result
}
const first = { lucky: 0, unlucky: 0 }

test('ranking compares ratios rather than raw kill counts and includes repeat drops', () => {
  const stats = overview(collect(
    drop('Common', 25, 1), drop('Rare', 1, 2), drop('Longest', 1, 120), drop('Most unlucky', 50, 8),
    drop('Average', 10, 10),
  ), first)
  assert.equal(stats.items, 5)
  assert.equal(stats.attempts, 141n)
  assert.equal(stats.average, '28.2')
  assert.deepEqual(stats.counts, { lucky: 2, even: 1, unlucky: 2, invalid: 0 })
  assert.equal(stats.lucky?.name, 'Rare')
  assert.equal(stats.lucky?.difference, '98% fewer attempts')
  assert.equal(stats.unlucky?.name, 'Most unlucky')
  assert.equal(stats.unlucky?.difference, '300% more attempts')
})

test('real ties are browsable while close scores that round alike stay distinct', () => {
  const ties = collect(drop('A', 1, 50), drop('B', 0.5, 100), drop('C', 25, 6), drop('D', 50, 3))
  const second = overview(ties, { lucky: 1, unlucky: 1 })
  assert.equal(second.lucky?.name, 'B')
  assert.equal(second.unlucky?.name, 'D')
  assert.equal(second.lucky?.tied, 2)
  assert.equal(second.unlucky?.tied, 2)
  const close = overview(collect(drop('A', 0.000001, 2), drop('B', 0.000001, 1)), first)
  assert.equal(close.lucky?.name, 'B')
  assert.equal(close.lucky?.tied, 1)
  assert.equal(close.unlucky, null)
})

test('rate warnings still count as obtained but never imply a lucky or unlucky drop', () => {
  const stats = overview(collect(drop('Zero', 0, 3), drop('Impossible', 100, 2), drop('Even', 100, 1)), first)
  assert.equal(stats.attempts, 6n)
  assert.equal(stats.items, 3)
  assert.equal(stats.counts.invalid, 2)
  assert.equal(stats.counts.even, 1)
  assert.equal(stats.lucky, null)
  assert.equal(stats.unlucky, null)
})

test('totals use final reported attempts even beyond safe integer addition', () => {
  const max = Number.MAX_SAFE_INTEGER
  const stats = overview(collect(drop('First', 1, max), drop('Second', 1, 2)), first)
  assert.equal(stats.attempts, 9007199254740993n)
  assert.equal(stats.average, '4,503,599,627,370,496.5')
  assert.equal(stats.lucky?.name, 'Second')
})

test('empty or damaged collections show no fabricated winners', () => {
  const stats = newStats()
  const missing = drop('No win', 1, 1)
  delete missing.obtained
  addCompleted(stats, 'no win', missing)
  addCompleted(stats, 'wrong key', drop('Mismatch', 1, 1))
  const view = overview(stats, first)
  assert.equal(view.items, 0)
  assert.equal(view.attempts, 0n)
  assert.equal(view.average, '—')
  assert.equal(view.skipped, 2)
  assert.equal(view.lucky, null)
  assert.equal(view.unlucky, null)
})
