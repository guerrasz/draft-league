// Turns a Pokémon name as people type it ("Mega Charizard Y", "Zoroark-H", "Tauros-P Blaze")
// into a Pokémon Showdown sprite ID ("charizard-megay", "zoroark-hisui", "tauros-paldeablaze").
// See SPEC.md §7.2. When no sprite exists, the image fails to load and the UI shows a placeholder.

const SPRITE_BASES = [
  'https://play.pokemonshowdown.com/sprites/gen5',
  'https://play.pokemonshowdown.com/sprites/dex',
]

/** Lowercase letters and digits only: "Mr. Mime" -> "mrmime". */
export function toId(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]/g, '')
}

/** Names that do not follow the general rules, keyed by toId(name). Includes the pool sheet's spellings. */
const ALIASES: Record<string, string> = {
  taurospblaze: 'tauros-paldeablaze',
  taurospaqua: 'tauros-paldeaaqua',
  taurospc: 'tauros-paldeacombat',
  taurospcombat: 'tauros-paldeacombat',
  zoroakh: 'zoroark-hisui',
  gogaot: 'gogoat',
  toxtricty: 'toxtricity',
  megagoliscopod: 'golisopod-mega',
  basculegionm: 'basculegion',
  indeedeem: 'indeedee',
  meowsticm: 'meowstic',
  rilaboom: 'rillaboom',
}

/** Species whose real name contains a hyphen; the part after it is not a form. */
const HYPHENATED_SPECIES = new Set([
  'kommoo', 'jangmoo', 'hakamoo', 'porygonz', 'hooh', 'wochien', 'chienpao', 'tinglu', 'chiyu', 'typenull',
])

/** Short form suffixes used in draft sheets. An empty string means the base form. */
const FORM_SUFFIXES: Record<string, string> = {
  a: 'alola', alola: 'alola', alolan: 'alola',
  g: 'galar', galar: 'galar', galarian: 'galar',
  h: 'hisui', hisui: 'hisui', hisuian: 'hisui',
  p: 'paldea', paldea: 'paldea', paldean: 'paldea',
  m: '', male: '',
  f: 'f', female: 'f',
}

export function spriteId(name: string): string {
  const raw = name.trim().replace(/\s+/g, ' ')
  const key = toId(raw)
  if (ALIASES[key]) return ALIASES[key]
  if (HYPHENATED_SPECIES.has(key)) return key

  let base = raw
  let mega = ''
  const megaMatch = /^mega (.+?)(?: ([xyz]))?$/i.exec(raw)
  if (megaMatch) {
    base = megaMatch[1]
    mega = '-mega' + (megaMatch[2]?.toLowerCase() ?? '')
  }

  let form = ''
  const formMatch = /^(.+?)-(.+)$/.exec(base)
  if (formMatch && !HYPHENATED_SPECIES.has(toId(base))) {
    base = formMatch[1]
    const suffix = toId(formMatch[2])
    form = suffix in FORM_SUFFIXES ? FORM_SUFFIXES[suffix] : suffix
  }

  return toId(base) + (form ? `-${form}` : '') + mega
}

/** Sprite URLs to try in order. */
export function spriteUrls(name: string): string[] {
  const id = spriteId(name)
  return id ? SPRITE_BASES.map((b) => `${b}/${id}.png`) : []
}
