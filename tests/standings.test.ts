// Run with: npm test   (node's built-in runner; node strips the TypeScript types)
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { computeStandings, playoffSpots } from '../src/lib/standings.ts'
import type { League, Match, Team } from '../src/lib/types.ts'

const team = (id: string): Team => ({ id, name: id, logo_path: '', created_at: '', owner_id: null, owner_username: id, pokemon: [] })
let n = 0
const match = (a: string, b: string, ga: number, gb: number, stage: Match['stage'] = 'regular'): Match => ({
  id: String(n++), league_id: 'L', team_a_id: a, team_b_id: b, games_a: ga, games_b: gb, stage,
  played_on: '2026-12-01', replay_urls: [], note: '', created_at: '', updated_at: '',
})
const order = (rows: ReturnType<typeof computeStandings>) => rows.map((r) => `${r.rank ?? '-'}:${r.team.id}`)

test('wins first, then game difference (2–0 beats 2–1)', () => {
  const rows = computeStandings([team('A'), team('B'), team('C'), team('D')], [
    match('A', 'C', 2, 1),
    match('B', 'D', 2, 0),
  ])
  assert.deepEqual(order(rows), ['1:B', '2:A', '3:C', '4:D'])
})

test('head-to-head breaks a tie on wins and game difference', () => {
  // A and B both 1–1 with +0; A beat B.
  const rows = computeStandings([team('A'), team('B'), team('C')], [
    match('A', 'B', 2, 1),
    match('B', 'C', 2, 1),
    match('C', 'A', 2, 1),
  ])
  // All three are 1–1, +0. Mini-table: each has 1 win among the tied teams -> shared rank.
  assert.deepEqual(order(rows), ['1:A', '1:B', '1:C'])

  const rows2 = computeStandings([team('A'), team('B'), team('X'), team('Y')], [
    match('B', 'A', 1, 2), // A beats B 2–1
    match('A', 'X', 0, 2), // A loses 0–2
    match('B', 'Y', 2, 0), // B wins 2–0
  ])
  // A: 1–1, games 2–3 (-1). B: 1–1, games 3–2 (+1). B ahead on game diff despite losing h2h.
  assert.deepEqual(order(rows2).slice(0, 2), ['1:X', '2:B'])
})

test('head-to-head decides when wins and game difference are equal', () => {
  const rows = computeStandings([team('A'), team('B'), team('X'), team('Y')], [
    match('B', 'A', 1, 2), // A +1, B -1
    match('B', 'X', 2, 1), // B +1, X -1
    match('A', 'Y', 1, 2), // A -1, Y +1
  ])
  // A: 1W 1L, games 3–3 (0). B: 1W 1L, games 3–3 (0). A beat B -> A first.
  const ab = order(rows).filter((s) => s.endsWith(':A') || s.endsWith(':B'))
  assert.deepEqual(ab, ['2:A', '3:B'])
})

test('teams with no matches go last, unranked, alphabetical', () => {
  const rows = computeStandings([team('Z'), team('M'), team('A'), team('B')], [match('A', 'B', 0, 2)])
  assert.deepEqual(order(rows), ['1:B', '2:A', '-:M', '-:Z'])
})

test('playoff matches do not count', () => {
  const rows = computeStandings([team('A'), team('B')], [match('A', 'B', 2, 0), match('B', 'A', 2, 0, 'playoff')])
  assert.equal(rows[0].team.id, 'A')
  assert.equal(rows[0].played, 1)
  assert.equal(rows[1].played, 1)
})

test('playoff spots follow rule 6 unless set', () => {
  const league = { playoff_spots: null } as League
  assert.equal(playoffSpots(league, 8), 4)
  assert.equal(playoffSpots(league, 9), 8)
  assert.equal(playoffSpots({ ...league, playoff_spots: 6 }, 9), 6)
  assert.equal(playoffSpots({ ...league, playoff_spots: 0 }, 9), 0)
})
