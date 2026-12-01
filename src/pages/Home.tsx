import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Button, Card, ErrorBox, PageTitle, Spinner, StatusBadge } from '../components/ui'
import { useAuth } from '../lib/auth'
import { errorMessage, supabase } from '../lib/supabase'
import type { LeagueStatus } from '../lib/types'

interface Row {
  id: string
  code: string
  name: string
  status: LeagueStatus
  admin_id: string
}

export function Home() {
  const { userId } = useAuth()
  const [leagues, setLeagues] = useState<Row[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    supabase
      .from('leagues')
      .select('id, code, name, status, admin_id')
      .order('created_at', { ascending: false })
      .then(({ data, error }) => {
        if (error) setError(errorMessage(error))
        else setLeagues(data as Row[])
      })
  }, [userId])

  return (
    <div>
      <PageTitle
        action={
          <div className="flex gap-2">
            <Link to="/join">
              <Button variant="secondary">Join a league</Button>
            </Link>
            <Link to="/create">
              <Button>Create a league</Button>
            </Link>
          </div>
        }
      >
        My leagues
      </PageTitle>
      <ErrorBox message={error} />
      {!leagues && !error && <Spinner />}
      {leagues && leagues.length === 0 && (
        <Card className="text-center text-sm text-ink-2">
          You are not in any league yet. Create one, or join with the code and password your league admin gave you.
        </Card>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        {leagues?.map((l) => (
          <Link key={l.id} to={`/l/${l.code}`} className="block">
            <Card className="transition-shadow hover:shadow-md">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-semibold text-ink">{l.name}</div>
                  <div className="mt-0.5 text-xs text-ink-3">
                    Code {l.code} · {l.admin_id === userId ? 'You are the admin' : 'Player'}
                  </div>
                </div>
                <StatusBadge status={l.status} />
              </div>
            </Card>
          </Link>
        ))}
      </div>
    </div>
  )
}
