import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { emptyLeagueForm, formToArgs, LeagueFields } from '../components/LeagueForm'
import { Button, Card, ErrorBox } from '../components/ui'
import { errorMessage, supabase } from '../lib/supabase'

export function CreateLeague() {
  const navigate = useNavigate()
  const [values, setValues] = useState(emptyLeagueForm)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setBusy(true)
    const { data, error } = await supabase.rpc('create_league', {
      ...formToArgs(values),
      p_join_password: values.joinPassword,
    })
    setBusy(false)
    if (error) setError(errorMessage(error))
    else navigate(`/l/${data as string}`)
  }

  return (
    <div className="mx-auto max-w-2xl">
      <Card>
        <h1 className="mb-1 text-xl font-semibold">Create a league</h1>
        <p className="mb-5 text-sm text-ink-3">
          You will be the league admin. You can create your own team later if you want to play too.
        </p>
        <form onSubmit={submit} className="space-y-5">
          <LeagueFields values={values} onChange={setValues} />
          <ErrorBox message={error} />
          <Button type="submit" busy={busy} className="w-full sm:w-auto">
            Create league
          </Button>
        </form>
      </Card>
    </div>
  )
}
