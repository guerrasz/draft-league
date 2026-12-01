export type LeagueStatus = 'new' | 'drafting' | 'in_progress' | 'finished'
export type MatchStage = 'regular' | 'playoff'

export const STATUS_ORDER: LeagueStatus[] = ['new', 'drafting', 'in_progress', 'finished']

export const STATUS_LABEL: Record<LeagueStatus, string> = {
  new: 'New',
  drafting: 'Drafting',
  in_progress: 'In progress',
  finished: 'Finished',
}

export interface League {
  id: string
  code: string
  name: string
  /** null in the public view */
  admin_id: string | null
  admin_username: string
  status: LeagueStatus
  pokemon_per_team: number
  max_players: number | null
  playoff_spots: number | null
  best_of: number
  match_format: string
  rules_md: string
  /** null in the public view, or when the public link is off */
  public_token: string | null
  created_at: string
}

export interface Member {
  user_id: string
  username: string
  joined_at: string
}

export interface Pokemon {
  id: string
  name: string
  position: number
  image_path: string | null
}

export interface Team {
  id: string
  name: string
  logo_path: string
  created_at: string
  /** null in the public view */
  owner_id: string | null
  owner_username: string
  pokemon: Pokemon[]
}

export interface Match {
  id: string
  league_id: string
  team_a_id: string
  team_b_id: string
  games_a: number
  games_b: number
  stage: MatchStage
  played_on: string
  replay_urls: string[]
  note: string
  created_at: string
  updated_at: string
}

export interface RosterChange {
  id: string
  team_id: string
  old_name: string
  new_name: string
  changed_at: string
}

/** What get_league / get_public_league return. */
export interface LeagueData {
  league: League
  members: Member[]
  teams: Team[]
  matches: Match[]
  roster_changes: RosterChange[]
}
