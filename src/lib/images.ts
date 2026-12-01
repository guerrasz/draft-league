import { supabase } from './supabase'

const MAX_SIDE = 512
const MAX_BYTES = 2 * 1024 * 1024

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality))
}

/** Resize to at most 512 px on the longest side and re-encode (SPEC §7.1). GIFs keep the first frame. */
export async function prepareImage(file: File): Promise<Blob> {
  if (!file.type.startsWith('image/')) throw new Error('Please choose an image file.')
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file)
  } catch {
    throw new Error('This image could not be read. Try a PNG or JPEG.')
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(bitmap.width * scale))
  canvas.height = Math.max(1, Math.round(bitmap.height * scale))
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()

  // Safari cannot encode WebP and silently returns PNG instead; both are accepted.
  let blob = await canvasToBlob(canvas, 'image/webp', 0.85)
  if (!blob || (blob.type !== 'image/webp' && blob.type !== 'image/png')) blob = await canvasToBlob(canvas, 'image/png')
  if (blob && blob.size > MAX_BYTES) blob = await canvasToBlob(canvas, 'image/jpeg', 0.8)
  if (!blob || blob.size > MAX_BYTES) throw new Error('This image is too large, even after resizing.')
  return blob
}

const EXT: Record<string, string> = { 'image/webp': 'webp', 'image/png': 'png', 'image/jpeg': 'jpg' }

/** Uploads to <league_id>/<team_id>/<random>.<ext> and returns the storage path. */
export async function uploadImage(leagueId: string, teamId: string, file: File): Promise<string> {
  const blob = await prepareImage(file)
  const path = `${leagueId}/${teamId}/${crypto.randomUUID()}.${EXT[blob.type] ?? 'png'}`
  const { error } = await supabase.storage.from('images').upload(path, blob, { contentType: blob.type })
  if (error) throw error
  return path
}

/** Best effort: a leftover file is harmless, so failures are only logged. */
export async function deleteImages(paths: (string | null | undefined)[]): Promise<void> {
  const list = paths.filter((p): p is string => !!p)
  if (list.length === 0) return
  const { error } = await supabase.storage.from('images').remove(list)
  if (error) console.warn('Could not delete images', error)
}

export async function deleteTeamFolder(leagueId: string, teamId: string): Promise<void> {
  const { data, error } = await supabase.storage.from('images').list(`${leagueId}/${teamId}`)
  if (error) {
    console.warn('Could not list team images', error)
    return
  }
  await deleteImages(data.map((f) => `${leagueId}/${teamId}/${f.name}`))
}

/** All images of a league: <league_id>/<team_id>/<file>. Best effort, like deleteImages. */
export async function deleteLeagueImages(leagueId: string): Promise<void> {
  const { data: folders, error } = await supabase.storage.from('images').list(leagueId, { limit: 1000 })
  if (error) {
    console.warn('Could not list league images', error)
    return
  }
  for (const folder of folders) {
    const { data: files, error: listError } = await supabase.storage
      .from('images')
      .list(`${leagueId}/${folder.name}`, { limit: 1000 })
    if (listError) {
      console.warn('Could not list team images', listError)
      continue
    }
    await deleteImages(files.map((f) => `${leagueId}/${folder.name}/${f.name}`))
  }
}
