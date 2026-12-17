import assert from 'node:assert/strict'
import test from 'node:test'
import { makeBackup, mergeBackup, parseBackup, restoreHistory } from '../src/backup'
import { cumulative, logEdit, seedHistory, type ArchivedWeek } from '../src/history'
import { scheduleParams } from '../src/odds'
import { decodePlan, snapshot, type LoadedPlan } from '../src/plans'
import { applyWeekly, reconcileWeekly, weekStart, type WeeklyEdit } from '../src/weekly'

const start = Date.UTC(2026, 11, 16, 5)
const week = 604800000
function farm(rate = 10, runs = 4) {
  const item = { id: '50818', name: 'Invincible', group: 'mount', quality: 4, icon: '', edition: 'retail' as const }
  const boss = { key: 'j1636', boss: 'The Lich King', instance: 'Icecrown Citadel', modes: ['25-player Heroic'], rate: 0.77 }
  const query = scheduleParams({ item: item.id, characters: 2, weeks: 4, runs, rate }, boss.key).toString()
  return decodePlan({ name: 'ICC', ...snapshot(item, [boss], query) })!
}

function apply(plan: LoadedPlan, edit: WeeklyEdit, now = start) {
  const progress = applyWeekly(plan, plan.saved.weekly?.region ?? 'eu', edit, now)!
  const closed = logEdit(plan, progress, edit, now)
  plan.saved.weekly = progress
  return closed
}

function set(plan: LoadedPlan, value: number, now = start, slot = 1) {
  return apply(plan, { kind: 'count', slot, key: 'j1636', value,
    week: weekStart(plan.saved.weekly?.region ?? 'eu', now) }, now)
}

test('rate edits apply to later kills and undo removes the newest rate first', () => {
  const plan = farm()
  set(plan, 2)
  assert.ok('rate' in plan.schedule)
  plan.schedule.rate = 20
  set(plan, 3)
  assert.deepEqual(cumulative(plan.saved.log), { attempts: 3, chance: '35.20%' })
  assert.deepEqual(plan.saved.log?.latest?.entries.map(row => row.rate), [10, 20])
  set(plan, 2)
  assert.deepEqual(cumulative(plan.saved.log), { attempts: 2, chance: '19.00%' })
  plan.schedule.rate = 100
  set(plan, 4)
  assert.equal(cumulative(plan.saved.log).chance, '100%')
  set(plan, 1)
  assert.equal(cumulative(plan.saved.log).chance, '10.00%')
  set(plan, 0)
  assert.deepEqual(cumulative(plan.saved.log), { attempts: 0, chance: '0%' })
})

test('only actual changes count, including repeat steps at a cap and checks on other characters', () => {
  const plan = farm(0, 2)
  const step = { kind: 'step', slot: 1, key: 'j1636', week: weekStart('eu', start), delta: 1 } as const
  for (let i = 0; i < 3; i++) apply(plan, step)
  apply(plan, { ...step, delta: -1 })
  set(plan, 1, start, 2)
  apply(plan, { kind: 'name', slot: 2, name: 'Moonleaf' })
  apply(plan, { kind: 'region', region: 'us' })
  assert.deepEqual(cumulative(plan.saved.log), { attempts: 2, chance: '0%' })
  assert.equal(plan.saved.log?.latest?.entries[1].character, 'Moonleaf')
  assert.equal(plan.saved.log?.archived, 0)
  set(plan, 0, start, 2)
  assert.equal(cumulative(plan.saved.log).attempts, 1)
})

test('idle weeks add no attempts, and old checklist counts are recovered exactly once', () => {
  const plan = farm()
  plan.saved.weekly = { names: { 1: 'Thorn' }, counts: { '1:j1636': 3 }, region: 'eu', week: weekStart('eu', start) }
  seedHistory(plan)
  seedHistory(plan)
  const smaller = farm(50, 1)
  smaller.saved.log = plan.saved.log
  smaller.saved.weekly = reconcileWeekly(plan.saved.weekly, smaller, start)
  assert.equal(smaller.saved.weekly.counts['1:j1636'], 1)
  assert.deepEqual(cumulative(smaller.saved.log), { attempts: 3, chance: '27.10%' })
  const closed = set(smaller, 1, start + week * 4)
  assert.equal(closed?.entries[0].character, 'Thorn')
  assert.equal(closed?.entries[0].rate, 10)
  assert.equal(smaller.saved.log?.archived, 1)
  assert.deepEqual(cumulative(smaller.saved.log), { attempts: 4, chance: '63.55%' })
  set(smaller, 0, start + week * 4)
  assert.deepEqual(cumulative(smaller.saved.log), { attempts: 3, chance: '27.10%' })
})

test('backup history restores precise totals, rejects invalid rows and ignores forged totals', () => {
  const plan = farm(0.125)
  const past: ArchivedWeek[] = []
  for (let i = 0; i < 9; i++) {
    const row = set(plan, 1, start + week * i)
    if (row) past.push(row)
  }
  const log = plan.saved.log!
  const backup = makeBackup(new Map([['icc', plan.saved]]), 'icc', new Map([[log.id, past]]))
  const json = JSON.stringify(backup)
  assert.doesNotMatch(json, /logMiss|through|archived/)
  const tampered = JSON.parse(json)
  tampered.plans[0].history[0].through = { attempts: 500, logMiss: -10 }
  const parsed = parseBackup(JSON.stringify(tampered))
  const restored = restoreHistory(parsed.plans[0])
  assert.equal(restored.weeks.length, 8)
  assert.notEqual(restored.plan.log?.id, log.id)
  assert.deepEqual(cumulative(restored.plan.log), { attempts: 9, chance: '1.12%' })
  assert.equal(mergeBackup(new Map([['icc', plan.saved]]), parsed).duplicates, 1)
  for (const change of [{ count: 0 }, { count: 1.5 }, { slot: -1 }, { rate: 101 }, { boss: null }]) {
    const invalid = JSON.parse(json)
    Object.assign(invalid.plans[0].history[1].entries[0], change)
    assert.throws(() => parseBackup(JSON.stringify(invalid)), /Invalid kill history/)
  }
  const old = farm(10)
  old.saved.weekly = { names: {}, counts: { '1:j1636': 2 }, week: weekStart('eu', start - 52 * week), region: 'eu' }
  const legacy = parseBackup(JSON.stringify({ ...backup, plans: [old.saved] }))
  assert.equal(cumulative(restoreHistory(legacy.plans[0]).plan.log).attempts, 2)
})
