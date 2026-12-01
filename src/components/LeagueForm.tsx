import type { League, LeagueStatus } from '../lib/types'
import { Field, Input, Select, Textarea } from './ui'

export interface LeagueFormValues {
  name: string
  joinPassword: string
  pokemonPerTeam: string
  maxPlayers: string
  playoffSpots: string
  bestOf: string
  matchFormat: string
  rulesMd: string
}

export const DEFAULT_RULES = `## Rules

1. **Draft order:** randomised, then snake order.
2. **Roster and budget:** each player drafts 10 Pokémon within 105 points.
3. **No duplicate picks.**
4. **Regular season:** single round robin.
5. **Standings:** match wins, then game record, then head-to-head.
6. **Playoffs:** top 4 (8 or fewer players) or top 8 (more than 8), single elimination.
7. **Match format:** BO3.
8. **Result reporting:** report results to the admin.
9. **Roster change:** one swap per player before playoffs, same point value.
`

export function emptyLeagueForm(): LeagueFormValues {
  return {
    name: '',
    joinPassword: '',
    pokemonPerTeam: '10',
    maxPlayers: '',
    playoffSpots: '',
    bestOf: '3',
    matchFormat: 'BO3 VGC, Bring 6 Pick 4',
    rulesMd: DEFAULT_RULES,
  }
}

export function leagueToForm(l: League): LeagueFormValues {
  return {
    name: l.name,
    joinPassword: '',
    pokemonPerTeam: String(l.pokemon_per_team),
    maxPlayers: l.max_players == null ? '' : String(l.max_players),
    playoffSpots: l.playoff_spots == null ? '' : String(l.playoff_spots),
    bestOf: String(l.best_of),
    matchFormat: l.match_format,
    rulesMd: l.rules_md,
  }
}

const intOrNull = (s: string) => (s.trim() === '' ? null : Number.parseInt(s, 10))

/** Arguments shared by create_league and update_league. */
export function formToArgs(v: LeagueFormValues) {
  return {
    p_name: v.name.trim(),
    p_pokemon_per_team: Number.parseInt(v.pokemonPerTeam, 10),
    p_max_players: intOrNull(v.maxPlayers),
    p_playoff_spots: intOrNull(v.playoffSpots),
    p_best_of: Number.parseInt(v.bestOf, 10),
    p_match_format: v.matchFormat,
    p_rules_md: v.rulesMd,
  }
}

/**
 * The league settings fields. `status` limits what can change (SPEC §4); undefined means
 * a new league. In an existing league the join password is optional (blank = keep it).
 */
export function LeagueFields({
  values,
  onChange,
  status,
}: {
  values: LeagueFormValues
  onChange: (v: LeagueFormValues) => void
  status?: LeagueStatus
}) {
  const set = (k: keyof LeagueFormValues) => (e: { target: { value: string } }) => onChange({ ...values, [k]: e.target.value })
  const locked = status === 'in_progress' || status === 'finished'
  const allLocked = status === 'finished'
  const isNew = status === undefined

  return (
    <div className="space-y-4">
      <Field label="League name">
        <Input value={values.name} onChange={set('name')} maxLength={60} required disabled={allLocked} />
      </Field>
      <Field
        label={isNew ? 'Join password' : 'New join password'}
        hint={isNew ? 'Players need the league code and this password to join.' : 'Leave blank to keep the current password.'}
      >
        <Input
          type="text"
          value={values.joinPassword}
          onChange={set('joinPassword')}
          minLength={4}
          required={isNew}
          disabled={locked}
          autoComplete="off"
        />
      </Field>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Pokémon per team">
          <Input type="number" min={1} max={30} value={values.pokemonPerTeam} onChange={set('pokemonPerTeam')} required disabled={locked} />
        </Field>
        <Field label="Max players" hint="Blank = no limit">
          <Input type="number" min={2} max={64} value={values.maxPlayers} onChange={set('maxPlayers')} disabled={locked} />
        </Field>
        <Field label="Best of">
          <Select value={values.bestOf} onChange={set('bestOf')} disabled={locked}>
            {[1, 3, 5, 7].map((n) => (
              <option key={n} value={n}>
                BO{n}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Playoff spots" hint="Blank = 4 if 8 or fewer teams, else 8. 0 hides the line.">
          <Input type="number" min={0} max={64} value={values.playoffSpots} onChange={set('playoffSpots')} disabled={allLocked} />
        </Field>
      </div>
      <Field label="Match format" hint="Shown on the league page, for example the regulation and bring/pick rules.">
        <Input value={values.matchFormat} onChange={set('matchFormat')} maxLength={200} disabled={locked} />
      </Field>
      <Field label="Rules" hint="Markdown: ## headings, **bold**, lists.">
        <Textarea value={values.rulesMd} onChange={set('rulesMd')} rows={12} className="font-mono text-sm" disabled={allLocked} />
      </Field>
    </div>
  )
}
