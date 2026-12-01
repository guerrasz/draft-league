import { Link } from 'react-router-dom'
import { TeamLogo } from '../../components/images'
import { Button, Card, Notice } from '../../components/ui'
import { formatDate, useLeague } from '../../lib/league'
import { computeStandings } from '../../lib/standings'

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div>
      <div className="text-xs uppercase tracking-wide text-ink-3">{label}</div>
      <div className="mt-0.5 text-lg font-semibold text-ink">{value}</div>
    </div>
  )
}

export function Overview() {
  const { data, base, isAdmin, isPublic, myTeam } = useLeague()
  const { league, teams, matches, members } = data
  const leaders = computeStandings(teams, matches).filter((r) => r.rank !== null).slice(0, 3)
  const recent = matches.slice(0, 3)
  const canCreateOwnTeam = isAdmin && !myTeam && (league.status === 'new' || league.status === 'drafting')

  return (
    <div className="space-y-4">
      <Card>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <Stat label="Admin" value={league.admin_username} />
          <Stat label="Teams" value={league.max_players ? `${teams.length} / ${league.max_players}` : teams.length} />
          <Stat label="Pokémon per team" value={league.pokemon_per_team} />
          <Stat label="Matches played" value={matches.length} />
        </div>
      </Card>

      {!isPublic && (league.status === 'new' || league.status === 'drafting') && (
        <Notice>
          Invite players with the league code <strong className="font-mono tracking-widest text-ink">{league.code}</strong>
          {isAdmin ? ' and the join password you set.' : ' and the join password (ask the admin).'}
          {isAdmin && members.length > 1 && ` ${members.length - 1} player(s) have joined so far.`}
        </Notice>
      )}

      {canCreateOwnTeam && (
        <Card className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-sm text-ink-2">Want to play in your own league? Create a team.</span>
          <Link to={`${base}/new-team`}>
            <Button>Create my team</Button>
          </Link>
        </Card>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-semibold">Top of the table</h2>
            <Link to={`${base}/standings`} className="text-sm text-accent">
              Full leaderboard
            </Link>
          </div>
          {leaders.length === 0 ? (
            <p className="text-sm text-ink-3">No results yet.</p>
          ) : (
            <ol className="space-y-2">
              {leaders.map((r) => (
                <li key={r.team.id} className="flex items-center gap-3">
                  <span className="w-5 text-right text-sm font-semibold text-ink-3">{r.rank}</span>
                  <TeamLogo path={r.team.logo_path} name={r.team.name} size={32} />
                  <span className="flex-1 truncate font-medium">{r.team.name}</span>
                  <span className="text-sm text-ink-2">
                    {r.wins}–{r.losses}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </Card>
        <Card>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-semibold">Latest results</h2>
            <Link to={`${base}/matches`} className="text-sm text-accent">
              All matches
            </Link>
          </div>
          {recent.length === 0 ? (
            <p className="text-sm text-ink-3">No results yet.</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {recent.map((m) => {
                const a = teams.find((t) => t.id === m.team_a_id)
                const b = teams.find((t) => t.id === m.team_b_id)
                return (
                  <li key={m.id} className="flex items-center justify-between gap-2">
                    <span className="truncate">
                      <span className={m.games_a > m.games_b ? 'font-semibold' : ''}>{a?.name}</span>{' '}
                      <span className="text-ink-3">
                        {m.games_a}–{m.games_b}
                      </span>{' '}
                      <span className={m.games_b > m.games_a ? 'font-semibold' : ''}>{b?.name}</span>
                    </span>
                    <span className="shrink-0 text-xs text-ink-3">{formatDate(m.played_on)}</span>
                  </li>
                )
              })}
            </ul>
          )}
        </Card>
      </div>
    </div>
  )
}
