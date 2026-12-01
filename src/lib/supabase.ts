import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
// The publishable ("anon") key. It is public by design: row-level security protects the data.
const key = import.meta.env.VITE_SUPABASE_KEY as string | undefined

if (!url || !key) {
  throw new Error('VITE_SUPABASE_URL and VITE_SUPABASE_KEY must be set. See README.md.')
}

export const supabase = createClient(url, key)

// Supabase Auth logs in by email. Each username maps to an address on a domain that
// receives no mail; users only ever see their username (SPEC §9).
const AUTH_EMAIL_DOMAIN = (import.meta.env.VITE_AUTH_EMAIL_DOMAIN as string | undefined) || 'users.draftleague.local'

export function usernameToEmail(username: string): string {
  return `${username.trim().toLowerCase()}@${AUTH_EMAIL_DOMAIN}`
}

export function imageUrl(path: string): string {
  return supabase.storage.from('images').getPublicUrl(path).data.publicUrl
}

/** Turns Supabase/Postgres errors into a sentence a player can act on. */
export function errorMessage(error: unknown): string {
  if (!error) return 'Something went wrong.'
  const e = error as { message?: string; code?: string; details?: string }
  const msg = e.message ?? String(error)

  if (msg.includes('Invalid login credentials')) return 'Wrong username or password.'
  if (msg.includes('User already registered') || msg.includes('already been registered')) {
    return 'That username is taken.'
  }
  if (msg.includes('Database error saving new user')) return 'That username is not allowed.'
  if (msg.includes('Password should be at least')) return 'The password must have at least 8 characters.'
  if (e.code === '23505' && msg.includes('teams_league_name_key')) return 'Another team in this league already has that name.'
  if (e.code === '23505' && msg.includes('teams_league_id_owner_id_key')) return 'You already have a team in this league.'
  if (e.code === '23505' && msg.includes('team_pokemon_league_name_key')) return 'That Pokémon is already on a team in this league.'
  if (e.code === '42501' || msg.includes('row-level security')) return 'You are not allowed to do that right now.'
  if (msg.includes('Failed to fetch')) return 'Cannot reach the server. Check your connection.'
  return msg
}
