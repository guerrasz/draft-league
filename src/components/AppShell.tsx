import type { ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { ThemeToggle } from './ThemeToggle'

export function AppShell({ children }: { children: ReactNode }) {
  const { username, signOut } = useAuth()
  const navigate = useNavigate()

  return (
    <div className="min-h-dvh">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3">
          <Link to="/" className="flex items-center gap-2 font-semibold text-ink">
            {/* Same drawing as the site icon (public/favicon.svg). Fixed colours: the black stays black in dark mode. */}
            <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" className="size-7" />
            Draft League
          </Link>
          <div className="flex items-center gap-2 text-sm">
            <ThemeToggle />
            {username && (
              <>
                <span className="text-ink-2">{username}</span>
                <button
                  className="rounded-lg px-2 py-1 text-ink-3 hover:bg-surface-2 hover:text-ink"
                  onClick={async () => {
                    await signOut()
                    navigate('/login')
                  }}
                >
                  Log out
                </button>
              </>
            )}
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-6">{children}</main>
    </div>
  )
}
