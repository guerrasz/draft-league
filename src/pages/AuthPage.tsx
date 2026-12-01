import { useState, type FormEvent } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { Button, Card, ErrorBox, Field, Input } from '../components/ui'
import { useAuth } from '../lib/auth'
import { errorMessage } from '../lib/supabase'

export function AuthPage({ mode }: { mode: 'login' | 'register' }) {
  const { userId, signIn, signUp } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const from = (location.state as { from?: string } | null)?.from ?? '/'
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  if (userId) return <Navigate to={from} replace />

  const isRegister = mode === 'register'

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    if (isRegister && password !== confirm) {
      setError('The passwords do not match.')
      return
    }
    setBusy(true)
    try {
      if (isRegister) await signUp(username, password)
      else await signIn(username, password)
      navigate(from, { replace: true })
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mx-auto max-w-sm pt-6">
      <Card>
        <h1 className="mb-1 text-xl font-semibold">{isRegister ? 'Create an account' : 'Log in'}</h1>
        <p className="mb-5 text-sm text-ink-3">
          {isRegister ? 'Just a username and a password.' : 'Welcome back, trainer.'}
        </p>
        <form onSubmit={submit} className="space-y-4">
          <Field label="Username" hint={isRegister ? '3–20 characters: letters, digits and _' : undefined}>
            <Input
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              required
            />
          </Field>
          <Field label="Password" hint={isRegister ? 'At least 8 characters' : undefined}>
            <Input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete={isRegister ? 'new-password' : 'current-password'}
              required
            />
          </Field>
          {isRegister && (
            <Field label="Repeat password">
              <Input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" required />
            </Field>
          )}
          <ErrorBox message={error} />
          <Button type="submit" busy={busy} className="w-full">
            {isRegister ? 'Create account' : 'Log in'}
          </Button>
        </form>
        <p className="mt-5 text-center text-sm text-ink-3">
          {isRegister ? (
            <>
              Already have an account? <Link to="/login" state={location.state} className="text-accent underline">Log in</Link>
            </>
          ) : (
            <>
              New here? <Link to="/register" state={location.state} className="text-accent underline">Create an account</Link>
            </>
          )}
        </p>
        {!isRegister && (
          <p className="mt-2 text-center text-xs text-ink-3">Forgot your password? Ask the site owner to reset it.</p>
        )}
      </Card>
    </div>
  )
}
