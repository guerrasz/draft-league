import { Link } from 'react-router-dom'
import { PokemonImage, TeamLogo } from '../../components/images'
import { Button, Card, PageTitle } from '../../components/ui'
import { useLeague } from '../../lib/league'

export function Teams() {
  const { data, base, isAdmin, myTeam } = useLeague()
  const { league, teams } = data
  const canCreateOwnTeam = isAdmin && !myTeam && (league.status === 'new' || league.status === 'drafting')

  return (
    <>
      <PageTitle
        action={
          canCreateOwnTeam && (
            <Link to={`${base}/new-team`}>
              <Button variant="secondary">Create my team</Button>
            </Link>
          )
        }
      >
        Teams
      </PageTitle>
      {teams.length === 0 && <Card className="text-sm text-ink-3">No teams yet.</Card>}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {teams.map((t) => (
          <Link key={t.id} to={`${base}/teams/${t.id}`}>
            <Card className="h-full transition-shadow hover:shadow-md">
              <div className="flex items-center gap-3">
                <TeamLogo path={t.logo_path} name={t.name} size={56} />
                <div className="min-w-0">
                  <div className="truncate font-semibold">{t.name}</div>
                  <div className="text-xs text-ink-3">
                    {t.owner_username} · {t.pokemon.length}/{league.pokemon_per_team} Pokémon
                  </div>
                </div>
              </div>
              {t.pokemon.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-0.5">
                  {t.pokemon.map((p) => (
                    <PokemonImage key={p.id} name={p.name} imagePath={p.image_path} size={36} />
                  ))}
                </div>
              )}
            </Card>
          </Link>
        ))}
      </div>
    </>
  )
}
