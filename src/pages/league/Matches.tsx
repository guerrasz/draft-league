import { useState, type FormEvent } from 'react'
import { TeamLogo } from '../../components/images'
import { Button, Card, ErrorBox, Field, Input, Notice, PageTitle, Select } from '../../components/ui'
import { formatDate, useLeague } from '../../lib/league'
import { errorMessage, supabase } from '../../lib/supabase'
import type { Match, MatchStage } from '../../lib/types'

function today(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function MatchForm({ match, onDone }: { match?: Match; onDone: () => void }) {
  const { data, reload } = useLeague()
  const { league, teams } = data
  const need = Math.ceil(league.best_of / 2)
  const [teamA, setTeamA] = useState(match?.team_a_id ?? '')
  const [teamB, setTeamB] = useState(match?.team_b_id ?? '')
  const [gamesA, setGamesA] = useState(String(match?.games_a ?? need))
  const [gamesB, setGamesB] = useState(String(match?.games_b ?? 0))
  const [stage, setStage] = useState<MatchStage>(match?.stage ?? 'regular')
  const [playedOn, setPlayedOn] = useState(match?.played_on ?? today())
  const [replays, setReplays] = useState((match?.replay_urls ?? []).join('\n'))
  const [note, setNote] = useState(match?.note ?? '')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const scores = Array.from({ length: need + 1 }, (_, i) => i)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    if (teamA === teamB) {
      setError('Pick two different teams.')
      return
    }
    const a = Number(gamesA)
    const b = Number(gamesB)
    if (Math.max(a, b) !== need || Math.min(a, b) >= need) {
      setError(`In a BO${league.best_of} the winner has exactly ${need} game wins.`)
      return
    }
    const urls = replays
      .split(/\s+/)
      .map((s) => s.trim())
      .filter(Boolean)
    if (urls.some((u) => !/^https?:\/\//i.test(u))) {
      setError('Replay links must start with http:// or https://')
      return
    }
    const row = {
      team_a_id: teamA,
      team_b_id: teamB,
      games_a: a,
      games_b: b,
      stage,
      played_on: playedOn,
      replay_urls: urls,
      note: note.trim(),
    }
    setBusy(true)
    const { error } = match
      ? await supabase.from('matches').update(row).eq('id', match.id)
      : await supabase.from('matches').insert({ ...row, league_id: league.id })
    setBusy(false)
    if (error) setError(errorMessage(error))
    else {
      await reload()
      onDone()
    }
  }

  return (
    <Card className="border-accent/40">
      <h3 className="mb-4 font-semibold">{match ? 'Edit result' : 'Enter a result'}</h3>
      <form onSubmit={submit} className="space-y-4">
        <div className="grid grid-cols-[1fr_auto] gap-3">
          <Field label="Team A">
            <Select value={teamA} onChange={(e) => setTeamA(e.target.value)} required>
              <option value="">Choose…</option>
              {teams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Games">
            <Select value={gamesA} onChange={(e) => setGamesA(e.target.value)} className="w-20">
              {scores.map((n) => (
                <option key={n}>{n}</option>
              ))}
            </Select>
          </Field>
          <Field label="Team B">
            <Select value={teamB} onChange={(e) => setTeamB(e.target.value)} required>
              <option value="">Choose…</option>
              {teams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Games">
            <Select value={gamesB} onChange={(e) => setGamesB(e.target.value)} className="w-20">
              {scores.map((n) => (
                <option key={n}>{n}</option>
              ))}
            </Select>
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Stage">
            <Select value={stage} onChange={(e) => setStage(e.target.value as MatchStage)}>
              <option value="regular">Regular season</option>
              <option value="playoff">Playoff</option>
            </Select>
          </Field>
          <Field label="Played on">
            <Input type="date" value={playedOn} onChange={(e) => setPlayedOn(e.target.value)} required />
          </Field>
        </div>
        <Field label="Replay links (optional)" hint="One per line.">
          <textarea
            value={replays}
            onChange={(e) => setReplays(e.target.value)}
            rows={2}
            className="w-full rounded-lg border border-line bg-surface px-3 py-2 font-mono text-xs focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/30"
          />
        </Field>
        <Field label="Note (optional)" hint='For a forfeit, enter the maximum score and write "forfeit".'>
          <Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} />
        </Field>
        <ErrorBox message={error} />
        <div className="flex gap-2">
          <Button type="submit" busy={busy}>
            {match ? 'Save' : 'Add result'}
          </Button>
          <Button type="button" variant="ghost" onClick={onDone}>
            Cancel
          </Button>
        </div>
      </form>
    </Card>
  )
}

export function Matches() {
  const { data, isAdmin, reload, teamById } = useLeague()
  const { league, teams, matches } = data
  const [teamFilter, setTeamFilter] = useState('')
  const [stageFilter, setStageFilter] = useState<'' | MatchStage>('')
  const [adding, setAdding] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const canEdit = isAdmin && league.status === 'in_progress'

  const shown = matches.filter(
    (m) =>
      (!teamFilter || m.team_a_id === teamFilter || m.team_b_id === teamFilter) && (!stageFilter || m.stage === stageFilter),
  )

  async function remove(m: Match) {
    if (!window.confirm('Delete this result? The leaderboard will be recalculated.')) return
    setError(null)
    const { error } = await supabase.from('matches').delete().eq('id', m.id)
    if (error) setError(errorMessage(error))
    else await reload()
  }

  return (
    <div className="space-y-4">
      <PageTitle
        action={
          canEdit &&
          !adding && (
            <Button
              onClick={() => {
                setEditingId(null)
                setAdding(true)
              }}
            >
              Enter a result
            </Button>
          )
        }
      >
        Matches
      </PageTitle>

      {isAdmin && league.status !== 'in_progress' && (
        <Notice>Results can be entered while the league is "In progress".</Notice>
      )}
      {adding && <MatchForm onDone={() => setAdding(false)} />}

      <div className="flex flex-wrap gap-2">
        <Select value={teamFilter} onChange={(e) => setTeamFilter(e.target.value)} className="w-auto" aria-label="Filter by team">
          <option value="">All teams</option>
          {teams.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </Select>
        <Select value={stageFilter} onChange={(e) => setStageFilter(e.target.value as '' | MatchStage)} className="w-auto" aria-label="Filter by stage">
          <option value="">All stages</option>
          <option value="regular">Regular season</option>
          <option value="playoff">Playoffs</option>
        </Select>
      </div>

      <ErrorBox message={error} />

      {shown.length === 0 && <Card className="text-sm text-ink-3">No matches yet.</Card>}

      <ul className="space-y-3">
        {shown.map((m) => {
          if (editingId === m.id) {
            return (
              <li key={m.id}>
                <MatchForm match={m} onDone={() => setEditingId(null)} />
              </li>
            )
          }
          const a = teamById(m.team_a_id)
          const b = teamById(m.team_b_id)
          const aWon = m.games_a > m.games_b
          return (
            <li key={m.id}>
              <Card className="p-3 sm:p-4">
                <div className="mb-2 flex items-center justify-between text-xs text-ink-3">
                  <span>
                    {formatDate(m.played_on)}
                    {m.stage === 'playoff' && (
                      <span className="ml-2 rounded-full bg-accent/10 px-2 py-0.5 font-semibold text-accent">Playoff</span>
                    )}
                  </span>
                  {canEdit && (
                    <span className="flex gap-3">
                      <button
                        className="hover:text-ink"
                        onClick={() => {
                          setAdding(false)
                          setEditingId(m.id)
                        }}
                      >
                        Edit
                      </button>
                      <button className="hover:text-danger" onClick={() => remove(m)}>
                        Delete
                      </button>
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
                  <div className={`flex min-w-0 items-center gap-2 ${aWon ? 'font-semibold' : 'text-ink-2'}`}>
                    {a && <TeamLogo path={a.logo_path} name={a.name} size={28} />}
                    <span className="line-clamp-2 text-sm leading-tight sm:text-base">{a?.name}</span>
                  </div>
                  <div className="rounded-lg bg-surface-2 px-2 py-1 text-center font-mono text-base sm:px-3 sm:text-lg font-bold tabular-nums">
                    {m.games_a}–{m.games_b}
                  </div>
                  <div className={`flex min-w-0 items-center justify-end gap-2 text-right ${!aWon ? 'font-semibold' : 'text-ink-2'}`}>
                    <span className="line-clamp-2 text-sm leading-tight sm:text-base">{b?.name}</span>
                    {b && <TeamLogo path={b.logo_path} name={b.name} size={28} />}
                  </div>
                </div>
                {(m.note || m.replay_urls.length > 0) && (
                  <div className="mt-2 space-y-1 text-xs text-ink-2">
                    {m.note && <p>{m.note}</p>}
                    {m.replay_urls.length > 0 && (
                      <p className="flex flex-wrap gap-x-3">
                        {m.replay_urls.map((u, i) => (
                          <a key={u} href={u} target="_blank" rel="noreferrer noopener" className="text-accent underline">
                            Replay {m.replay_urls.length > 1 ? i + 1 : ''}
                          </a>
                        ))}
                      </p>
                    )}
                  </div>
                )}
              </Card>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
