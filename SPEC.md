# Draft League Tracker: Spec

Status: **v1.0**, implemented. Decisions are in §11; §12 lists what is still open.

## 1. Goal

A small web app that replaces the Excel sheet for running Pokémon draft leagues with friends. It works like [draftleague.net](https://draftleague.net/), but it is not a community site. It is for one group of friends: a few leagues, tens of users at most.

The app tracks **leagues, teams, rosters, match results and standings**. It does **not** run the draft, keep the Pokémon pool, store movesets or make a schedule.

### In scope (v1)

- Accounts with username and password only.
- Create a league, or join one with a league code and password.
- Teams with a name, a logo and a roster of Pokémon (name, plus an automatic sprite or an uploaded image).
- No Pokémon can be on two teams in the same league.
- League settings: Pokémon per team, max players, playoff spots, status, and a rules page.
- The admin enters match results, marked as regular season or playoff.
- Match history.
- Leaderboard computed from regular-season results, with the playoff cut line.
- The admin swaps a Pokémon on a roster (rule 10); the app logs the swap.
- An optional public read-only link for spectators.

### Out of scope (v1)

- Running the draft (picks, timers, snake order). The draft happens outside the app; players then enter their rosters.
- The Pokémon pool, point values and budget checks.
- Moves, items, abilities, EVs, team sheets.
- Per-Pokémon stats (KOs, faints).
- Playoff bracket view.
- Schedule or weekly fixtures. Only history, filled in when the admin enters a result.
- Seasons inside a league. Each season is a new league.
- Moving the admin role to another member.
- Email, notifications, Discord integration.
- Multiple languages. The UI is English only.

## 2. Roles

| Role | Who | Can do |
|---|---|---|
| **User** | Anyone with an account | Create leagues, join leagues, see the leagues they belong to |
| **League admin** | The user who created the league | Edit league settings and status, enter, edit and delete results, swap roster Pokémon, remove teams, manage the public link, delete the league. Can **optionally** create a team and play like any player |
| **Player** | A user who joined a league | Create and edit their own team (one per league), view everything in the league |
| **Spectator** | Anyone with a league's public link, no account needed | View the league read-only, if the admin turned the link on |
| **Site owner** | Whoever runs the deployment | Reset passwords and fix data from the Supabase dashboard. No in-app UI |

## 3. User flows

### 3.1 Account

1. Register with **username + password**. No email, no other profile fields.
   - Username: 3–20 characters, `a-z 0-9 _`, unique, case-insensitive.
   - Password: at least 8 characters.
2. Log in and log out. The session persists across browser restarts.
3. **Forgotten password:** there is no email, so the user asks the site owner, who resets it from the Supabase dashboard.

### 3.2 Create a league

1. The user fills in:
   - League name.
   - Join password.
   - Pokémon per team (default 10).
   - Max players (optional, blank means no limit). Every player counts toward it, including the admin if they play (§3.3).
   - Playoff spots (see §6.1).
   - Match format text (for example `BO3 VGC Reg M-C, Bring 6 Pick 4`).
   - Best-of (default 3).
   - Rules (markdown).
2. The app makes a short **league code** (for example `K7Q2MX`) that the admin shares with friends together with the password.
3. The creator becomes the league admin and is added to the league's members. The league starts in status `new`.
4. The admin can create their own team from the league page at any time while teams can still be created (§4). Creating one is optional.

### 3.3 Join a league

1. The user enters the league code and the join password.
2. The app refuses if the code or password is wrong, the league is full, the status is not `new` or `drafting`, or the user is already in the league.
   - "Full" means the number of players has reached max players. Players are every member except the admin, plus the admin if they have a team. A member who joined but has not created a team yet still takes a place.
3. On success, the user must **create a team** before anything else in that league: a team name (unique in the league) and a team logo (required).
4. The user is now a player in the league. Players cannot leave a league on their own (§3.8).

### 3.4 Build the roster

1. While the league is in `drafting`, a player adds Pokémon to their team page, up to the league's "Pokémon per team" limit. They can also remove or reorder them.
2. Each slot has:
   - **Name** (required, free text).
   - **Image:** the app looks up a sprite from the name automatically (§7.2). The player can upload a picture to override it. With no sprite and no upload, the app shows a placeholder.
3. **No duplicates in a league:** a Pokémon name already on another team in the same league is refused, with a message naming the team that has it.
   - Names are compared after normalising: lowercase, and ignoring spaces, hyphens, dots and apostrophes. So `Mr. Mime` = `mr mime`, and `Tauros-P Blaze` = `Tauros P Blaze`.
   - **Different forms are different Pokémon.** `Mega Floette`, `Floette` and `Floette-Eternal` are three separate names, and so are `Mega Charizard X`, `Mega Charizard Y` and `Charizard`, or `Mega Lucario` and `Mega Lucario Z`. Two teams can have `Floette` and `Mega Floette`.
   - The check is enforced in the database (a unique index on league + normalised name), not only in the UI.

### 3.5 Roster swap (admin only)

Rule 10 allows each player one roster change after the draft, before the playoffs, for a Pokémon with the same point value. The app does not know points, so the admin checks that part.

1. While the league is `in_progress`, the admin opens a team page, chooses a slot and enters the new Pokémon (name, optional image). The duplicate check (§3.4) applies.
2. The app logs the swap: old Pokémon → new Pokémon, date, done by.
3. The team page shows "Roster change: 1 used" and the swap log.
4. If a team already used its change, the app warns the admin before a second swap but still allows it. The admin decides.

### 3.6 Enter a result (admin only)

1. The admin picks:
   - Team A and team B.
   - The game score (for example 2–1).
   - The **stage**: Regular season (default) or Playoff.
   - The date played (default today).
   - Optionally, replay links and a note.
2. The app checks that the teams differ and that the score is valid for the best-of. In a BO3 the winner has exactly 2 game wins and the loser has 0 or 1.
3. The match appears in the history at once. If it is a regular-season match, the leaderboard updates too.
4. The admin can **edit or delete** a match to fix mistakes. The leaderboard is always computed from the current list of matches, so it never drifts.
5. **Forfeits** are entered as a normal win with the maximum score (2–0 in a BO3) and the note "forfeit". They count like any other result.

### 3.7 League pages

| Page | Shows |
|---|---|
| **Overview** | Name, status, format, admin, team count |
| **Leaderboard** | §6 |
| **Teams** | Grid of logos and names. Clicking one opens the team page: logo, name, owner, roster with images, swap log |
| **Match history** | Newest first. Both teams, score, stage, date, note. Filter by team and by stage |
| **Rules** | The admin's markdown, rendered |
| **Settings** | Admin only. League settings, status, public link, remove team |

### 3.8 Remove a player (admin only)

- Players cannot leave a league.
- The admin can remove, from Settings:
  - a **member who has no team** yet, at any time while the league is not `finished`;
  - a **team, only while it has no recorded matches**. Removing it also deletes its roster and images and removes the owner from the league.
- Once a team has matches, it stays.
- The admin cannot remove themselves. If the admin has a team, they can delete their own team under the same rule (no matches).

### 3.9 Start the season (`drafting` → `in_progress`)

The admin can only move the league to `in_progress` when **every player has a complete team**:

- every member (except the admin) has a team, and
- every team has exactly "Pokémon per team" Pokémon. This includes the admin's team if they play.

If not, the app shows a list of what is missing ("ash: no team", "misty's Cerulean Squad: 8/10 Pokémon"). The admin can fix it by waiting for the players, or by removing members or teams (§3.8).

### 3.10 Visibility and the public link

- By default, only members (the admin and players) can see a league.
- The admin can turn on a **public read-only link** in Settings. It has the form `/#/p/<token>`, where the token is long and random. It is separate from the league code, so sharing it does not help anyone join.
- The link shows Overview, Leaderboard, Teams, team pages, Match history and Rules. It shows nothing that can be edited, and no Settings.
- The admin can turn the link off or regenerate it. Regenerating it breaks the old link.

### 3.11 Delete a league (admin only)

- The admin can delete the league from Settings, in any status.
- To confirm, the admin types the league name exactly (case-sensitive; spaces around it are ignored).
- Deleting removes everything: members, teams, rosters, roster changes, matches, the join password and all uploaded images. The public link stops working. It cannot be undone.
- The app deletes the images first, because only the admin of an existing league may delete them, then calls `delete_league`.

## 4. League status

Statuses: `new` → `drafting` → `in_progress` → `finished`.

- The admin changes the status by hand.
- Moving from `drafting` to `in_progress` requires complete teams (§3.9). The other forward steps have no checks.
- The admin can move it **one step back** (for example `finished` → `in_progress` to fix a result), with a confirm dialog.

| Action | new | drafting | in_progress | finished |
|---|---|---|---|---|
| Join league | yes | yes | no | no |
| Create team (players, or the admin for themselves) | yes | yes | no | no |
| Rename team, change logo | yes | yes | yes | no |
| Add, remove or reorder roster Pokémon (player) | no | yes | no | no |
| Roster swap (admin, §3.5) | no | no | yes | no |
| Enter, edit or delete results (admin) | no | no | yes | no |
| Remove a member with no team, or a team with no matches (admin) | yes | yes | yes | no |
| Delete the league (admin, §3.11) | yes | yes | yes | yes |
| Edit league settings (admin) | all | all | name, rules, playoff spots, public link | public link only |

## 5. Data model (logical)

```
users            id, username (unique, lowercased), password (handled by Supabase Auth), created_at

leagues          id, code (unique, 6 chars), name, admin_id → users,
                 join_password_hash, status (new|drafting|in_progress|finished),
                 pokemon_per_team (default 10), max_players (nullable),
                 playoff_spots (nullable, see §6.1), best_of (default 3),
                 match_format (text), rules_md (text),
                 public_token (nullable; null means the public link is off),
                 created_at

league_members   league_id, user_id, joined_at                  -- PK (league_id, user_id)
                 -- the admin always has a row, with or without a team

teams            id, league_id, owner_id → users, name, logo_path, created_at
                 unique (league_id, owner_id), unique (league_id, lower(name))

team_pokemon     id, team_id, league_id, slot (1..N), name, name_key, image_path (nullable)
                 unique (team_id, slot)
                 unique (league_id, name_key)                   -- no duplicates in a league
                 -- name_key = lowercase name with spaces, hyphens, dots and apostrophes removed

roster_changes   id, team_id, slot, old_name, new_name, changed_by → users, changed_at

matches          id, league_id, team_a_id, team_b_id, games_a, games_b,
                 stage (regular|playoff, default regular), played_on (date),
                 replay_urls (text[]), note, created_by, created_at, updated_at
                 check team_a_id <> team_b_id
```

- The join password is stored hashed and checked server-side, in a Postgres function. It is never in plain text.
- The winner is derived from `games_a` and `games_b`. It is not stored.
- `team_pokemon.league_id` is copied from the team, so the duplicate rule can be a plain unique index.

## 6. Leaderboard

Computed from the league's **regular-season** matches only. Playoff matches appear in the history but do not change the leaderboard.

Columns: Rank, Team (logo + name), Played, W, L, Game wins, Game losses, Game diff.

Sort order, from the league rules (rule 5):

1. Teams that have played at least one regular-season match come first. **Teams with no matches always go last**, with zeros, listed alphabetically and without a rank number.
2. Match wins, highest first. This is total wins, not win rate. With no schedule, teams may have played different numbers of matches mid-season; the Played column makes that visible.
3. **Game record:** game difference, highest first. This rewards a 2–0 over a 2–1.
4. **Head-to-head:** among the tied teams only, the most match wins in the matches they played against each other. With 3 or more tied teams this becomes a mini-table of those teams.
5. Still tied: teams share the rank and are listed alphabetically.

### 6.1 Playoff cut line

- The leaderboard draws a line under the last playoff spot, labelled "Playoffs".
- `playoff_spots` is set in league settings. When it is blank, the app uses rule 6: 4 spots if the league has 8 or fewer teams, 8 if it has more. Setting it to 0 hides the line.
- The line is visual only. The app does not create playoff matches or seed anything.

## 7. Images

### 7.1 Uploads

- **Team logo:** required. **Pokémon image:** optional, overrides the automatic sprite.
- The browser resizes images before upload: longest side 512 px, WebP. The upload limit is 2 MB after resizing.
- Accepted input formats: PNG, JPEG, WebP, GIF (first frame only).
- Replacing or removing an image deletes the old file.
- Images are stored with unguessable paths and are readable by anyone with the URL. Public-link viewers need this anyway.

### 7.2 Automatic sprites

- The app turns the Pokémon name into a sprite ID and loads the image from a public sprite source (the Pokémon Showdown sprite set is the first candidate; see §12). For example, `Mega Charizard Y` → `charizard-megay`.
- A small mapping table in the frontend handles names that do not convert cleanly. This includes regional forms (`-A`, `-G`, `-H`, `-P`), Megas and the sheet's own spellings.
- Some new forms (for example Mega Floette, Mega Garchomp Z, Mega Lucario Z) may have no sprite anywhere. If the image fails to load, the app shows the placeholder, and the player can upload a picture.
- Sprites are hotlinked, not copied into our storage.

## 8. Non-functional

- **Scale:** under 50 users, a handful of leagues. No performance work needed.
- **Cost:** free tier only.
- **Devices:** works on phone and desktop browsers. Players will mostly look at it on their phones.
- **Security:** passwords and join passwords are hashed. Every write permission is enforced in the database with row-level security or in Postgres functions, not only in the UI.
- **Backups:** a weekly GitHub Action dumps the database (`pg_dump`), encrypts it with a passphrase kept in a repo secret, and keeps it as a workflow artifact for 90 days. Encryption is required because artifacts of a public repo are downloadable by any GitHub user. Uploaded images are not backed up.
- **Language:** UI in English.

## 9. Architecture and hosting

**Static frontend + Supabase. No server of our own.**

| Part | Choice | Why |
|---|---|---|
| Frontend | Vite + React + TypeScript single-page app, hash routing | Small, well known, builds to static files. Hash routing works on GitHub Pages without tricks |
| Frontend hosting | GitHub Pages, deployed by a GitHub Action on push to `main` | Free |
| Database, auth, files | Supabase free plan: Postgres, Auth, Storage | Relational data fits leagues, teams and matches. Row-level security enforces the permissions. Storage holds images |
| Server-side logic | Postgres functions, triggers and row-level security | Keeps the join password, the public link and every permission rule on the server, with no extra service |

Server-side functions (in `supabase/migrations/`):

- `create_league(...)` – hashes the join password and creates the league code.
- `join_league(code, password)` – checks the password, status and max players, then adds the member.
- `update_league(...)`, `set_league_status(...)`, `season_start_problems(...)` – admin settings and status changes, with the §4 and §3.9 rules.
- `remove_member(...)`, `remove_team(...)` – §3.8.
- `delete_league(league_id, confirm_name)` – §3.11.
- `swap_pokemon(pokemon_id, new_name, new_image_path)` – admin only. Changes the Pokémon and writes `roster_changes`.
- `get_league(code)` and `get_public_league(token)` – return a whole league (teams, rosters, matches, swaps) in one call, for members and for the public link. The public version hides user IDs and the member list.
- `ping()` – for the keep-alive workflow.

The leaderboard (§6) is computed in the browser from the match list (`src/lib/standings.ts`, with unit tests). The data is small and both views already load every match. Simple writes (own team, own roster, results) go straight to the tables and are checked by row-level security policies and triggers.

Notes and caveats:

- **Username-only login:** Supabase Auth logs in by email. The app maps each username to a synthetic email address on a domain that receives no mail, and email confirmation is turned off. Users only ever see the username.
- **Pausing:** free Supabase projects pause after about a week of low activity and must be restored by hand. A scheduled GitHub Action runs a tiny query every few days to keep the project awake. GitHub turns off scheduled workflows after 60 days with no repo activity, so the repo needs a commit now and then.
- **Limits:** about 500 MB database and 1 GB file storage on the free plan. Confirm on supabase.com/pricing before building. Our use is far below that.
- **Public repo:** GitHub Pages needs a public repo on a free GitHub account. That is fine: the Supabase "anon" key is meant to be public, and row-level security protects the data. Secrets (the service key for backups) go in GitHub Actions secrets, never in the repo.

## 10. Pages and routes

| Route | Page | Who |
|---|---|---|
| `/#/login`, `/#/register` | Log in, register | Anyone |
| `/#/` | My leagues (as admin, as player), Create league, Join league | User |
| `/#/l/<code>` | League overview | Members |
| `/#/l/<code>/standings` | Leaderboard | Members |
| `/#/l/<code>/teams` | Teams grid | Members |
| `/#/l/<code>/teams/<id>` | Team page (edit for the owner, swap for the admin) | Members |
| `/#/l/<code>/matches` | Match history (add, edit, delete for the admin) | Members |
| `/#/l/<code>/rules` | Rules | Members |
| `/#/l/<code>/settings` | Settings | League admin |
| `/#/p/<token>/...` | Read-only versions of overview, standings, teams, matches, rules | Anyone with the link |

## 11. Decision log

| # | Question | Decision |
|---|---|---|
| Q1 | Points and duplicates | No points in the app. Block the same Pokémon on two teams in a league. Megas and other forms are separate Pokémon (§3.4) |
| Q2 | Can the admin play? | Yes, a team is optional for the admin |
| Q3 | Password reset | Done by hand by the site owner in the Supabase dashboard |
| Q4 | Sprites | Automatic sprite from the name, with an upload override and a placeholder fallback (§7.2) |
| Q5 | Playoffs | A `stage` field on matches. Playoff matches show in history but do not count in the leaderboard. No bracket view |
| Q6 | Spectators | Optional public read-only link, controlled by the admin (§3.10) |
| Q7 | Joining during drafting | Allowed in `new` and `drafting` |
| Q8 | Roster change | The admin does the swap; the app logs it and shows the count (§3.5) |
| Q9 | Fixing results after `finished` | Step the status back to `in_progress` first |
| Q10 | Moving the status backwards | Allowed, one step, with a confirm dialog |
| Q11 | Per-Pokémon KO stats | Not in v1 |
| Q12 | Playoff cut line | Yes. Configurable `playoff_spots`, default from rule 6 (§6.1) |
| Q13 | UI language | English |
| Q14 | Hosting | Supabase + GitHub Pages |
| Q15 | Leaving and removing teams | No self-leave. The admin removes a team only while it has no matches |
| Q16 | Moving the admin role | Not in v1 |
| Q17 | Forfeits | A normal maximum-score win with the note "forfeit" |
| Q18 | Seasons | A new league per season |
| R1 | Where do teams with no matches go in the leaderboard? | Always last, unranked (§6) |
| R2 | Rank by total wins or win rate? | Total wins, with the Played column shown |
| R3 | Does the admin's team count toward max players? | Yes, every player counts |
| R4 | Members who joined but never made a team | They block the start of the season (§3.9). The admin can remove them (§3.8) |
| R5 | Incomplete rosters at season start | Moving to `in_progress` requires every player, the admin included if playing, to have a complete team (§3.9) |
| R6 | Roster editing during `new` | Not allowed. Rosters are filled during `drafting` |
| R7 | Does the admin have a `league_members` row? | Yes, always |
| R8 | Can the admin delete a league? | Yes, in any status, by typing the league name to confirm (§3.11) |

## 12. Still open

- **App name and repo name.** The repo will be public (needed for GitHub Pages on a free account).

Resolved during the build:

- **Sprite source:** Pokémon Showdown `gen5` sprites, falling back to `dex`. They cover 326 of the 338 Pokémon in the current pool. The 12 without a sprite are new Megas (Mega Barbaracle, Dragalge, Eelektross, Falinks, Malamar, Meowstic, Pyroar, Raichu X, Raichu Y, Scolipede, Scrafty, Staraptor), which show the placeholder. The name mapping in `src/lib/sprites.ts` also covers the sheet's spellings (`Zoroak-H`, `Gogaot`, `Toxtricty`, `Rilaboom`, `Mega Goliscopod`, `Tauros-P C`).
- **Backups:** an encrypted workflow artifact (§8).
