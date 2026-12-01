// Integration test of the database rules (RLS, functions, triggers) against a local Supabase.
// Run with: npx supabase start && npm run test:db
// Reads VITE_SUPABASE_URL and VITE_SUPABASE_KEY from .env.local. Never point this at production:
// it creates users and leagues.
import { createClient } from '@supabase/supabase-js'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { before, test } from 'node:test'

const env = Object.fromEntries(
  readFileSync(new URL('../.env.local', import.meta.url), 'utf8')
    .split('\n')
    .filter((l) => l.includes('=') && !l.startsWith('#'))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]),
)
const URL_ = env.VITE_SUPABASE_URL
const KEY = env.VITE_SUPABASE_KEY
assert.ok(/^http:\/\/(127\.0\.0\.1|localhost)/.test(URL_), 'db tests only run against a local Supabase')

const run = Math.random().toString(36).slice(2, 7)
const client = () => createClient(URL_, KEY, { auth: { persistSession: false, autoRefreshToken: false } })
const PNG = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0))

async function user(name) {
  const c = client()
  const username = `${name}_${run}`
  const { data, error } = await c.auth.signUp({
    email: `${username}@users.draftleague.local`,
    password: 'password123',
    options: { data: { username } },
  })
  assert.ifError(error)
  return { c, id: data.user.id, username }
}

async function ok(promise) {
  const { data, error } = await promise
  assert.ifError(error)
  return data
}

async function fails(promise, pattern) {
  const { error } = await promise
  assert.ok(error, `expected an error matching ${pattern}`)
  if (pattern) assert.match(error.message, pattern)
}

async function makeTeam(u, leagueId, name) {
  const teamId = crypto.randomUUID()
  const path = `${leagueId}/${teamId}/logo.png`
  await ok(u.c.storage.from('images').upload(path, new Blob([PNG], { type: 'image/png' })))
  await ok(u.c.from('teams').insert({ id: teamId, league_id: leagueId, owner_id: u.id, name, logo_path: path }))
  return teamId
}

const s = {}

before(async () => {
  s.admin = await user('admin')
  s.p1 = await user('ash')
  s.p2 = await user('misty')
  s.p3 = await user('brock')
  s.outsider = await user('gary')
})

test('accounts: invalid usernames and duplicate usernames are refused', async () => {
  const c = client()
  const bad = await c.auth.signUp({ email: `x@users.draftleague.local`, password: 'password123', options: { data: { username: 'Bad Name!' } } })
  assert.ok(bad.error, 'invalid username must fail')
  const dup = await client().auth.signUp({
    email: `${s.p1.username}@users.draftleague.local`, password: 'password123', options: { data: { username: s.p1.username } },
  })
  assert.ok(dup.error || !dup.data.session, 'duplicate username must not get a session')
})

test('create and join a league', async () => {
  s.code = await ok(s.admin.c.rpc('create_league', {
    p_name: `Test League ${run}`, p_join_password: 'pika', p_pokemon_per_team: 2, p_max_players: 3,
    p_playoff_spots: null, p_best_of: 3, p_match_format: 'BO3', p_rules_md: '# Rules',
  }))
  assert.match(s.code, /^[A-Z0-9]{6}$/)
  const league = await ok(s.admin.c.rpc('get_league', { p_code: s.code }))
  s.leagueId = league.league.id
  assert.equal(league.league.status, 'new')
  assert.equal(league.members.length, 1, 'admin is a member')
  assert.equal(league.league.join_password_hash, undefined)

  await fails(s.p1.c.rpc('join_league', { p_code: s.code, p_password: 'wrong' }), /Wrong league code or password/)
  await fails(s.p1.c.rpc('join_league', { p_code: 'ZZZZZZ', p_password: 'pika' }), /Wrong league code or password/)
  assert.equal(await ok(s.p1.c.rpc('join_league', { p_code: s.code.toLowerCase(), p_password: 'pika' })), s.code)
  await ok(s.p2.c.rpc('join_league', { p_code: s.code, p_password: 'pika' }))
  await ok(s.p3.c.rpc('join_league', { p_code: s.code, p_password: 'pika' }))
  await fails(s.outsider.c.rpc('join_league', { p_code: s.code, p_password: 'pika' }), /full/)
})

test('non-members cannot read the league; nobody can read join passwords', async () => {
  await fails(s.outsider.c.rpc('get_league', { p_code: s.code }), /not a member/)
  assert.deepEqual(await ok(s.outsider.c.from('leagues').select('id').eq('id', s.leagueId)), [])
  const secrets = await s.admin.c.from('league_secrets').select('*')
  assert.ok(secrets.error || secrets.data.length === 0)
  const anon = client()
  const anonRead = await anon.from('leagues').select('id')
  assert.ok(anonRead.error || anonRead.data.length === 0)
})

test('teams: one per player, unique names, players cannot touch other teams', async () => {
  s.t1 = await makeTeam(s.p1, s.leagueId, 'Pallet Town')
  s.t2 = await makeTeam(s.p2, s.leagueId, 'Cerulean')
  await fails(s.p1.c.from('teams').insert({ league_id: s.leagueId, owner_id: s.p1.id, name: 'Second', logo_path: 'x' }), /teams_league_id_owner_id_key|duplicate/)
  await assert.rejects(makeTeam(s.p3, s.leagueId, 'pallet town'))
  const upd = await ok(s.p3.c.from('teams').update({ name: 'Hacked' }).eq('id', s.t1).select())
  assert.equal(upd.length, 0, 'update of another player team matches no rows')
  await fails(s.p3.c.storage.from('images').upload(`${s.leagueId}/${s.t1}/evil.png`, new Blob([PNG], { type: 'image/png' })))
  await fails(s.outsider.c.storage.from('images').upload(`${s.leagueId}/${crypto.randomUUID()}/x.png`, new Blob([PNG], { type: 'image/png' })))
})

test('rosters: only while drafting, size limit, no duplicates, forms are distinct', async () => {
  await fails(s.p1.c.from('team_pokemon').insert({ team_id: s.t1, name: 'Floette' }), /row-level security/)
  await ok(s.admin.c.rpc('set_league_status', { p_league_id: s.leagueId, p_status: 'drafting' }))

  await ok(s.p1.c.from('team_pokemon').insert({ team_id: s.t1, name: 'Floette', position: 1 }))
  await ok(s.p2.c.from('team_pokemon').insert({ team_id: s.t2, name: 'Mega Floette', position: 1 }))
  await fails(s.p2.c.from('team_pokemon').insert({ team_id: s.t2, name: ' floette ' }), /already on team "Pallet Town"/)
  await fails(s.p1.c.from('team_pokemon').insert({ team_id: s.t1, name: 'mega-floette' }), /already on team "Cerulean"/)
  await ok(s.p1.c.from('team_pokemon').insert({ team_id: s.t1, name: 'Garchomp', position: 2 }))
  await fails(s.p1.c.from('team_pokemon').insert({ team_id: s.t1, name: 'Gengar' }), /already has 2 Pokémon/)
  await fails(s.p1.c.from('team_pokemon').insert({ team_id: s.t2, name: 'Gengar' }), /row-level security/)
  const gone = await ok(s.p1.c.from('team_pokemon').delete().eq('team_id', s.t2).select())
  assert.equal(gone.length, 0, 'players cannot delete from other teams')
})

test('season start needs complete teams; admin can remove a teamless player', async () => {
  const problems = await ok(s.admin.c.rpc('season_start_problems', { p_league_id: s.leagueId }))
  assert.ok(problems.some((p) => p.includes(s.p3.username) && p.includes('no team')), JSON.stringify(problems))
  await fails(s.admin.c.rpc('set_league_status', { p_league_id: s.leagueId, p_status: 'in_progress' }), /complete team/)
  await fails(s.p1.c.rpc('set_league_status', { p_league_id: s.leagueId, p_status: 'in_progress' }), /Only the league admin/)
  await fails(s.admin.c.rpc('set_league_status', { p_league_id: s.leagueId, p_status: 'finished' }), /one step/)

  await fails(s.p1.c.rpc('remove_member', { p_league_id: s.leagueId, p_user_id: s.p3.id }), /Only the league admin/)
  await ok(s.admin.c.rpc('remove_member', { p_league_id: s.leagueId, p_user_id: s.p3.id }))
  await fails(s.admin.c.rpc('remove_member', { p_league_id: s.leagueId, p_user_id: s.p1.id }), /has a team/)

  // Admin plays too: their team must be complete as well.
  s.ta = await makeTeam(s.admin, s.leagueId, 'Admin Squad')
  await ok(s.admin.c.from('team_pokemon').insert({ team_id: s.ta, name: 'Pikachu' }))
  await ok(s.admin.c.from('team_pokemon').insert({ team_id: s.ta, name: 'Raichu' }))
  await fails(s.admin.c.rpc('set_league_status', { p_league_id: s.leagueId, p_status: 'in_progress' }), /complete team/)
  await ok(s.p2.c.from('team_pokemon').insert({ team_id: s.t2, name: 'Starmie' }))
  assert.deepEqual(await ok(s.admin.c.rpc('season_start_problems', { p_league_id: s.leagueId })), [])
  await ok(s.admin.c.rpc('set_league_status', { p_league_id: s.leagueId, p_status: 'in_progress' }))
})

test('in progress: rosters locked, joining closed, settings limited', async () => {
  await fails(s.p1.c.from('team_pokemon').delete().eq('team_id', s.t1).select().then((r) => (r.data?.length === 0 ? { error: { message: 'no rows' } } : r)), /no rows/)
  await fails(s.outsider.c.rpc('join_league', { p_code: s.code, p_password: 'pika' }), /no longer accepting|full/)
  await fails(s.admin.c.rpc('update_league', {
    p_league_id: s.leagueId, p_name: 'Renamed', p_pokemon_per_team: 3, p_max_players: 3, p_playoff_spots: null,
    p_best_of: 3, p_match_format: 'BO3', p_rules_md: '# Rules',
  }), /only the name, rules and playoff spots/)
  await ok(s.admin.c.rpc('update_league', {
    p_league_id: s.leagueId, p_name: 'Renamed', p_pokemon_per_team: 2, p_max_players: 3, p_playoff_spots: 2,
    p_best_of: 3, p_match_format: 'BO3', p_rules_md: '# New rules',
  }))
  // Team rename still allowed.
  await ok(s.p1.c.from('teams').update({ name: 'Pallet Town FC' }).eq('id', s.t1))
})

test('matches: admin only, valid BO3 scores, teams from this league', async () => {
  await fails(s.p1.c.from('matches').insert({ league_id: s.leagueId, team_a_id: s.t1, team_b_id: s.t2, games_a: 2, games_b: 0 }), /row-level security/)
  await fails(s.admin.c.from('matches').insert({ league_id: s.leagueId, team_a_id: s.t1, team_b_id: s.t2, games_a: 2, games_b: 2 }), /Invalid score/)
  await fails(s.admin.c.from('matches').insert({ league_id: s.leagueId, team_a_id: s.t1, team_b_id: s.t2, games_a: 1, games_b: 0 }), /Invalid score/)
  await fails(s.admin.c.from('matches').insert({ league_id: s.leagueId, team_a_id: s.t1, team_b_id: s.t1, games_a: 2, games_b: 0 }), /belong to this league|check/)
  const [m] = await ok(s.admin.c.from('matches').insert({ league_id: s.leagueId, team_a_id: s.t1, team_b_id: s.t2, games_a: 2, games_b: 1 }).select())
  await ok(s.admin.c.from('matches').update({ games_a: 2, games_b: 0, note: 'fixed' }).eq('id', m.id))
  s.matchTeam = s.t1
  await ok(s.admin.c.from('matches').insert({ league_id: s.leagueId, team_a_id: s.ta, team_b_id: s.t2, games_a: 0, games_b: 2, stage: 'playoff' }))
})

test('removing a team with matches is refused', async () => {
  await fails(s.admin.c.rpc('remove_team', { p_team_id: s.t1 }), /recorded matches/)
})

test('admin swap is logged; players cannot swap', async () => {
  const league = await ok(s.admin.c.rpc('get_league', { p_code: s.code }))
  const garchomp = league.teams.find((t) => t.id === s.t1).pokemon.find((p) => p.name === 'Garchomp')
  await fails(s.p1.c.rpc('swap_pokemon', { p_pokemon_id: garchomp.id, p_new_name: 'Dragapult', p_new_image_path: null }), /Only the league admin/)
  await fails(s.admin.c.rpc('swap_pokemon', { p_pokemon_id: garchomp.id, p_new_name: 'Starmie', p_new_image_path: null }), /already on team/)
  await ok(s.admin.c.rpc('swap_pokemon', { p_pokemon_id: garchomp.id, p_new_name: 'Dragapult', p_new_image_path: null }))
  const after = await ok(s.p2.c.rpc('get_league', { p_code: s.code }))
  assert.equal(after.roster_changes.length, 1)
  assert.equal(after.roster_changes[0].old_name, 'Garchomp')
  assert.ok(after.teams.find((t) => t.id === s.t1).pokemon.some((p) => p.name === 'Dragapult'))
})

test('public link: off by default, read-only data, can be regenerated and turned off', async () => {
  const anon = client()
  await fails(anon.rpc('get_public_league', { p_token: 'nope' }), /does not exist/)
  await fails(s.p1.c.rpc('set_public_link', { p_league_id: s.leagueId, p_enabled: true }), /Only the league admin/)
  const token = await ok(s.admin.c.rpc('set_public_link', { p_league_id: s.leagueId, p_enabled: true }))
  const pub = await ok(anon.rpc('get_public_league', { p_token: token }))
  assert.equal(pub.league.name, 'Renamed')
  assert.equal(pub.league.public_token, null)
  assert.equal(pub.league.admin_id, null)
  assert.equal(pub.members.length, 0)
  assert.equal(pub.teams.length, 3)
  assert.ok(pub.teams.every((t) => t.owner_id === null))
  assert.equal(pub.matches.length, 2)

  const token2 = await ok(s.admin.c.rpc('set_public_link', { p_league_id: s.leagueId, p_enabled: true }))
  assert.notEqual(token, token2)
  await fails(anon.rpc('get_public_league', { p_token: token }), /does not exist/)
  await ok(s.admin.c.rpc('set_public_link', { p_league_id: s.leagueId, p_enabled: false }))
  await fails(anon.rpc('get_public_league', { p_token: token2 }), /does not exist/)
})

test('finished: everything read-only; one step back reopens results', async () => {
  await ok(s.admin.c.rpc('set_league_status', { p_league_id: s.leagueId, p_status: 'finished' }))
  await fails(s.admin.c.from('matches').insert({ league_id: s.leagueId, team_a_id: s.t1, team_b_id: s.t2, games_a: 2, games_b: 0 }), /row-level security/)
  const upd = await ok(s.p1.c.from('teams').update({ name: 'Late rename' }).eq('id', s.t1).select())
  assert.equal(upd.length, 0)
  await fails(s.admin.c.rpc('update_league', {
    p_league_id: s.leagueId, p_name: 'X', p_pokemon_per_team: 2, p_max_players: 3, p_playoff_spots: 2,
    p_best_of: 3, p_match_format: 'BO3', p_rules_md: '',
  }), /finished/)
  await ok(s.admin.c.rpc('set_league_status', { p_league_id: s.leagueId, p_status: 'in_progress' }))
  await ok(s.admin.c.from('matches').insert({ league_id: s.leagueId, team_a_id: s.t1, team_b_id: s.ta, games_a: 2, games_b: 1 }))
})

test('delete league: admin only, name must match, everything goes', async () => {
  // The main test league: has teams, rosters, matches, a swap and images.
  await fails(s.p1.c.rpc('delete_league', { p_league_id: s.leagueId, p_confirm_name: 'Renamed' }), /Only the league admin/)
  await fails(s.admin.c.rpc('delete_league', { p_league_id: s.leagueId, p_confirm_name: 'renamed' }), /does not match/)
  const files = await ok(s.admin.c.storage.from('images').list(`${s.leagueId}/${s.t2}`))
  assert.ok(files.length > 0, 'team logo exists before delete')

  // Like the app: remove the images first (needs admin rights in a league that still exists).
  for (const folder of await ok(s.admin.c.storage.from('images').list(s.leagueId))) {
    const inner = await ok(s.admin.c.storage.from('images').list(`${s.leagueId}/${folder.name}`))
    await ok(s.admin.c.storage.from('images').remove(inner.map((f) => `${s.leagueId}/${folder.name}/${f.name}`)))
  }
  assert.deepEqual(await ok(s.admin.c.storage.from('images').list(s.leagueId)), [])

  await ok(s.admin.c.rpc('delete_league', { p_league_id: s.leagueId, p_confirm_name: ' Renamed ' }))
  await fails(s.admin.c.rpc('get_league', { p_code: s.code }), /not a member/)
  await fails(s.p2.c.rpc('get_league', { p_code: s.code }), /not a member/)
  assert.deepEqual(await ok(s.p2.c.from('teams').select('id').eq('league_id', s.leagueId)), [])
  assert.deepEqual(await ok(s.p2.c.from('team_pokemon').select('id').eq('league_id', s.leagueId)), [])
  assert.deepEqual(await ok(s.p2.c.from('matches').select('id').eq('league_id', s.leagueId)), [])
  // Anonymous callers cannot use the function at all.
  await fails(client().rpc('delete_league', { p_league_id: s.leagueId, p_confirm_name: 'x' }))
})

test('removing a team without matches cleans up membership', async () => {
  const league2 = await ok(s.admin.c.rpc('create_league', {
    p_name: `Second ${run}`, p_join_password: 'pika', p_pokemon_per_team: 6, p_max_players: null,
    p_playoff_spots: null, p_best_of: 3, p_match_format: '', p_rules_md: '',
  }))
  await ok(s.p3.c.rpc('join_league', { p_code: league2, p_password: 'pika' }))
  const { league } = await ok(s.p3.c.rpc('get_league', { p_code: league2 }))
  const team = await makeTeam(s.p3, league.id, 'Pewter')
  const leagueId = await ok(s.admin.c.rpc('remove_team', { p_team_id: team }))
  assert.equal(leagueId, league.id)
  await fails(s.p3.c.rpc('get_league', { p_code: league2 }), /not a member/)
  // Admin can clean up the removed team's images.
  const files = await ok(s.admin.c.storage.from('images').list(`${league.id}/${team}`))
  assert.equal(files.length, 1)
  await ok(s.admin.c.storage.from('images').remove(files.map((f) => `${league.id}/${team}/${f.name}`)))
})
