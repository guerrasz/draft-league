import { useEffect, useState, type FormEvent } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { formToArgs, leagueToForm, LeagueFields } from '../../components/LeagueForm'
import { Button, Card, ErrorBox, Field, Input, Notice, PageTitle, StatusBadge } from '../../components/ui'
import { deleteLeagueImages, deleteTeamFolder } from '../../lib/images'
import { useLeague } from '../../lib/league'
import { errorMessage, supabase } from '../../lib/supabase'
import { STATUS_LABEL, STATUS_ORDER, type LeagueStatus } from '../../lib/types'

function StatusSection() {
  const { data, reload } = useLeague()
  const { league } = data
  const [problems, setProblems] = useState<string[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const idx = STATUS_ORDER.indexOf(league.status)
  const prev = STATUS_ORDER[idx - 1] as LeagueStatus | undefined
  const next = STATUS_ORDER[idx + 1] as LeagueStatus | undefined

  useEffect(() => {
    if (league.status !== 'drafting') {
      setProblems(null)
      return
    }
    supabase.rpc('season_start_problems', { p_league_id: league.id }).then(({ data, error }) => {
      if (error) setError(errorMessage(error))
      else setProblems(data as string[])
    })
  }, [league.status, league.id, data])

  async function move(to: LeagueStatus) {
    const back = STATUS_ORDER.indexOf(to) < idx
    const msg = back
      ? `Move the league back to "${STATUS_LABEL[to]}"?`
      : `Move the league to "${STATUS_LABEL[to]}"?` +
        (to === 'in_progress' ? ' Rosters will be locked and results can be entered.' : '') +
        (to === 'finished' ? ' Nothing can be changed after this, unless you move it back.' : '')
    if (!window.confirm(msg)) return
    setError(null)
    setBusy(true)
    const { error } = await supabase.rpc('set_league_status', { p_league_id: league.id, p_status: to })
    setBusy(false)
    if (error) setError(errorMessage(error))
    else await reload()
  }

  const blocked = next === 'in_progress' && (problems === null || problems.length > 0)

  return (
    <Card>
      <h3 className="mb-3 font-semibold">Status</h3>
      <div className="mb-4 flex flex-wrap items-center gap-2 text-sm">
        {STATUS_ORDER.map((s, i) => (
          <span key={s} className="flex items-center gap-2">
            {s === league.status ? <StatusBadge status={s} /> : <span className="text-ink-3">{STATUS_LABEL[s]}</span>}
            {i < STATUS_ORDER.length - 1 && <span className="text-ink-3">→</span>}
          </span>
        ))}
      </div>
      {next === 'in_progress' && problems && problems.length > 0 && (
        <div className="mb-4">
          <Notice>
            <p className="mb-1 font-medium text-ink">Before the season can start, every player needs a complete team:</p>
            <ul className="list-disc pl-5">
              {problems.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
            <p className="mt-1">Wait for the players, or remove members or teams below.</p>
          </Notice>
        </div>
      )}
      <ErrorBox message={error} />
      <div className="mt-3 flex flex-wrap gap-2">
        {prev && (
          <Button variant="secondary" onClick={() => move(prev)} busy={busy}>
            ← Back to {STATUS_LABEL[prev]}
          </Button>
        )}
        {next && (
          <Button onClick={() => move(next)} busy={busy} disabled={blocked}>
            Move to {STATUS_LABEL[next]} →
          </Button>
        )}
      </div>
    </Card>
  )
}

function SettingsSection() {
  const { data, reload } = useLeague()
  const { league } = data
  const [values, setValues] = useState(() => leagueToForm(league))
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => setValues(leagueToForm(league)), [league])

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setSaved(false)
    setBusy(true)
    const { error } = await supabase.rpc('update_league', {
      p_league_id: league.id,
      ...formToArgs(values),
      p_join_password: values.joinPassword.trim() === '' ? null : values.joinPassword,
    })
    setBusy(false)
    if (error) setError(errorMessage(error))
    else {
      setSaved(true)
      await reload()
    }
  }

  return (
    <Card>
      <h3 className="mb-3 font-semibold">League settings</h3>
      {league.status === 'in_progress' && (
        <div className="mb-4">
          <Notice>While the league is in progress, only the name, rules and playoff spots can change.</Notice>
        </div>
      )}
      {league.status === 'finished' && (
        <div className="mb-4">
          <Notice>The league is finished. Move it back to "In progress" to change settings.</Notice>
        </div>
      )}
      <form onSubmit={submit} className="space-y-4">
        <LeagueFields values={values} onChange={setValues} status={league.status} />
        <ErrorBox message={error} />
        {saved && <p className="text-sm text-success">Saved.</p>}
        <Button type="submit" busy={busy} disabled={league.status === 'finished'}>
          Save settings
        </Button>
      </form>
    </Card>
  )
}

function PublicLinkSection() {
  const { data, reload } = useLeague()
  const { league } = data
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  const url = league.public_token ? `${location.origin}${location.pathname}#/p/${league.public_token}` : null

  async function set(enabled: boolean, confirmText?: string) {
    if (confirmText && !window.confirm(confirmText)) return
    setError(null)
    setBusy(true)
    const { error } = await supabase.rpc('set_public_link', { p_league_id: league.id, p_enabled: enabled })
    setBusy(false)
    if (error) setError(errorMessage(error))
    else await reload()
  }

  return (
    <Card>
      <h3 className="mb-1 font-semibold">Public link</h3>
      <p className="mb-3 text-sm text-ink-3">
        A read-only link for spectators. It does not let anyone join the league.
      </p>
      {url ? (
        <div className="space-y-3">
          <div className="flex flex-col gap-2 sm:flex-row">
            <input readOnly value={url} className="w-full rounded-lg border border-line bg-surface-2 px-3 py-2 font-mono text-xs" onFocus={(e) => e.target.select()} />
            <Button
              variant="secondary"
              onClick={async () => {
                await navigator.clipboard.writeText(url)
                setCopied(true)
                setTimeout(() => setCopied(false), 1500)
              }}
            >
              {copied ? 'Copied' : 'Copy'}
            </Button>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" busy={busy} onClick={() => set(true, 'Make a new link? The current link will stop working.')}>
              New link
            </Button>
            <Button variant="danger" busy={busy} onClick={() => set(false, 'Turn off the public link?')}>
              Turn off
            </Button>
          </div>
        </div>
      ) : (
        <Button variant="secondary" busy={busy} onClick={() => set(true)}>
          Turn on public link
        </Button>
      )}
      <div className="mt-3">
        <ErrorBox message={error} />
      </div>
    </Card>
  )
}

function PlayersSection() {
  const { data, reload, userId } = useLeague()
  const { league, members, teams, matches } = data
  const [error, setError] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const finished = league.status === 'finished'

  async function removeMember(memberId: string, username: string) {
    if (!window.confirm(`Remove ${username} from the league?`)) return
    setError(null)
    setBusyId(memberId)
    const { error } = await supabase.rpc('remove_member', { p_league_id: league.id, p_user_id: memberId })
    setBusyId(null)
    if (error) setError(errorMessage(error))
    else await reload()
  }

  async function removeTeam(teamId: string, teamName: string, ownerIsMe: boolean) {
    const who = ownerIsMe ? 'your team' : `the team "${teamName}" and remove its owner from the league`
    if (!window.confirm(`Delete ${who}? Its roster and images are deleted too. This cannot be undone.`)) return
    setError(null)
    setBusyId(teamId)
    const { error } = await supabase.rpc('remove_team', { p_team_id: teamId })
    if (error) {
      setBusyId(null)
      setError(errorMessage(error))
      return
    }
    await deleteTeamFolder(league.id, teamId)
    setBusyId(null)
    await reload()
  }

  return (
    <Card>
      <h3 className="mb-3 font-semibold">Players</h3>
      <ul className="divide-y divide-line">
        {members.map((m) => {
          const team = teams.find((t) => t.owner_id === m.user_id)
          const isMe = m.user_id === userId
          const hasMatches = team ? matches.some((x) => x.team_a_id === team.id || x.team_b_id === team.id) : false
          return (
            <li key={m.user_id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
              <div>
                <div className="font-medium">
                  {m.username} {isMe && <span className="text-xs font-normal text-ink-3">(you, admin)</span>}
                </div>
                <div className="text-xs text-ink-3">
                  {team ? `${team.name} · ${team.pokemon.length}/${league.pokemon_per_team} Pokémon` : isMe ? 'Not playing' : 'No team yet'}
                </div>
              </div>
              {!finished && !team && !isMe && (
                <Button variant="danger" busy={busyId === m.user_id} onClick={() => removeMember(m.user_id, m.username)}>
                  Remove player
                </Button>
              )}
              {!finished && team && !hasMatches && (
                <Button variant="danger" busy={busyId === team.id} onClick={() => removeTeam(team.id, team.name, isMe)}>
                  {isMe ? 'Delete my team' : 'Remove team'}
                </Button>
              )}
              {team && hasMatches && <span className="text-xs text-ink-3">Has matches</span>}
            </li>
          )
        })}
      </ul>
      <div className="mt-3">
        <ErrorBox message={error} />
      </div>
    </Card>
  )
}

/** SPEC §3.11: admin only, any status, confirmed by typing the league name. */
function DeleteLeagueSection() {
  const { data } = useLeague()
  const { league, teams, matches } = data
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [confirmName, setConfirmName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const matchesName = confirmName.trim() === league.name

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!matchesName) return
    setError(null)
    setBusy(true)
    // Images first: removing them needs admin rights in a league that still exists.
    await deleteLeagueImages(league.id)
    const { error } = await supabase.rpc('delete_league', { p_league_id: league.id, p_confirm_name: confirmName })
    if (error) {
      setBusy(false)
      setError(errorMessage(error))
      return
    }
    navigate('/', { replace: true })
  }

  return (
    <Card className="border-danger/40">
      <h3 className="mb-1 font-semibold text-danger">Delete league</h3>
      <p className="mb-3 text-sm text-ink-2">
        Deletes the league for everyone: {teams.length} team(s), their rosters and pictures, and {matches.length} match
        result(s). The public link stops working. This cannot be undone.
      </p>
      {!open ? (
        <Button variant="danger" onClick={() => setOpen(true)}>
          Delete this league…
        </Button>
      ) : (
        <form onSubmit={submit} className="space-y-3">
          <Field label={`Type the league name to confirm: ${league.name}`}>
            <Input value={confirmName} onChange={(e) => setConfirmName(e.target.value)} autoComplete="off" autoFocus />
          </Field>
          <ErrorBox message={error} />
          <div className="flex flex-wrap gap-2">
            <Button
              type="submit"
              variant="danger"
              busy={busy}
              disabled={!matchesName}
              className="enabled:bg-danger enabled:text-white enabled:hover:bg-danger/90"
            >
              Delete league permanently
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setOpen(false)
                setConfirmName('')
                setError(null)
              }}
            >
              Cancel
            </Button>
          </div>
        </form>
      )}
    </Card>
  )
}

export function Settings() {
  const { isAdmin, base } = useLeague()
  if (!isAdmin) return <Navigate to={base} replace />
  return (
    <div className="space-y-4">
      <PageTitle>Settings</PageTitle>
      <StatusSection />
      <PlayersSection />
      <PublicLinkSection />
      <SettingsSection />
      <DeleteLeagueSection />
    </div>
  )
}
