import { Fragment } from 'react'
import { Link } from 'react-router-dom'
import { TeamLogo } from '../../components/images'
import { Card, PageTitle } from '../../components/ui'
import { useLeague } from '../../lib/league'
import { computeStandings, playoffSpots } from '../../lib/standings'

export function Standings() {
  const { data, base } = useLeague()
  const rows = computeStandings(data.teams, data.matches)
  const spots = playoffSpots(data.league, data.teams.length)
  const showCut = spots > 0 && spots < rows.length

  if (rows.length === 0) {
    return (
      <>
        <PageTitle>Leaderboard</PageTitle>
        <Card className="text-sm text-ink-3">No teams yet.</Card>
      </>
    )
  }

  return (
    <>
      <PageTitle>Leaderboard</PageTitle>
      <Card className="overflow-x-auto p-0 sm:p-0">
        <table className="w-full min-w-[520px] text-sm">
          <thead>
            <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-ink-3">
              <th className="w-10 py-2.5 pl-4 text-right">#</th>
              <th className="py-2.5 pl-3">Team</th>
              <th className="px-2 py-2.5 text-center" title="Matches played">P</th>
              <th className="px-2 py-2.5 text-center">W</th>
              <th className="px-2 py-2.5 text-center">L</th>
              <th className="px-2 py-2.5 text-center" title="Games won">GW</th>
              <th className="px-2 py-2.5 text-center" title="Games lost">GL</th>
              <th className="py-2.5 pl-2 pr-4 text-center" title="Game difference">+/-</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <Fragment key={r.team.id}>
                <tr className="border-b border-line last:border-0">
                  <td className="py-2.5 pl-4 text-right font-semibold text-ink-2">{r.rank ?? '–'}</td>
                  <td className="py-2 pl-3">
                    <Link to={`${base}/teams/${r.team.id}`} className="flex items-center gap-3 hover:underline">
                      <TeamLogo path={r.team.logo_path} name={r.team.name} size={32} />
                      <span>
                        <span className="block font-medium text-ink">{r.team.name}</span>
                        <span className="block text-xs text-ink-3">{r.team.owner_username}</span>
                      </span>
                    </Link>
                  </td>
                  <td className="px-2 text-center text-ink-2">{r.played}</td>
                  <td className="px-2 text-center font-semibold">{r.wins}</td>
                  <td className="px-2 text-center">{r.losses}</td>
                  <td className="px-2 text-center text-ink-2">{r.gamesWon}</td>
                  <td className="px-2 text-center text-ink-2">{r.gamesLost}</td>
                  <td className="pl-2 pr-4 text-center font-medium">{r.gameDiff > 0 ? `+${r.gameDiff}` : r.gameDiff}</td>
                </tr>
                {showCut && i === spots - 1 && (
                  <tr aria-label="Playoff cut line">
                    <td colSpan={8} className="p-0">
                      <div className="flex items-center gap-2 px-4 py-1">
                        <div className="h-px flex-1 border-t-2 border-dashed border-accent/60" />
                        <span className="text-[11px] font-semibold uppercase tracking-wide text-accent">Playoffs</span>
                        <div className="h-px flex-1 border-t-2 border-dashed border-accent/60" />
                      </div>
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
      </Card>
      <p className="mt-3 text-xs text-ink-3">
        Regular-season matches only. Order: match wins, then game difference, then head-to-head among tied teams.
        Teams with no matches are listed last.
      </p>
    </>
  )
}
