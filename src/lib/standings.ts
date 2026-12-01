// Leaderboard rules, SPEC.md §6:
//  1. Teams with no regular-season matches go last, unranked, alphabetical.
//  2. Match wins (total, not rate).
//  3. Game difference.
//  4. Head-to-head among the tied teams (mini-table of match wins between them).
//  5. Still tied: shared rank, alphabetical.
import type { League, Match, Team } from './types'

export interface StandingRow {
  team: Team
  /** null for teams with no matches */
  rank: number | null
  played: number
  wins: number
  losses: number
  gamesWon: number
  gamesLost: number
  gameDiff: number
}

const byName = (a: StandingRow, b: StandingRow) => a.team.name.localeCompare(b.team.name)

export function computeStandings(teams: Team[], matches: Match[]): StandingRow[] {
  const regular = matches.filter((m) => m.stage === 'regular')
  const rows = new Map<string, StandingRow>(
    teams.map((team) => [team.id, { team, rank: null, played: 0, wins: 0, losses: 0, gamesWon: 0, gamesLost: 0, gameDiff: 0 }]),
  )

  for (const m of regular) {
    const a = rows.get(m.team_a_id)
    const b = rows.get(m.team_b_id)
    if (!a || !b) continue
    a.played++
    b.played++
    a.gamesWon += m.games_a
    a.gamesLost += m.games_b
    b.gamesWon += m.games_b
    b.gamesLost += m.games_a
    if (m.games_a > m.games_b) {
      a.wins++
      b.losses++
    } else {
      b.wins++
      a.losses++
    }
  }
  for (const r of rows.values()) r.gameDiff = r.gamesWon - r.gamesLost

  const all = [...rows.values()]
  const played = all.filter((r) => r.played > 0)
  const unplayed = all.filter((r) => r.played === 0).sort(byName)

  // Groups of teams level on wins and game difference.
  played.sort((x, y) => y.wins - x.wins || y.gameDiff - x.gameDiff)
  const groups: StandingRow[][] = []
  for (const r of played) {
    const last = groups.at(-1)
    if (last && last[0].wins === r.wins && last[0].gameDiff === r.gameDiff) last.push(r)
    else groups.push([r])
  }

  // Split each group by head-to-head wins among its own members.
  const buckets: StandingRow[][] = []
  for (const group of groups) {
    if (group.length === 1) {
      buckets.push(group)
      continue
    }
    const ids = new Set(group.map((r) => r.team.id))
    const h2h = new Map<string, number>(group.map((r) => [r.team.id, 0]))
    for (const m of regular) {
      if (!ids.has(m.team_a_id) || !ids.has(m.team_b_id)) continue
      const winner = m.games_a > m.games_b ? m.team_a_id : m.team_b_id
      h2h.set(winner, (h2h.get(winner) ?? 0) + 1)
    }
    const sorted = [...group].sort((x, y) => h2h.get(y.team.id)! - h2h.get(x.team.id)!)
    for (const r of sorted) {
      const last = buckets.at(-1)
      if (last && ids.has(last[0].team.id) && h2h.get(last[0].team.id) === h2h.get(r.team.id)) last.push(r)
      else buckets.push([r])
    }
  }

  // Standard competition ranking: 1, 2, 2, 4.
  const ranked: StandingRow[] = []
  for (const bucket of buckets) {
    const rank = ranked.length + 1
    for (const r of bucket.sort(byName)) {
      r.rank = rank
      ranked.push(r)
    }
  }
  return [...ranked, ...unplayed]
}

/** Number of playoff spots: the league setting, or rule 6 (4 if 8 or fewer teams, else 8). */
export function playoffSpots(league: League, teamCount: number): number {
  return league.playoff_spots ?? (teamCount <= 8 ? 4 : 8)
}
