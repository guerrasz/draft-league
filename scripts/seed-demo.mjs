// Fills a LOCAL Supabase with a demo league so there is something to click through.
// Run with: npx supabase start && npm run seed:demo
// Refuses to run against anything but localhost.
//
// Demo accounts (local only), all with the password "pokemon123":
//   oak (league admin, not playing), ash, misty, brock, may
import { createClient } from '@supabase/supabase-js'
import { readFileSync } from 'node:fs'
import { deflateSync } from 'node:zlib'

const env = Object.fromEntries(
  readFileSync(new URL('../.env.local', import.meta.url), 'utf8')
    .split('\n')
    .filter((l) => l.includes('=') && !l.startsWith('#'))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]),
)
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(env.VITE_SUPABASE_URL)) {
  console.error('seed-demo only runs against a local Supabase.')
  process.exit(1)
}

const PASSWORD = 'pokemon123'
const domain = env.VITE_AUTH_EMAIL_DOMAIN || 'users.draftleague.local'

// --- tiny PNG encoder for the demo team logos ---------------------------------
const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})
const crc32 = (buf) => {
  let c = 0xffffffff
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
function chunk(type, data) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length)
  const td = Buffer.concat([Buffer.from(type), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(td))
  return Buffer.concat([len, td, crc])
}
/** 128x128 logo: a circle in `fg` on `bg`, with a horizontal band (ball-like). */
function logoPng(bg, fg) {
  const size = 128
  const rows = []
  for (let y = 0; y < size; y++) {
    const row = [0]
    for (let x = 0; x < size; x++) {
      const dx = x - 64, dy = y - 64, d = Math.hypot(dx, dy)
      let c = bg
      if (d < 52) c = y < 64 ? fg : [255, 255, 255]
      if (d < 52 && Math.abs(dy) < 5) c = [30, 30, 30]
      if (d < 14) c = [30, 30, 30]
      if (d < 9) c = [255, 255, 255]
      row.push(...c)
    }
    rows.push(Buffer.from(row))
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0)
  ihdr.writeUInt32BE(size, 4)
  ihdr[8] = 8
  ihdr[9] = 2
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(Buffer.concat(rows))),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

// --- helpers -------------------------------------------------------------------
async function must(p) {
  const { data, error } = await p
  if (error) throw new Error(error.message)
  return data
}

async function login(username) {
  const c = createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_KEY, { auth: { persistSession: false } })
  const email = `${username}@${domain}`
  const signIn = await c.auth.signInWithPassword({ email, password: PASSWORD })
  if (signIn.error) await must(c.auth.signUp({ email, password: PASSWORD, options: { data: { username } } }))
  const { data } = await c.auth.getUser()
  return { c, id: data.user.id, username }
}

// --- demo data -----------------------------------------------------------------
const TEAMS = {
  ash: { name: 'Pallet Town Pikas', colors: [[250, 240, 200], [214, 51, 63]], mons: ['Mega Charizard Y', 'Garchomp', 'Incineroar', 'Dragapult', 'Clefable', 'Gyarados', 'Klefki', 'Blastoise', 'Arboliva', 'Absol'] },
  misty: { name: 'Cerulean Tides', colors: [[220, 236, 250], [40, 110, 200]], mons: ['Mega Floette', 'Basculegion-M', 'Farigiraf', 'Arcanine-H', 'Excadrill', 'Azumarill', 'Gallade', 'Empoleon', 'Chandelure', 'Ampharos'] },
  brock: { name: 'Pewter Rockslide', colors: [[235, 230, 220], [120, 100, 80]], mons: ['Mega Metagross', 'Archaludon', 'Kingambit', 'Annihilape', 'Aegislash', 'Hydreigon', 'Mamoswine', 'Gengar', 'Conkeldurr', 'Tauros-P Blaze'] },
  may: { name: 'Hoenn Blaze', colors: [[250, 228, 215], [235, 120, 40]], mons: ['Mega Gengar', 'Rilaboom', 'Sneasler', 'Gholdengo', 'Maushold', 'Dragonite', 'Mega Lucario Z', 'Ceruledge', 'Liepard', 'Zoroak-H'] },
}

const oak = await login('oak')
const players = {}
for (const name of Object.keys(TEAMS)) players[name] = await login(name)

const code = await must(oak.c.rpc('create_league', {
  p_name: 'Kanto Champions Cup',
  p_join_password: 'pikachu',
  p_pokemon_per_team: 10,
  p_max_players: 8,
  p_playoff_spots: 2,
  p_best_of: 3,
  p_match_format: 'BO3 VGC Reg M-C, Bring 6 Pick 4',
  p_rules_md: readFileSync(new URL('../src/components/LeagueForm.tsx', import.meta.url), 'utf8').match(/DEFAULT_RULES = `([\s\S]*?)`/)[1],
}))
const { league } = await must(oak.c.rpc('get_league', { p_code: code }))

const teamIds = {}
for (const [name, p] of Object.entries(players)) {
  await must(p.c.rpc('join_league', { p_code: code, p_password: 'pikachu' }))
  const teamId = crypto.randomUUID()
  const path = `${league.id}/${teamId}/logo.png`
  const [bg, fg] = TEAMS[name].colors
  await must(p.c.storage.from('images').upload(path, new Blob([logoPng(bg, fg)], { type: 'image/png' }), { contentType: 'image/png' }))
  await must(p.c.from('teams').insert({ id: teamId, league_id: league.id, owner_id: p.id, name: TEAMS[name].name, logo_path: path }))
  teamIds[name] = teamId
}

await must(oak.c.rpc('set_league_status', { p_league_id: league.id, p_status: 'drafting' }))
for (const [name, p] of Object.entries(players)) {
  const rows = TEAMS[name].mons.map((mon, i) => ({ team_id: teamIds[name], name: mon, position: i + 1 }))
  await must(p.c.from('team_pokemon').insert(rows))
}
await must(oak.c.rpc('set_league_status', { p_league_id: league.id, p_status: 'in_progress' }))

const results = [
  ['ash', 'misty', 2, 1, '2026-11-03'],
  ['brock', 'may', 0, 2, '2026-11-04'],
  ['ash', 'brock', 2, 0, '2026-11-10'],
  ['misty', 'may', 2, 0, '2026-11-11'],
  ['may', 'ash', 2, 1, '2026-11-17'],
]
for (const [a, b, ga, gb, date] of results) {
  await must(oak.c.from('matches').insert({
    league_id: league.id, team_a_id: teamIds[a], team_b_id: teamIds[b], games_a: ga, games_b: gb, played_on: date,
    note: ga === 2 && gb === 0 && a === 'ash' && b === 'brock' ? 'forfeit' : '',
  }))
}

console.log(`Demo league "Kanto Champions Cup" created. Code ${code}, join password "pikachu".`)
console.log(`Log in as oak (admin), ash, misty, brock or may. Password: ${PASSWORD}`)
