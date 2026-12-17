import assert from 'node:assert/strict'
import test from 'node:test'
import { characterFarm, characterPage, newRoster, rankCharacters } from '../src/characters'
import type { Entry, KillWeek } from '../src/history'
import { scheduleParams } from '../src/odds'
import { decodePlan, snapshot } from '../src/plans'
import { weekStart } from '../src/weekly'

const now = Date.UTC(2026, 11, 17)
const item = { id: '50818', name: 'Invincible', group: 'mount', quality: 4, icon: '', edition: 'retail' as const }
const source = { key: 'boss', boss: 'The Lich King', instance: 'Icecrown', modes: ['Heroic'], rate: 99 }
function farm(name: string, character: string, attempts: number, characters = 2, rate = 10, alreadyLogged = false) {
  const query = scheduleParams({ item: item.id, characters, runs: 2, weeks: 4, rate }, source.key)
  return decodePlan({
    name, ...snapshot(item, [source], query.toString()),
    obtained: { slot: 1, key: 'boss', character, boss: source.boss, detail: 'Icecrown', attempts, alreadyLogged, at: now },
  })!
}
function kill(character: string, slot: number, count: number, rate: number): Entry {
  return { slot, character, count, rate, key: 'boss', boss: source.boss, detail: 'Icecrown' }
}
function week(...entries: Entry[]): KillWeek {
  return { region: 'us', week: weekStart('us', now), entries }
}

test('corrected winner gets one of the recorded rolls, with its original rate and no extra attempt', () => {
  const roster = newRoster()
  const plan = farm('ICC', 'Leaf', 6, 2, 75, true)
  plan.saved.log = { id: 'log', archived: 1, before: { attempts: 4, logMiss: -1 },
    latest: week(kill('Former name', 1, 2, 5)) }
  const tally = characterFarm(plan)
  tally.read(week(kill('Former name', 1, 2, 10), kill('Thorn', 2, 2, 20)))
  tally.finish(roster)
  const { rows } = rankCharacters(roster)
  assert.deepEqual(rows.map(row => [row.name, row.attempts, row.items, row.expected]), [
    ['Leaf', 1n, 1, 0.05], ['Former name', 3n, 0, 0.25], ['Thorn', 2n, 0, 0.4],
  ])
  assert.equal(rows[0].score, 20)
})

test('expected drops add across rate changes, with one outside win at the personal rate', () => {
  const roster = newRoster()
  const tally = characterFarm(farm('First', 'Pine', 3, 2, 10))
  tally.read(week(kill('pine', 1, 1, 20), kill('Moss', 2, 1, 50)))
  tally.finish(roster)
  characterFarm(farm('Second', ' PINE ', 1, 1, 20)).finish(roster)
  const { rows } = rankCharacters(roster)
  assert.equal(rows.length, 2)
  assert.equal(rows[0].items, 2)
  assert.equal(rows[0].attempts, 3n)
  assert.equal(rows[0].expected, 0.5)
  assert.equal(rows[0].score, 4)
  assert.equal(rows[1].score, 0)
})

test('incomplete farms show counts and unassigned attempts but do not inflate luck', () => {
  const roster = newRoster()
  const tally = characterFarm(farm('Old route', 'Moonleaf', 38))
  tally.read(week(kill('Moonleaf', 1, 1, 10), kill('Stormvale', 2, 1, 10)))
  tally.finish(roster)
  characterFarm(farm('Bad rate', 'Moonleaf', 1, 1, 0)).finish(roster)
  characterFarm(farm('Solo', 'Pine', 40, 1, 1)).finish(roster)
  const { rows, leaders } = rankCharacters(roster)
  assert.equal(roster.estimated, 39n)
  assert.equal(roster.unassigned, 35n)
  assert.equal(roster.excluded, 2)
  assert.equal(leaders, 1)
  assert.deepEqual(rows.map(row => [row.name, row.items, row.attempts, row.score]), [
    ['Pine', 1, 40n, 2.5], ['Moonleaf', 2, 3n, null], ['Stormvale', 0, 1n, null],
  ])
})

test('legacy checklist slots fall back to the winner and unnamed characters stay plan-specific', () => {
  const roster = newRoster()
  for (const [name, winner] of [['ICC', 'Café'], ['Alt raid', 'Cafe\u0301']]) {
    const plan = farm(name, winner, 2, 2, 25, true)
    plan.saved.weekly = { names: {}, week: weekStart('eu', now), region: 'eu', counts: { '1:boss': 1, '2:boss': 1 } }
    characterFarm(plan).finish(roster)
  }
  assert.deepEqual(rankCharacters(roster).rows.map(r => [r.name, r.attempts, r.items]), [
    ['Café', 2n, 2], ['Character 2 · Alt raid', 1n, 0], ['Character 2 · ICC', 1n, 0],
  ])
})

test('correcting a total below recorded attempts keeps the evidence and reports the discrepancy', () => {
  const roster = newRoster()
  const tally = characterFarm(farm('Recount', 'Aria', 1, 2, 10, true))
  tally.read(week(kill('Aria', 1, 2, 50)))
  tally.finish(roster)
  assert.equal(roster.extra, 1n)
  assert.equal(rankCharacters(roster).rows[0].attempts, 2n)
  assert.equal(rankCharacters(roster).leaders, 0)
})

test('a corrected solo winner owns the remaining reported attempts when the old label has no kills left', () => {
  const roster = newRoster()
  const tally = characterFarm(farm('Name correction', 'Cedar', 40, 1, 1, true))
  tally.read(week(kill('Old name', 1, 1, 1)))
  tally.finish(roster)
  const { rows, estimated, unassigned } = rankCharacters(roster)
  assert.deepEqual(rows.map(row => [row.name, row.attempts, row.items, row.score]), [['Cedar', 40n, 1, 2.5]])
  assert.equal(estimated, 39n)
  assert.equal(unassigned, 0n)
})

test('a solo farm with several sources can attribute the count but cannot assume missing rates', () => {
  const roster = newRoster()
  const plan = farm('Mixed', 'Cedar', 24, 1)
  plan.schedule = { item: '50818', characters: 1, weeks: 4, kills: [
    { key: 'boss', rate: 10, runs: 1 }, { key: 'other', rate: 20, runs: 1 },
  ] }
  characterFarm(plan).finish(roster)
  const { rows, excluded, unassigned } = rankCharacters(roster)
  assert.equal(rows[0].attempts, 24n)
  assert.equal(rows[0].items, 1)
  assert.equal(rows[0].score, null)
  assert.equal(excluded, 1)
  assert.equal(unassigned, 0n)
})

test('the highest wins-to-expected ratio wins and ties survive pagination', () => {
  const roster = newRoster()
  for (let i = 0; i < 10; i++) characterFarm(farm('Farm ' + i, 'Winner ' + i, 2, 1, 1)).finish(roster)
  for (let i = 0; i < 3; i++) characterFarm(farm('More ' + i, 'Common', 1, 1, 50)).finish(roster)
  const ranking = rankCharacters(roster)
  const last = characterPage(ranking, 50)
  assert.equal(last.page, 1)
  assert.equal(last.leaders, 10)
  assert.equal(last.total, 11)
  assert.deepEqual(last.rows.map(r => [r.leader, r.items, r.score]), [[true, 1, 50], [true, 1, 50], [false, 3, 2]])
})
