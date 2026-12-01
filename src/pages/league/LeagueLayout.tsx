import { useCallback, useEffect, useMemo, useState } from 'react'
import { Navigate, NavLink, Outlet, useLocation, useParams } from 'react-router-dom'
import { ErrorBox, Spinner, StatusBadge } from '../../components/ui'
import { useAuth } from '../../lib/auth'
import { LeagueContext, type LeagueContextValue } from '../../lib/league'
import { errorMessage, supabase } from '../../lib/supabase'
import type { LeagueData } from '../../lib/types'

export function LeagueLayout({ mode }: { mode: 'member' | 'public' }) {
  const { code, token } = useParams()
  const { userId } = useAuth()
  const location = useLocation()
  const isPublic = mode === 'public'
  const [data, setData] = useState<LeagueData | null>(null)
  const [error, setError] = useState<string | null>(null)

  const reload = useCallback(async () => {
    const { data, error } = isPublic
      ? await supabase.rpc('get_public_league', { p_token: token })
      : await supabase.rpc('get_league', { p_code: code })
    if (error) setError(errorMessage(error))
    else {
      setError(null)
      setData(data as LeagueData)
    }
  }, [isPublic, code, token])

  useEffect(() => {
    setData(null)
    reload()
  }, [reload])

  // Pick up changes made by others (new results, status changes) when the tab is shown again.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') reload()
    }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('focus', onVisible)
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('focus', onVisible)
    }
  }, [reload])

  const ctx = useMemo<LeagueContextValue | null>(() => {
    if (!data) return null
    const teams = new Map(data.teams.map((t) => [t.id, t]))
    return {
      data,
      reload,
      isPublic,
      base: isPublic ? `/p/${token}` : `/l/${data.league.code}`,
      userId: isPublic ? null : userId,
      isAdmin: !isPublic && data.league.admin_id === userId,
      myTeam: isPublic ? undefined : data.teams.find((t) => t.owner_id === userId),
      teamById: (id) => teams.get(id),
    }
  }, [data, reload, isPublic, token, userId])

  if (error) return <ErrorBox message={error} />
  if (!ctx) return <Spinner />

  const { league } = ctx.data

  // A player must create a team before anything else (SPEC §3.3).
  const needsTeam = !isPublic && !ctx.isAdmin && !ctx.myTeam && (league.status === 'new' || league.status === 'drafting')
  if (needsTeam && !location.pathname.endsWith('/new-team')) {
    return <Navigate to={`${ctx.base}/new-team`} replace />
  }

  const tabs = [
    { to: '', label: 'Overview', end: true },
    { to: 'standings', label: 'Leaderboard' },
    { to: 'teams', label: 'Teams' },
    { to: 'matches', label: 'Matches' },
    { to: 'rules', label: 'Rules' },
    ...(ctx.isAdmin ? [{ to: 'settings', label: 'Settings' }] : []),
  ]

  return (
    <LeagueContext.Provider value={ctx}>
      <div className="mb-5">
        {isPublic && (
          <p className="mb-2 text-xs font-medium uppercase tracking-wide text-ink-3">Spectator view</p>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-bold text-ink">{league.name}</h1>
          <StatusBadge status={league.status} />
        </div>
        {league.match_format && <p className="mt-1 text-sm text-ink-2">{league.match_format}</p>}
      </div>
      {!needsTeam && (
        <nav className="-mx-4 mb-6 overflow-x-auto border-b border-line px-4">
          <ul className="flex min-w-max gap-1">
            {tabs.map((t) => (
              <li key={t.label}>
                <NavLink
                  to={t.to ? `${ctx.base}/${t.to}` : ctx.base}
                  end={t.end}
                  className={({ isActive }) =>
                    `-mb-px block border-b-2 px-3 py-2 text-sm font-medium ${
                      isActive ? 'border-accent text-ink' : 'border-transparent text-ink-3 hover:text-ink'
                    }`
                  }
                >
                  {t.label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
      )}
      <Outlet />
    </LeagueContext.Provider>
  )
}
