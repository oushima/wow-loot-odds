import assert from 'node:assert/strict'
import test from 'node:test'
import { makeBackup, mergeBackup, parseBackup, restoreHistory } from '../src/backup'
import { logEdit } from '../src/history'
import { attemptInput, defaults, outcomeStats, type Obtained } from '../src/obtained'
import { scheduleParams } from '../src/odds'
import { decodePlan, snapshot } from '../src/plans'
import { applyWeekly, weekStart } from '../src/weekly'

const now = Date.UTC(2026, 11, 17)
const item = { id: '19395', edition: 'classic' as const, name: 'Rejuvenating Gem', icon: 'gem', quality: 4, group: '4' }
const choices = ['Firemaw', 'Ebonroc'].map(boss => ({ key: boss, boss, instance: 'Blackwing Lair', modes: ['40-player'], rate: 50 }))
const query = scheduleParams({ item: 'classic:19395', characters: 2, weeks: 4, kills: [
  { key: 'Firemaw', rate: 10, runs: 2 }, { key: 'Ebonroc', rate: 20, runs: 1 },
] }).toString()
const farm = () => decodePlan({ name: 'Raid', ...snapshot(item, choices, query) })!
const drop: Obtained = {
  slot: 1, character: 'Leaf', key: 'Firemaw', boss: 'Firemaw', detail: 'Blackwing Lair — 40-player',
  attempts: 43, alreadyLogged: false, at: now,
}

test('latest-kill suggestion follows A, B, A even when repeated kills share a row', () => {
  const plan = farm()
  for (const slot of [1, 2, 1]) {
    const edit = { kind: 'step' as const, delta: 1 as const, slot, key: slot === 1 ? 'Firemaw' : 'Ebonroc', week: weekStart('eu', now) }
    const next = applyWeekly(plan, 'eu', edit, now)!
    logEdit(plan, next, edit, now)
    plan.saved.weekly = next
  }
  assert.deepEqual(defaults(plan), { slot: 1, key: 'Firemaw', logged: 3 })
  assert.equal(plan.saved.log?.latest?.entries.length, 2)
  plan.saved.obtained = { ...drop, alreadyLogged: true }
  assert.deepEqual(outcomeStats(plan), { attempts: 3, chance: '35.20%' })
  plan.saved.obtained.alreadyLogged = false
  assert.deepEqual(outcomeStats(plan), { attempts: 4, chance: '41.68%' })
  assert.equal(defaults(plan).logged, 3)
})

test('a first win uses the personal rate once, without inventing rolls for an entered lifetime total', () => {
  const plan = farm()
  plan.saved.obtained = drop
  assert.deepEqual(outcomeStats(plan), { attempts: 1, chance: '10.00%' })
  for (const input of ['0', '-1', '1.2', '', '1e5', 'Infinity', '9007199254740992']) assert.equal(attemptInput(input), null)
  assert.equal(attemptInput('123456'), 123456)
})

test('completed backups keep the win separate from an active farm and never auto-resume it', () => {
  const saved = { ...farm().saved, obtained: drop }
  const file = makeBackup(new Map([['raid', saved]]), 'raid')
  assert.equal(file.last, null)
  const data = parseBackup(JSON.stringify(file))
  const restored = restoreHistory(data.plans[0]).plan
  assert.deepEqual(restored.obtained, drop)
  assert.equal(mergeBackup(new Map([['raid', restored]]), data).duplicates, 1)
  const clash = mergeBackup(new Map([['raid', farm().saved]]), data)
  assert.equal(clash.additions.get('raid (2)')?.obtained?.character, 'Leaf')
  assert.throws(() => parseBackup(JSON.stringify({ ...file, last: 'Raid' })))
  for (const change of [{ character: '' }, { slot: 3 }, { key: 'missing' }, { boss: 'mismatch' }, { at: -1 },
    { attempts: 0 }, { attempts: 3.2 }, { alreadyLogged: true }]) {
    assert.throws(() => parseBackup(JSON.stringify({ ...file, plans: [{ ...saved, obtained: { ...drop, ...change } }] })))
  }
})
