import assert from 'node:assert/strict'
import test from 'node:test'
import { makeBackup, mergeBackup, parseBackup, restoreHistory } from '../src/backup'
import { characterFarm, newRoster, rankCharacters } from '../src/characters'
import { cumulative, logEdit } from '../src/history'
import { defaults, matchesRecipient } from '../src/obtained'
import { defaultPlan, scheduleParams } from '../src/odds'
import { decodePlan, snapshot, type LoadedPlan } from '../src/plans'
import { classOptions, fullName, profileKey, type Profile } from '../src/roster'
import { applyWeekly, currentWeekly, lineupWeekly, reconcileWeekly, validWeekly, weeklyTotal, weekStart, type WeeklyEdit } from '../src/weekly'

const one: Profile = { name: 'Moonleaf', realm: 'Silvermoon', className: 'Druid' }
const two: Profile = { name: 'Moonleaf', realm: 'Draenor', className: 'Mage' }
const now = Date.UTC(2026, 11, 17)
const week = weekStart('eu', now)
const tick = { kind: 'count', slot: 1, key: 'boss', value: 1, week } as const
const assign = (profile: Profile, slot = 1): WeeklyEdit => ({ kind: 'assign', profile, slot })
function farm() {
  const item = { id: '50818', name: 'Invincible', quality: 4, group: 'mount', edition: 'retail' as const, icon: '' }
  const sources = [{ key: 'boss', boss: 'The Lich King', instance: 'Icecrown', modes: ['25-player Heroic'] }]
  const query = scheduleParams({ ...defaultPlan, characters: 2 }, 'boss')
  return decodePlan({ name: 'Icecrown', ...snapshot(item, sources, query.toString()) })!
}
function edit(plan: LoadedPlan, change: WeeklyEdit) {
  const progress = applyWeekly(plan, 'eu', change, now)
  assert.ok(progress)
  logEdit(plan, progress, change, now)
  plan.saved.weekly = progress
}

test('roster identity combines name and realm, preserves accents, and covers all playable classes', () => {
  assert.equal(classOptions.length, 13)
  assert.equal(profileKey({ ...one, name: 'Café' }), profileKey({ ...one, name: 'CAFE\u0301' }))
  assert.notEqual(profileKey(one), profileKey(two))
  assert.equal(profileKey(one), profileKey({ ...one, name: 'MOONLEAF', realm: 'silvermoon' }))
})

test('assignment survives reset and updates, prevents duplicate slots, and keeps old name-only plans readable', () => {
  const plan = farm()
  edit(plan, { kind: 'name', slot: 1, name: one.name })
  edit(plan, tick)
  edit(plan, assign(one))
  assert.equal(plan.saved.log?.latest?.entries[0].character, fullName(one))
  assert.equal(plan.saved.weekly?.counts['1:boss'], 1)
  assert.equal(applyWeekly(plan, 'eu', assign(one, 2), now), null)
  edit(plan, assign(two, 2))
  const next = currentWeekly(plan.saved.weekly!, now + 604800000)
  assert.deepEqual(next.profiles, { 1: one, 2: two })
  assert.deepEqual(next.counts, {})
  plan.schedule.characters = 1
  assert.deepEqual(reconcileWeekly(next, plan, now).profiles, { 1: one })
  assert.equal(decodePlan(farm().saved)?.saved.weekly, undefined)
})

test('switching a slot does not merge or undo someone else’s same-boss kills', () => {
  const plan = farm()
  edit(plan, assign(one))
  edit(plan, tick)
  edit(plan, assign(two))
  assert.deepEqual(plan.saved.weekly?.counts, {})
  edit(plan, tick)
  assert.equal(plan.saved.log?.latest?.entries.length, 2)
  edit(plan, assign(one))
  assert.equal(plan.saved.weekly?.counts['1:boss'], 1)
  edit(plan, { ...tick, value: 0 })
  assert.equal(plan.saved.log?.latest?.entries[0].character, fullName(two))
  edit(plan, { kind: 'assign', slot: 1 })
  edit(plan, assign(two))
  assert.equal(plan.saved.weekly?.counts['1:boss'], 1)
  assert.equal(cumulative(plan.saved.log).attempts, 1)
})

test('realm-specific assignments and winner snapshots outlive roster removal and backup restore', () => {
  const plan = farm()
  edit(plan, assign(one))
  edit(plan, tick)
  edit(plan, assign(two))
  edit(plan, tick)
  plan.saved.obtained = { character: fullName(one), profile: one, slot: 1, key: 'boss', attempts: 2,
    alreadyLogged: true, at: now, boss: 'The Lich King', detail: 'Icecrown' }
  const backup = makeBackup(new Map([['icecrown', plan.saved]]), undefined, undefined, [two])
  const file = parseBackup(JSON.stringify(backup))
  assert.deepEqual(file.roster, [two])
  const { plan: restored } = restoreHistory(file.plans[0])
  assert.deepEqual(restored.obtained?.profile, one)
  assert.deepEqual(restored.weekly?.profiles, { 1: two })
  const stats = newRoster()
  characterFarm(decodePlan(restored)!).finish(stats)
  assert.deepEqual(rankCharacters(stats).rows.map(r => [r.name, r.attempts, r.items]),
    [[fullName(one), 1n, 1], [fullName(two), 1n, 0]])
  const invalid = { ...file, roster: [{ ...one, className: 'unknown' }] }
  assert.throws(() => parseBackup(JSON.stringify(invalid)))
  file.plans[0].history![0].entries[0].profile = two
  assert.throws(() => parseBackup(JSON.stringify(file)))
})

test('roster-only backups round trip and reject duplicated names on the same realm', () => {
  const file = makeBackup(new Map(), undefined, undefined, [one, two])
  assert.deepEqual(parseBackup(JSON.stringify(file)), file)
  file.roster!.push({ ...one, name: one.name.toLowerCase() })
  assert.throws(() => parseBackup(JSON.stringify(file)), /Duplicate character/)
})

test('a fresh lineup needs no guessed reset region, survives backup and rejects pre-region kills', () => {
  const plan = farm()
  const first = lineupWeekly(plan, [one, two], undefined, now)
  assert.equal(first.region, undefined)
  assert.ok(validWeekly(first, plan))
  assert.equal(validWeekly({ ...first, counts: { '1:boss': 1 } }, plan), false)
  assert.equal(validWeekly(lineupWeekly(plan, [one, one], undefined, now), plan), false)
  plan.saved.weekly = first
  const backup = parseBackup(JSON.stringify(makeBackup(new Map([['icecrown', plan.saved]]))))
  assert.deepEqual(backup.plans[0].weekly?.profiles, { 1: one, 2: two })
  edit(plan, { kind: 'region', region: 'eu' })
  edit(plan, tick)
  assert.equal(plan.saved.weekly?.names[1], fullName(one))
  assert.equal(mergeBackup(new Map([['icecrown', plan.saved]]), backup).duplicates, 1)
  plan.saved.weekly = lineupWeekly(plan, [two, one], plan.saved.weekly, now)
  assert.equal(mergeBackup(new Map([['icecrown', plan.saved]]), backup).renamed, 1)
})

test('lineup reorder keeps each realm’s kills, undo, returning characters and winning roll together', () => {
  const plan = farm()
  const third: Profile = { name: 'Ivy', realm: 'Silvermoon', className: 'Warrior' }
  const fourth: Profile = { name: 'Stormvale', realm: 'Argent Dawn', className: 'Paladin' }
  const choose = (...members: Profile[]) => {
    plan.schedule.characters = members.length
    plan.saved.weekly = lineupWeekly(plan, members, plan.saved.weekly, now)
  }
  choose(third, one, two)
  edit(plan, tick)
  edit(plan, { ...tick, slot: 2 })
  edit(plan, { ...tick, slot: 3 })
  choose(one, two, fourth)
  assert.deepEqual(plan.saved.weekly?.counts, { '1:boss': 1, '2:boss': 1 })
  assert.equal(weeklyTotal(plan, now).done, 2)
  assert.equal(defaults(plan).slot, 2)
  edit(plan, { ...tick, slot: 2, value: 0 })
  assert.deepEqual(plan.saved.log?.latest?.entries.map(e => e.character), [fullName(third), fullName(one)])
  choose(one, third)
  assert.deepEqual(plan.saved.weekly?.counts, { '1:boss': 1, '2:boss': 1 })
  choose(one)
  assert.equal(cumulative(plan.saved.log).attempts, 2)
  assert.equal(weeklyTotal(plan, now).done, 1)
  plan.saved.obtained = { character: fullName(one), profile: one, slot: 1, key: 'boss', attempts: 2,
    alreadyLogged: true, at: now, boss: 'The Lich King', detail: 'Icecrown' }
  const stats = newRoster()
  characterFarm(plan).finish(stats)
  assert.deepEqual(rankCharacters(stats).rows.map(r => [r.name, r.attempts, r.items]),
    [[fullName(one), 1n, 1], [fullName(third), 1n, 0]])
})

test('a later reset preserves old slots and never gives a new member an anonymous kill', () => {
  const plan = farm()
  edit(plan, tick)
  edit(plan, assign(one, 2))
  edit(plan, { ...tick, slot: 2 })
  const saved = structuredClone(plan.saved.log)
  plan.saved.weekly = lineupWeekly(plan, [one, two], plan.saved.weekly, now + 604800000)
  assert.deepEqual(plan.saved.log, saved)
  assert.equal(weeklyTotal(plan, now + 604800000).done, 0)
  assert.equal(defaults(plan).slot, 1)
  assert.equal(matchesRecipient(saved!.latest!.entries[0], 1, one), false)
  assert.equal(matchesRecipient(saved!.latest!.entries[1], 1, one), true)
  plan.saved.obtained = { character: fullName(one), profile: one, slot: 1, key: 'boss', attempts: 2,
    alreadyLogged: true, at: now, boss: 'The Lich King', detail: 'Icecrown' }
  const stats = newRoster()
  characterFarm(plan).finish(stats)
  assert.deepEqual(rankCharacters(stats).rows.map(r => [r.name, r.attempts, r.items]),
    [[fullName(one), 1n, 1], ['Character 1 · Icecrown', 1n, 0]])
})
