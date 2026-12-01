import { useEffect, useState } from 'react'
import { imageUrl } from '../lib/supabase'
import { spriteUrls } from '../lib/sprites'

function Placeholder({ size }: { size: number }) {
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true" className="text-ink-3/50">
      <circle cx="32" cy="32" r="28" fill="none" stroke="currentColor" strokeWidth="4" />
      <path d="M4 32h56" stroke="currentColor" strokeWidth="4" />
      <circle cx="32" cy="32" r="8" fill="var(--color-surface)" stroke="currentColor" strokeWidth="4" />
    </svg>
  )
}

/** Uploaded image if there is one, otherwise a sprite looked up from the name, otherwise a placeholder. */
export function PokemonImage({ name, imagePath, size = 72 }: { name: string; imagePath: string | null; size?: number }) {
  const sources = imagePath ? [imageUrl(imagePath)] : spriteUrls(name)
  // A new key remounts the image, so the fallback chain restarts when the name changes.
  return <FallbackImage key={sources.join('|')} sources={sources} name={name} size={size} uploaded={!!imagePath} />
}

function FallbackImage({ sources, name, size, uploaded }: { sources: string[]; name: string; size: number; uploaded: boolean }) {
  const [index, setIndex] = useState(0)
  const src = sources[index]
  return (
    <div className="flex items-center justify-center" style={{ width: size, height: size }}>
      {src ? (
        <img
          src={src}
          alt={name}
          loading="lazy"
          onError={() => setIndex((i) => i + 1)}
          className={`max-h-full max-w-full object-contain ${uploaded ? '' : '[image-rendering:pixelated]'}`}
        />
      ) : (
        <Placeholder size={Math.round(size * 0.7)} />
      )}
    </div>
  )
}

export function TeamLogo({ path, name, size = 40 }: { path: string; name: string; size?: number }) {
  return (
    <img
      src={imageUrl(path)}
      alt={`${name} logo`}
      width={size}
      height={size}
      className="shrink-0 rounded-lg border border-line bg-surface-2 object-cover"
      style={{ width: size, height: size }}
    />
  )
}

/** File input with a preview. */
export function ImagePicker({
  file,
  onChange,
  currentUrl,
  label = 'Choose image',
}: {
  file: File | null
  onChange: (f: File | null) => void
  currentUrl?: string | null
  label?: string
}) {
  const [preview, setPreview] = useState<string | null>(null)
  useEffect(() => {
    if (!file) {
      setPreview(null)
      return
    }
    const url = URL.createObjectURL(file)
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [file])

  const shown = preview ?? currentUrl
  return (
    <div className="flex items-center gap-3">
      <div className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-dashed border-line bg-surface-2">
        {shown ? <img src={shown} alt="" className="size-full object-cover" /> : <span className="text-xs text-ink-3">None</span>}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <label className="inline-flex min-h-10 cursor-pointer items-center rounded-lg border border-line bg-surface px-3 text-sm font-medium text-ink hover:bg-surface-2">
          {label}
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            className="sr-only"
            onChange={(e) => {
              onChange(e.target.files?.[0] ?? null)
              // Allow choosing the same file again later.
              e.target.value = ''
            }}
          />
        </label>
        {file && (
          <button type="button" className="text-sm text-ink-3 underline" onClick={() => onChange(null)}>
            Clear
          </button>
        )}
      </div>
    </div>
  )
}
