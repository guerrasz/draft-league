import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button, Card, ErrorBox, Field, Input } from '../components/ui'
import { errorMessage, supabase } from '../lib/supabase'

export function JoinLeague() {
  const navigate = useNavigate()
  const [code, setCode] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setBusy(true)
    const { data, error } = await supabase.rpc('join_league', { p_code: code, p_password: password })
    setBusy(false)
    if (error) setError(errorMessage(error))
    else navigate(`/l/${data as string}`)
  }

  return (
    <div className="mx-auto max-w-sm">
      <Card>
        <h1 className="mb-1 text-xl font-semibold">Join a league</h1>
        <p className="mb-5 text-sm text-ink-3">Ask your league admin for the league code and password.</p>
        <form onSubmit={submit} className="space-y-4">
          <Field label="League code">
            <Input
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="K7Q2MX"
              maxLength={6}
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              className="font-mono tracking-widest"
              required
            />
          </Field>
          <Field label="League password">
            <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="off" required />
          </Field>
          <ErrorBox message={error} />
          <Button type="submit" busy={busy} className="w-full">
            Join
          </Button>
        </form>
      </Card>
    </div>
  )
}
