import { useEffect, useState } from 'react'

export type ThemePreference = 'system' | 'light' | 'dark'

const STORAGE_KEY = 'theme'
const media = () => window.matchMedia('(prefers-color-scheme: dark)')

export function readPreference(): ThemePreference {
  try {
    const v = localStorage.getItem(STORAGE_KEY)
    if (v === 'light' || v === 'dark' || v === 'system') return v
  } catch {
    // Storage blocked (private mode): fall back to the device setting.
  }
  return 'system'
}

function savePreference(p: ThemePreference) {
  try {
    if (p === 'system') localStorage.removeItem(STORAGE_KEY)
    else localStorage.setItem(STORAGE_KEY, p)
  } catch {
    // Not saved; the choice lasts for this page view only.
  }
}

export function applyTheme(p: ThemePreference) {
  const dark = p === 'dark' || (p === 'system' && media().matches)
  document.documentElement.dataset.theme = dark ? 'dark' : 'light'
}

/** Theme preference with persistence; follows the device setting while set to "system". */
export function useTheme(): [ThemePreference, (p: ThemePreference) => void] {
  const [pref, setPref] = useState<ThemePreference>(readPreference)

  useEffect(() => {
    applyTheme(pref)
    if (pref !== 'system') return
    const mq = media()
    const onChange = () => applyTheme('system')
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [pref])

  return [
    pref,
    (p) => {
      savePreference(p)
      setPref(p)
    },
  ]
}
