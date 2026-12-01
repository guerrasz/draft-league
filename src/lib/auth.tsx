import type { Session } from '@supabase/supabase-js'
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { supabase, usernameToEmail } from './supabase'

export const USERNAME_RE = /^[a-z0-9_]{3,20}$/

interface AuthState {
  loading: boolean
  userId: string | null
  username: string | null
  signIn: (username: string, password: string) => Promise<void>
  signUp: (username: string, password: string) => Promise<void>
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthState | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setLoading(false)
    })
    const { data } = supabase.auth.onAuthStateChange((_event, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])

  const value: AuthState = {
    loading,
    userId: session?.user.id ?? null,
    username: (session?.user.user_metadata?.username as string | undefined) ?? null,
    async signIn(username, password) {
      const { error } = await supabase.auth.signInWithPassword({ email: usernameToEmail(username), password })
      if (error) throw error
    },
    async signUp(username, password) {
      const name = username.trim().toLowerCase()
      if (!USERNAME_RE.test(name)) {
        throw new Error('Usernames are 3–20 characters: letters, digits and _.')
      }
      if (password.length < 8) throw new Error('The password must have at least 8 characters.')
      const { data, error } = await supabase.auth.signUp({
        email: usernameToEmail(name),
        password,
        options: { data: { username: name } },
      })
      if (error) throw error
      // With email confirmation off, sign-up returns a session. A taken username returns no
      // session and no error (Supabase hides which emails exist).
      if (!data.session) throw new Error('That username is taken.')
    },
    async signOut() {
      await supabase.auth.signOut()
    },
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider')
  return ctx
}
