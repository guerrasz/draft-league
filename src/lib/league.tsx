import { createContext, useContext } from 'react'
import type { LeagueData, Team } from './types'

export interface LeagueContextValue {
  data: LeagueData
  reload: () => Promise<void>
  /** Spectator view through the public link: read-only, no user. */
  isPublic: boolean
  /** Base path for links inside this league: /l/<code> or /p/<token>. */
  base: string
  userId: string | null
  isAdmin: boolean
  myTeam: Team | undefined
  teamById: (id: string) => Team | undefined
}

export const LeagueContext = createContext<LeagueContextValue | null>(null)

export function useLeague(): LeagueContextValue {
  const ctx = useContext(LeagueContext)
  if (!ctx) throw new Error('useLeague must be used inside LeagueLayout')
  return ctx
}

export function formatDate(iso: string): string {
  // Dates without time ("2026-12-01") are calendar days; do not shift them by time zone.
  const d = iso.length === 10 ? new Date(`${iso}T12:00:00`) : new Date(iso)
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
}
