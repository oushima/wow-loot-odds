import type { LoadedPlan } from './plans'
import { legacyWeek, type KillWeek } from './history'
import { measureLuck } from './luck'
import { matchesRecipient } from './obtained'
import { normalizeName as normalize, type Profile } from './roster'

type Rolls = { name: string, attempts: bigint, expected: number, profile?: Profile }
type Character = Rolls & { items: number, ratedItems: number, ratedAttempts: bigint }
export function newRoster() {
  return {
    characters: new Map<string, Character>(), unassigned: 0n, extra: 0n, estimated: 0n,
    excluded: 0, skipped: 0,
  }
}
type Roster = ReturnType<typeof newRoster>

// Collect a single completed plan, oldest week first. Archive totals and
// weekly counters overlap with the individual entries and must not be added.
export function characterFarm(plan: LoadedPlan) {
  const { saved, schedule } = plan
  const win = saved.obtained!
  const people = new Map<string, Rolls>()
  let tracked = 0n
  let winningRoll: { person: Rolls, rate: number } | undefined

  function person(slot: number, label: string, profile?: Profile) {
    const placeholder = 'Character ' + slot
    let name = label.trim()
    if (normalize(name) === normalize(placeholder) && !saved.weekly?.profiles?.[slot]) {
      name = (slot === win.slot ? win.character : saved.weekly?.names[slot])?.trim() || placeholder
    }
    const unnamed = normalize(name) === normalize(placeholder)
    const key = unnamed ? 'slot:' + slot + ':' + saved.name : 'name:' + normalize(name)
    let row = people.get(key)
    if (!row) {
      row = { name: unnamed ? placeholder + ' · ' + saved.name : name, attempts: 0n, expected: 0 }
      people.set(key, row)
    }
    if (profile) row.profile = profile
    return row
  }

  function add(row: Rolls, attempts: number, rate: number) {
    row.attempts += BigInt(attempts)
    row.expected += attempts * (rate / 100)
    tracked += BigInt(attempts)
  }

  function read(week: KillWeek) {
    for (const entry of week.entries) {
      const row = person(entry.slot, entry.character, entry.profile)
      if (win.alreadyLogged && win.key === entry.key && matchesRecipient(entry, win.slot, win.profile)) {
        // KEEP: hold one matching roll for the confirmed recipient. Earlier
        // attempts stay with their recorded names. See the corrected-winner test.
        if (winningRoll) add(winningRoll.person, 1, winningRoll.rate)
        winningRoll = { person: row, rate: entry.rate }
        add(row, entry.count - 1, entry.rate)
      } else add(row, entry.count, entry.rate)
    }
  }

  function finish(roster: Roster) {
    const latest = saved.log ? saved.log.latest : legacyWeek(plan)
    if (latest) read(latest)
    const winner = person(win.slot, win.character, win.profile)
    const rate = win.alreadyLogged ? winningRoll?.rate
      : 'kills' in schedule ? schedule.kills.find(row => row.key === win.key)?.rate : schedule.rate
    if (rate !== undefined) add(winner, 1, rate)

    const reported = BigInt(win.attempts)
    const gap = reported - tracked
    // KEEP: correcting the winning name may leave an empty old row. Only
    // actual attempts establish other participants. See the corrected solo test.
    if (gap > 0n && schedule.characters === 1 && winner.attempts === tracked) {
      // The character is known. A mixed route does not tell which bosses
      // supplied the untracked rolls, so never guess their rates.
      if ('rate' in schedule) {
        add(winner, Number(gap), schedule.rate)
        roster.estimated += gap
      } else winner.attempts += gap
    } else if (gap > 0n) roster.unassigned += gap
    else if (gap < 0n) roster.extra -= gap

    const eligible = tracked === reported && !!rate && measureLuck(plan)?.tone !== 'invalid'
    if (!eligible) roster.excluded++
    for (const [key, row] of people) {
      if (!row.attempts && row !== winner) continue
      const result = roster.characters.get(key) ?? {
        name: row.name, attempts: 0n, items: 0, expected: 0, ratedItems: 0, ratedAttempts: 0n,
      }
      result.attempts += row.attempts
      if (row.profile) result.profile = row.profile
      if (row === winner) result.items++
      if (eligible) {
        result.expected += row.expected
        result.ratedAttempts += row.attempts
        if (row === winner) result.ratedItems++
      }
      roster.characters.set(key, result)
    }
  }
  return { read, finish }
}

export function rankCharacters(roster: Roster) {
  const rows = [...roster.characters.values()].map(row => ({
    ...row, score: row.expected > 0 ? row.ratedItems / row.expected : null,
  }))
  rows.sort((a, b) => (b.score ?? -1) - (a.score ?? -1) || a.name.localeCompare(b.name, 'en'))
  const best = rows[0]?.score
  const leaders = best ? rows.filter(row => row.score !== null && best - row.score <= best * 1e-12).length : 0
  return { rows, leaders, unassigned: roster.unassigned, extra: roster.extra, estimated: roster.estimated,
    excluded: roster.excluded, skipped: roster.skipped }
}

export function characterPage(ranking: ReturnType<typeof rankCharacters>, requested: number) {
  const size = 8
  const pages = Math.ceil(ranking.rows.length / size)
  const page = Math.max(0, Math.min(requested, pages - 1))
  const start = page * size
  return {
    ...ranking, page, pages, total: ranking.rows.length,
    rows: ranking.rows.slice(start, start + size).map((row, i) => ({ ...row, leader: i + start < ranking.leaders })),
  }
}
export type CharacterPage = ReturnType<typeof characterPage>
