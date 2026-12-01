# Draft League

A small web app for running Pokémon draft leagues with friends: accounts, leagues, teams with logos and rosters, match results and a leaderboard. The spec is in [SPEC.md](SPEC.md).

- **Frontend:** Vite + React + TypeScript + Tailwind, a static site on GitHub Pages.
- **Backend:** Supabase (Postgres, Auth, Storage) on the free plan. All rules live in the database: [supabase/migrations/](supabase/migrations/).

## Layout

| Path | What |
|---|---|
| `src/pages/` | Pages: log in, my leagues, create and join, and the league pages under `league/` |
| `src/lib/standings.ts` | Leaderboard and tie-breakers (SPEC §6) |
| `src/lib/sprites.ts` | Pokémon name → Showdown sprite (SPEC §7.2) |
| `supabase/migrations/` | Tables, row-level security, functions, storage bucket |
| `tests/standings.test.ts` | Leaderboard unit tests (`npm test`) |
| `tests/db.test.mjs` | Database rules against a local Supabase (`npm run test:db`) |
| `scripts/seed-demo.mjs` | Demo league for local use (`npm run seed:demo`) |
| `.github/workflows/` | Deploy to Pages, keep Supabase awake, weekly encrypted backup |

## Run it locally

Needs Node 22+ and Docker (Docker Desktop, Rancher Desktop or similar).

```bash
npm ci
```

```bash
npx supabase start
```

The first start downloads the Supabase images and takes a few minutes. Analytics is turned off in `supabase/config.jsonc` because its log collector cannot mount Rancher Desktop's Docker socket.

Write `.env.local` with the local URL and publishable key:

```bash
npx supabase status -o env | grep -E '^(API_URL|PUBLISHABLE_KEY)=' | sed -e 's/^API_URL=/VITE_SUPABASE_URL=/' -e 's/^PUBLISHABLE_KEY=/VITE_SUPABASE_KEY=/' -e 's/"//g' > .env.local
```

```bash
npm run dev
```

Open http://localhost:5173. To get a populated league to click through:

```bash
npm run seed:demo
```

It creates the users `oak` (admin), `ash`, `misty`, `brock` and `may`, all with the password `pokemon123`, and a league that is in progress with a few results. Local only.

Tests:

```bash
npm test
```

```bash
npm run test:db
```

Reset the local database (re-applies the migration, deletes all data):

```bash
npx supabase db reset
```

## Deploy

One-time setup. Everything stays on free plans.

### 1. Supabase project

1. Create a project at https://supabase.com (free plan). Note the **project ref**, the **URL** and the **publishable key** (Project Settings → API Keys).
2. Authentication → Sign In / Providers → Email:
   - **Confirm email: off.** Usernames map to addresses that receive no mail.
   - Minimum password length: 8.
3. Authentication → URL Configuration → Site URL: your Pages URL, for example `https://<github-user>.github.io/<repo>/`.
4. Apply the database migration from this folder:

```bash
npx supabase login
```

```bash
npx supabase link --project-ref <project-ref>
```

```bash
npx supabase db push --remote
```

Without `--remote`, this version of the CLI pushes to the local database. Answer **Yes** when it asks to apply the migration.

### 2. GitHub repository

1. Create a **public** repository (Pages on a free account needs it) and push this folder to `main`.
2. Settings → Pages → Source: **GitHub Actions**.
3. Settings → Secrets and variables → Actions:
   - Variables: `VITE_SUPABASE_URL`, `VITE_SUPABASE_KEY` (the publishable key; it is public by design).
   - Secrets for the backup: `SUPABASE_DB_URL` (Supabase → Connect → **Session pooler** string, with the password filled in) and `BACKUP_PASSPHRASE` (a long random passphrase you keep somewhere safe).
4. Push to `main`. The Deploy workflow builds and publishes the site.

### Workflows

| Workflow | When | What |
|---|---|---|
| Deploy | Push to `main` | Runs `npm test`, builds and publishes to Pages |
| Keep Supabase awake | Every 3 days | Calls `ping()` so the free project does not pause after a week without activity |
| Backup | Mondays | `pg_dump` of the database, encrypted with `BACKUP_PASSPHRASE`, kept as an artifact for 90 days |

GitHub turns scheduled workflows off after 60 days without commits. If that happens, re-enable them in the Actions tab.

If the project pauses anyway, restore it from the Supabase dashboard.

## Admin tasks (site owner)

**Reset a password.** There is no email, so do it in the Supabase SQL editor. The address is `<username>@users.draftleague.local` (or your `VITE_AUTH_EMAIL_DOMAIN`):

```sql
update auth.users
set encrypted_password = extensions.crypt('<new password>', extensions.gen_salt('bf'))
where email = '<username>@users.draftleague.local';
```

**Restore a backup.** Download the artifact from the Backup workflow run, then:

```bash
gpg --decrypt db-<date>.dump.gpg > db.dump
```

```bash
pg_restore --clean --if-exists --no-owner --dbname "<connection string>" db.dump
```

Uploaded images are not in the backup.

## Notes

- Sprites come from the Pokémon Showdown sprite set (`gen5`, then `dex`). They cover 326 of the 338 Pokémon in the current pool. The 12 without a sprite are new Megas (for example Mega Raichu X and Y, Mega Scrafty, Mega Staraptor); they show a placeholder until someone uploads a picture. Names that do not convert cleanly are mapped in `ALIASES` in `src/lib/sprites.ts`.
- League data reloads when the tab regains focus. There are no live updates.
