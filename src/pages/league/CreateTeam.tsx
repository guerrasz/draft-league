import { useState, type FormEvent } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { ImagePicker } from '../../components/images'
import { Button, Card, ErrorBox, Field, Input } from '../../components/ui'
import { deleteImages, uploadImage } from '../../lib/images'
import { useLeague } from '../../lib/league'
import { errorMessage, supabase } from '../../lib/supabase'

export function CreateTeam() {
  const { data, reload, base, userId, myTeam, isAdmin } = useLeague()
  const navigate = useNavigate()
  const { league } = data
  const [name, setName] = useState('')
  const [logo, setLogo] = useState<File | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  if (myTeam) return <Navigate to={`${base}/teams/${myTeam.id}`} replace />
  const open = league.status === 'new' || league.status === 'drafting'
  if (!open) return <Navigate to={base} replace />

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    if (!logo) {
      setError('A team logo is required.')
      return
    }
    setBusy(true)
    const teamId = crypto.randomUUID()
    let logoPath: string | null = null
    try {
      logoPath = await uploadImage(league.id, teamId, logo)
      const { error } = await supabase
        .from('teams')
        .insert({ id: teamId, league_id: league.id, owner_id: userId, name: name.trim(), logo_path: logoPath })
      if (error) throw error
      await reload()
      navigate(`${base}/teams/${teamId}`, { replace: true })
    } catch (err) {
      await deleteImages([logoPath])
      setError(errorMessage(err))
      setBusy(false)
    }
  }

  return (
    <div className="mx-auto max-w-md">
      <Card>
        <h2 className="mb-1 text-xl font-semibold">Create your team</h2>
        <p className="mb-5 text-sm text-ink-3">
          {isAdmin
            ? 'As the admin, a team is optional. Create one if you are playing too.'
            : 'Every player needs a team with a name and a logo. You add your Pokémon once the draft starts.'}
        </p>
        <form onSubmit={submit} className="space-y-4">
          <Field label="Team name">
            <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} required />
          </Field>
          <Field label="Team logo" hint="PNG, JPEG, WebP or GIF. It is resized to 512 px.">
            <ImagePicker file={logo} onChange={setLogo} label="Choose logo" />
          </Field>
          <ErrorBox message={error} />
          <Button type="submit" busy={busy} className="w-full">
            Create team
          </Button>
        </form>
      </Card>
    </div>
  )
}
