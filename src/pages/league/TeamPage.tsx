import { useState, type FormEvent } from 'react'
import { Navigate, useParams } from 'react-router-dom'
import { ImagePicker, PokemonImage, TeamLogo } from '../../components/images'
import { Button, Card, ErrorBox, Field, Input, Notice } from '../../components/ui'
import { deleteImages, uploadImage } from '../../lib/images'
import { formatDate, useLeague } from '../../lib/league'
import { errorMessage, imageUrl, supabase } from '../../lib/supabase'
import type { Pokemon, Team } from '../../lib/types'

function EditTeamForm({ team, onDone }: { team: Team; onDone: () => void }) {
  const { data, reload } = useLeague()
  const [name, setName] = useState(team.name)
  const [logo, setLogo] = useState<File | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setBusy(true)
    let newPath: string | null = null
    try {
      if (logo) newPath = await uploadImage(data.league.id, team.id, logo)
      const { error } = await supabase
        .from('teams')
        .update({ name: name.trim(), ...(newPath ? { logo_path: newPath } : {}) })
        .eq('id', team.id)
      if (error) throw error
      if (newPath) await deleteImages([team.logo_path])
      await reload()
      onDone()
    } catch (err) {
      await deleteImages([newPath])
      setError(errorMessage(err))
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="mt-4 space-y-4 border-t border-line pt-4">
      <Field label="Team name">
        <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} required />
      </Field>
      <Field label="Team logo">
        <ImagePicker file={logo} onChange={setLogo} currentUrl={imageUrl(team.logo_path)} label="Change logo" />
      </Field>
      <ErrorBox message={error} />
      <div className="flex gap-2">
        <Button type="submit" busy={busy}>
          Save
        </Button>
        <Button type="button" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </form>
  )
}

function AddPokemonForm({ team }: { team: Team }) {
  const { data, reload } = useLeague()
  const [name, setName] = useState('')
  const [image, setImage] = useState<File | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setBusy(true)
    let path: string | null = null
    try {
      if (image) path = await uploadImage(data.league.id, team.id, image)
      const position = Math.max(0, ...team.pokemon.map((p) => p.position)) + 1
      const { error } = await supabase
        .from('team_pokemon')
        .insert({ team_id: team.id, name: name.trim(), image_path: path, position })
      if (error) throw error
      setName('')
      setImage(null)
      await reload()
    } catch (err) {
      await deleteImages([path])
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card>
      <h3 className="mb-3 font-semibold">Add a Pokémon</h3>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Name" hint='Megas and forms are separate Pokémon: "Mega Floette" is not "Floette".'>
          <div className="flex items-center gap-3">
            <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder="Garchomp" required />
            {name.trim() && !image && <PokemonImage name={name} imagePath={null} size={44} />}
          </div>
        </Field>
        <Field label="Picture (optional)" hint="Leave empty to use the automatic sprite.">
          <ImagePicker file={image} onChange={setImage} />
        </Field>
        <ErrorBox message={error} />
        <Button type="submit" busy={busy}>
          Add to team
        </Button>
      </form>
    </Card>
  )
}

/** Owner actions while drafting: reorder, change picture, remove. */
function OwnerPokemonActions({ team, pokemon, index }: { team: Team; pokemon: Pokemon; index: number }) {
  const { data, reload } = useLeague()
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function run(fn: () => Promise<void>) {
    setError(null)
    setBusy(true)
    try {
      await fn()
      await reload()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const move = (dir: -1 | 1) =>
    run(async () => {
      const other = team.pokemon[index + dir]
      const a = pokemon.position
      const b = other.position === a ? a + dir : other.position
      const r1 = await supabase.from('team_pokemon').update({ position: b }).eq('id', pokemon.id)
      if (r1.error) throw r1.error
      const r2 = await supabase.from('team_pokemon').update({ position: a }).eq('id', other.id)
      if (r2.error) throw r2.error
    })

  const changePicture = (file: File | null) =>
    run(async () => {
      const path = file ? await uploadImage(data.league.id, team.id, file) : null
      const { error } = await supabase.from('team_pokemon').update({ image_path: path }).eq('id', pokemon.id)
      if (error) {
        await deleteImages([path])
        throw error
      }
      await deleteImages([pokemon.image_path])
    })

  const remove = () =>
    run(async () => {
      if (!window.confirm(`Remove ${pokemon.name} from your team?`)) return
      const { error } = await supabase.from('team_pokemon').delete().eq('id', pokemon.id)
      if (error) throw error
      await deleteImages([pokemon.image_path])
    })

  const btn = 'rounded-md px-1.5 py-1 text-xs text-ink-3 hover:bg-surface-2 hover:text-ink disabled:opacity-30'
  return (
    <div className="mt-2 space-y-1">
      <div className="flex flex-wrap items-center justify-center gap-0.5">
        <button className={btn} disabled={busy || index === 0} onClick={() => move(-1)} aria-label="Move up">
          ◀
        </button>
        <button className={btn} disabled={busy || index === team.pokemon.length - 1} onClick={() => move(1)} aria-label="Move down">
          ▶
        </button>
        <label className={`${btn} cursor-pointer`}>
          Picture
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            className="sr-only"
            disabled={busy}
            onChange={(e) => e.target.files?.[0] && changePicture(e.target.files[0])}
          />
        </label>
        {pokemon.image_path && (
          <button className={btn} disabled={busy} onClick={() => changePicture(null)}>
            Sprite
          </button>
        )}
        <button className={`${btn} hover:text-danger`} disabled={busy} onClick={remove}>
          Remove
        </button>
      </div>
      {error && <p className="text-center text-xs text-danger">{error}</p>}
    </div>
  )
}

/** Admin swap while in progress (SPEC §3.5). */
function SwapForm({ team, pokemon, usedChanges, onDone }: { team: Team; pokemon: Pokemon; usedChanges: number; onDone: () => void }) {
  const { data, reload } = useLeague()
  const [name, setName] = useState('')
  const [image, setImage] = useState<File | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (usedChanges > 0 && !window.confirm(`${team.name} already used its roster change. Swap anyway?`)) return
    setError(null)
    setBusy(true)
    let path: string | null = null
    try {
      if (image) path = await uploadImage(data.league.id, team.id, image)
      const { data: oldPath, error } = await supabase.rpc('swap_pokemon', {
        p_pokemon_id: pokemon.id,
        p_new_name: name.trim(),
        p_new_image_path: path,
      })
      if (error) throw error
      await deleteImages([oldPath as string | null])
      await reload()
      onDone()
    } catch (err) {
      await deleteImages([path])
      setError(errorMessage(err))
      setBusy(false)
    }
  }

  return (
    <Card className="border-accent/40">
      <h3 className="mb-1 font-semibold">Swap {pokemon.name}</h3>
      <p className="mb-3 text-sm text-ink-3">
        Rule 10: one change per player, for a Pokémon with the same point value. The app logs the swap.
      </p>
      {usedChanges > 0 && (
        <div className="mb-3">
          <Notice>This team already used {usedChanges} roster change(s).</Notice>
        </div>
      )}
      <form onSubmit={submit} className="space-y-4">
        <Field label="New Pokémon">
          <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} required autoFocus />
        </Field>
        <Field label="Picture (optional)">
          <ImagePicker file={image} onChange={setImage} />
        </Field>
        <ErrorBox message={error} />
        <div className="flex gap-2">
          <Button type="submit" busy={busy}>
            Swap
          </Button>
          <Button type="button" variant="ghost" onClick={onDone}>
            Cancel
          </Button>
        </div>
      </form>
    </Card>
  )
}

export function TeamPage() {
  const { teamId } = useParams()
  const { data, base, userId, isAdmin, teamById } = useLeague()
  const { league, roster_changes } = data
  const team = teamId ? teamById(teamId) : undefined
  const [editing, setEditing] = useState(false)
  const [swapping, setSwapping] = useState<string | null>(null)

  if (!team) return <Navigate to={`${base}/teams`} replace />

  const isOwner = !!userId && team.owner_id === userId
  const canEditTeam = isOwner && league.status !== 'finished'
  const canEditRoster = isOwner && league.status === 'drafting'
  const canSwap = isAdmin && league.status === 'in_progress'
  const changes = roster_changes.filter((c) => c.team_id === team.id)
  const swapTarget = team.pokemon.find((p) => p.id === swapping)

  return (
    <div className="space-y-4">
      <Card>
        <div className="flex items-center gap-4">
          <TeamLogo path={team.logo_path} name={team.name} size={72} />
          <div className="min-w-0 flex-1">
            <h2 className="text-xl font-bold leading-tight break-words">{team.name}</h2>
            <p className="text-sm text-ink-3">Coach: {team.owner_username}</p>
            <p className="mt-1 text-xs text-ink-3">
              {team.pokemon.length}/{league.pokemon_per_team} Pokémon
              {changes.length > 0 && ` · Roster change: ${changes.length} used`}
            </p>
          </div>
          {canEditTeam && !editing && (
            <Button variant="secondary" onClick={() => setEditing(true)}>
              Edit
            </Button>
          )}
        </div>
        {editing && <EditTeamForm team={team} onDone={() => setEditing(false)} />}
      </Card>

      {isOwner && league.status === 'new' && (
        <Notice>You can add your Pokémon once the admin moves the league to "Drafting".</Notice>
      )}

      {swapTarget && <SwapForm team={team} pokemon={swapTarget} usedChanges={changes.length} onDone={() => setSwapping(null)} />}

      {team.pokemon.length > 0 ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {team.pokemon.map((p, i) => (
            <Card key={p.id} className="flex flex-col items-center p-3 text-center sm:p-3">
              <PokemonImage name={p.name} imagePath={p.image_path} size={96} />
              <div className="mt-2 text-sm font-semibold">{p.name}</div>
              {canEditRoster && <OwnerPokemonActions team={team} pokemon={p} index={i} />}
              {canSwap && (
                <button className="mt-2 text-xs font-medium text-accent hover:underline" onClick={() => setSwapping(p.id)}>
                  Swap
                </button>
              )}
            </Card>
          ))}
        </div>
      ) : (
        <Card className="text-sm text-ink-3">No Pokémon yet.</Card>
      )}

      {canEditRoster && team.pokemon.length < league.pokemon_per_team && <AddPokemonForm team={team} />}

      {changes.length > 0 && (
        <Card>
          <h3 className="mb-2 font-semibold">Roster changes</h3>
          <ul className="space-y-1 text-sm">
            {changes.map((c) => (
              <li key={c.id}>
                <span className="text-ink-3">{formatDate(c.changed_at)}:</span> {c.old_name} → <strong>{c.new_name}</strong>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  )
}
