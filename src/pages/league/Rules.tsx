import Markdown from 'react-markdown'
import { Card, PageTitle } from '../../components/ui'
import { useLeague } from '../../lib/league'

export function Rules() {
  const { data } = useLeague()
  const { league } = data
  return (
    <>
      <PageTitle>Rules</PageTitle>
      <Card>
        <dl className="mb-5 grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
          <div>
            <dt className="text-ink-3">Match format</dt>
            <dd className="font-medium">{league.match_format || `BO${league.best_of}`}</dd>
          </div>
          <div>
            <dt className="text-ink-3">Pokémon per team</dt>
            <dd className="font-medium">{league.pokemon_per_team}</dd>
          </div>
          <div>
            <dt className="text-ink-3">Max players</dt>
            <dd className="font-medium">{league.max_players ?? 'No limit'}</dd>
          </div>
        </dl>
        {league.rules_md.trim() ? (
          <div className="markdown text-sm leading-relaxed text-ink">
            {/* react-markdown does not render raw HTML, so admin-written rules cannot inject scripts. */}
            <Markdown>{league.rules_md}</Markdown>
          </div>
        ) : (
          <p className="text-sm text-ink-3">The admin has not written any rules yet.</p>
        )}
      </Card>
    </>
  )
}
