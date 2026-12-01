import { HashRouter, Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom'
import { AppShell } from './components/AppShell'
import { Spinner } from './components/ui'
import { AuthProvider, useAuth } from './lib/auth'
import { AuthPage } from './pages/AuthPage'
import { CreateLeague } from './pages/CreateLeague'
import { Home } from './pages/Home'
import { JoinLeague } from './pages/JoinLeague'
import { CreateTeam } from './pages/league/CreateTeam'
import { LeagueLayout } from './pages/league/LeagueLayout'
import { Matches } from './pages/league/Matches'
import { Overview } from './pages/league/Overview'
import { Rules } from './pages/league/Rules'
import { Settings } from './pages/league/Settings'
import { Standings } from './pages/league/Standings'
import { TeamPage } from './pages/league/TeamPage'
import { Teams } from './pages/league/Teams'

function RequireAuth() {
  const { loading, userId } = useAuth()
  const location = useLocation()
  if (loading) return <Spinner />
  if (!userId) return <Navigate to="/login" replace state={{ from: location.pathname }} />
  return <Outlet />
}

function leagueRoutes(withAdmin: boolean) {
  return (
    <>
      <Route index element={<Overview />} />
      <Route path="standings" element={<Standings />} />
      <Route path="teams" element={<Teams />} />
      <Route path="teams/:teamId" element={<TeamPage />} />
      <Route path="matches" element={<Matches />} />
      <Route path="rules" element={<Rules />} />
      {withAdmin && <Route path="settings" element={<Settings />} />}
      {withAdmin && <Route path="new-team" element={<CreateTeam />} />}
      <Route path="*" element={<Navigate to="." replace />} />
    </>
  )
}

export default function App() {
  return (
    <AuthProvider>
      <HashRouter>
        <AppShell>
          <Routes>
            <Route path="/login" element={<AuthPage mode="login" />} />
            <Route path="/register" element={<AuthPage mode="register" />} />
            <Route path="/p/:token" element={<LeagueLayout mode="public" />}>
              {leagueRoutes(false)}
            </Route>
            <Route element={<RequireAuth />}>
              <Route path="/" element={<Home />} />
              <Route path="/create" element={<CreateLeague />} />
              <Route path="/join" element={<JoinLeague />} />
              <Route path="/l/:code" element={<LeagueLayout mode="member" />}>
                {leagueRoutes(true)}
              </Route>
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </AppShell>
      </HashRouter>
    </AuthProvider>
  )
}
