-- Draft League Tracker: initial schema.
-- See SPEC.md §5 (data model), §4 (status rules) and §9 (server-side functions).
--
-- Security model:
--   * Every table has row-level security on.
--   * Reads: league members only. Spectators use get_public_league(token).
--   * Simple writes (own team, own roster, admin match results) go through RLS policies.
--   * Writes with rules that span tables (create/join league, status changes, swaps,
--     removals) go through SECURITY DEFINER functions with search_path = ''.

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------------

create type public.league_status as enum ('new', 'drafting', 'in_progress', 'finished');
create type public.match_stage as enum ('regular', 'playoff');

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.profiles (
  id         uuid primary key references auth.users (id) on delete cascade,
  username   text not null unique check (username ~ '^[a-z0-9_]{3,20}$'),
  created_at timestamptz not null default now()
);

create table public.leagues (
  id               uuid primary key default gen_random_uuid(),
  code             text not null unique check (code ~ '^[A-Z0-9]{6}$'),
  name             text not null check (char_length(btrim(name)) between 1 and 60),
  admin_id         uuid not null references public.profiles (id),
  status           public.league_status not null default 'new',
  pokemon_per_team int  not null default 10 check (pokemon_per_team between 1 and 30),
  max_players      int  check (max_players is null or max_players between 2 and 64),
  playoff_spots    int  check (playoff_spots is null or playoff_spots between 0 and 64),
  best_of          int  not null default 3 check (best_of in (1, 3, 5, 7)),
  match_format     text not null default '' check (char_length(match_format) <= 200),
  rules_md         text not null default '' check (char_length(rules_md) <= 20000),
  public_token     text unique,
  created_at       timestamptz not null default now()
);

-- Kept apart from leagues so no client can ever select it. No policies = no access.
create table public.league_secrets (
  league_id          uuid primary key references public.leagues (id) on delete cascade,
  join_password_hash text not null
);

create table public.league_members (
  league_id uuid not null references public.leagues (id) on delete cascade,
  user_id   uuid not null references public.profiles (id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (league_id, user_id)
);

create table public.teams (
  id         uuid primary key default gen_random_uuid(),
  league_id  uuid not null references public.leagues (id) on delete cascade,
  owner_id   uuid not null references public.profiles (id),
  name       text not null check (char_length(btrim(name)) between 1 and 40),
  logo_path  text not null,
  created_at timestamptz not null default now(),
  unique (league_id, owner_id)
);
create unique index teams_league_name_key on public.teams (league_id, lower(btrim(name)));

-- "Mr. Mime" = "mr mime", "Tauros-P Blaze" = "Tauros P Blaze".
-- Forms stay distinct: "Mega Floette" <> "Floette" <> "Floette-Eternal".
create function public.pokemon_key(p_name text) returns text
  language sql immutable parallel safe
  return regexp_replace(lower(p_name), '[[:space:]\-\.''’]', '', 'g');

create table public.team_pokemon (
  id         uuid primary key default gen_random_uuid(),
  team_id    uuid not null references public.teams (id) on delete cascade,
  league_id  uuid not null references public.leagues (id) on delete cascade,
  position   int  not null default 0,
  name       text not null check (char_length(btrim(name)) between 1 and 40),
  name_key   text generated always as (public.pokemon_key(name)) stored,
  image_path text,
  created_at timestamptz not null default now(),
  check (name_key <> '')
);
create unique index team_pokemon_league_name_key on public.team_pokemon (league_id, name_key);
create index team_pokemon_team on public.team_pokemon (team_id);

create table public.roster_changes (
  id         uuid primary key default gen_random_uuid(),
  team_id    uuid not null references public.teams (id) on delete cascade,
  league_id  uuid not null references public.leagues (id) on delete cascade,
  old_name   text not null,
  new_name   text not null,
  changed_by uuid not null references public.profiles (id),
  changed_at timestamptz not null default now()
);

create table public.matches (
  id          uuid primary key default gen_random_uuid(),
  league_id   uuid not null references public.leagues (id) on delete cascade,
  team_a_id   uuid not null references public.teams (id),
  team_b_id   uuid not null references public.teams (id),
  games_a     int  not null check (games_a >= 0),
  games_b     int  not null check (games_b >= 0),
  stage       public.match_stage not null default 'regular',
  played_on   date not null default current_date,
  replay_urls text[] not null default '{}',
  note        text not null default '' check (char_length(note) <= 500),
  created_by  uuid not null default auth.uid() references public.profiles (id),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  check (team_a_id <> team_b_id)
);
create index matches_league on public.matches (league_id);

-- ---------------------------------------------------------------------------
-- Helpers (SECURITY DEFINER so policies can call them without recursion)
-- ---------------------------------------------------------------------------

create function public.is_member(p_league uuid) returns boolean
  language sql stable security definer set search_path = ''
  return exists (
    select 1 from public.league_members m
    where m.league_id = p_league and m.user_id = auth.uid()
  );

create function public.is_admin(p_league uuid) returns boolean
  language sql stable security definer set search_path = ''
  return exists (
    select 1 from public.leagues l
    where l.id = p_league and l.admin_id = auth.uid()
  );

create function public.league_status_of(p_league uuid) returns public.league_status
  language sql stable security definer set search_path = ''
  return (select l.status from public.leagues l where l.id = p_league);

-- Players = every member except the admin, plus the admin if they have a team.
create function public.player_count(p_league uuid) returns int
  language sql stable security definer set search_path = ''
  return (
    select count(*)::int from public.league_members m
    join public.leagues l on l.id = m.league_id
    where m.league_id = p_league
      and (m.user_id <> l.admin_id
           or exists (select 1 from public.teams t where t.league_id = p_league and t.owner_id = l.admin_id))
  );

-- ---------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------

-- Create the profile row when Supabase Auth creates a user. The username comes from
-- the sign-up metadata; an invalid one makes the whole sign-up fail.
create function public.handle_new_user() returns trigger
  language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.profiles (id, username)
  values (new.id, lower(new.raw_user_meta_data ->> 'username'));
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- team_pokemon: copy league_id from the team, enforce the roster size and give a
-- readable error for duplicates (the unique index is the backstop).
create function public.team_pokemon_before_write() returns trigger
  language plpgsql security definer set search_path = ''
as $$
declare
  v_limit int;
  v_count int;
  v_owner text;
begin
  select t.league_id, l.pokemon_per_team
    into new.league_id, v_limit
  from public.teams t join public.leagues l on l.id = t.league_id
  where t.id = new.team_id
  for update of t;

  if tg_op = 'INSERT' then
    select count(*) into v_count from public.team_pokemon where team_id = new.team_id;
    if v_count >= v_limit then
      raise exception 'This team already has % Pokémon (the league limit).', v_limit
        using errcode = 'P0001';
    end if;
  end if;

  select tt.name into v_owner
  from public.team_pokemon p join public.teams tt on tt.id = p.team_id
  where p.league_id = new.league_id
    and p.name_key = public.pokemon_key(new.name)
    and p.id <> new.id
  limit 1;

  if v_owner is not null then
    raise exception '% is already on team "%".', btrim(new.name), v_owner
      using errcode = 'P0001';
  end if;

  new.name := btrim(new.name);
  return new;
end;
$$;

create trigger team_pokemon_before_write
  before insert or update of name, team_id on public.team_pokemon
  for each row execute function public.team_pokemon_before_write();

-- matches: both teams in the league, and a valid best-of score.
create function public.matches_before_write() returns trigger
  language plpgsql security definer set search_path = ''
as $$
declare
  v_best_of int;
  v_need    int;
begin
  select best_of into v_best_of from public.leagues where id = new.league_id;
  v_need := (v_best_of + 1) / 2;

  if (select count(*) from public.teams
      where id in (new.team_a_id, new.team_b_id) and league_id = new.league_id) <> 2 then
    raise exception 'Both teams must belong to this league.' using errcode = 'P0001';
  end if;

  if greatest(new.games_a, new.games_b) <> v_need
     or least(new.games_a, new.games_b) >= v_need then
    raise exception 'Invalid score for a best of %: the winner needs exactly % game wins.',
      v_best_of, v_need using errcode = 'P0001';
  end if;

  new.updated_at := now();
  return new;
end;
$$;

create trigger matches_before_write
  before insert or update on public.matches
  for each row execute function public.matches_before_write();

-- ---------------------------------------------------------------------------
-- Row-level security
-- ---------------------------------------------------------------------------

alter table public.profiles       enable row level security;
alter table public.leagues        enable row level security;
alter table public.league_secrets enable row level security;
alter table public.league_members enable row level security;
alter table public.teams          enable row level security;
alter table public.team_pokemon   enable row level security;
alter table public.roster_changes enable row level security;
alter table public.matches        enable row level security;

-- Anonymous visitors get nothing from the tables; spectators use get_public_league().
revoke all on all tables in schema public from anon;

create policy "profiles: signed-in users read" on public.profiles
  for select to authenticated using (true);

create policy "leagues: members read" on public.leagues
  for select to authenticated using (public.is_member(id));
-- League changes go through update_league / set_league_status / set_public_link.

create policy "members: members read" on public.league_members
  for select to authenticated using (public.is_member(league_id));

create policy "teams: members read" on public.teams
  for select to authenticated using (public.is_member(league_id));

create policy "teams: create own while joining is open" on public.teams
  for insert to authenticated
  with check (
    owner_id = auth.uid()
    and public.is_member(league_id)
    and public.league_status_of(league_id) in ('new', 'drafting')
  );

create policy "teams: owner edits until finished" on public.teams
  for update to authenticated
  using (owner_id = auth.uid() and public.league_status_of(league_id) <> 'finished')
  with check (owner_id = auth.uid());

revoke update on public.teams from authenticated;
grant update (name, logo_path) on public.teams to authenticated;

create policy "pokemon: members read" on public.team_pokemon
  for select to authenticated using (public.is_member(league_id));

create policy "pokemon: owner adds while drafting" on public.team_pokemon
  for insert to authenticated
  with check (
    exists (select 1 from public.teams t where t.id = team_id and t.owner_id = auth.uid())
    and public.league_status_of(
          (select t.league_id from public.teams t where t.id = team_id)) = 'drafting'
  );

create policy "pokemon: owner edits while drafting" on public.team_pokemon
  for update to authenticated
  using (
    exists (select 1 from public.teams t where t.id = team_id and t.owner_id = auth.uid())
    and public.league_status_of(league_id) = 'drafting'
  )
  with check (
    exists (select 1 from public.teams t where t.id = team_id and t.owner_id = auth.uid())
  );

create policy "pokemon: owner removes while drafting" on public.team_pokemon
  for delete to authenticated
  using (
    exists (select 1 from public.teams t where t.id = team_id and t.owner_id = auth.uid())
    and public.league_status_of(league_id) = 'drafting'
  );

revoke update on public.team_pokemon from authenticated;
grant update (position, name, image_path) on public.team_pokemon to authenticated;

create policy "roster changes: members read" on public.roster_changes
  for select to authenticated using (public.is_member(league_id));

create policy "matches: members read" on public.matches
  for select to authenticated using (public.is_member(league_id));

create policy "matches: admin inserts while in progress" on public.matches
  for insert to authenticated
  with check (public.is_admin(league_id) and public.league_status_of(league_id) = 'in_progress');

create policy "matches: admin updates while in progress" on public.matches
  for update to authenticated
  using (public.is_admin(league_id) and public.league_status_of(league_id) = 'in_progress')
  with check (public.is_admin(league_id));

create policy "matches: admin deletes while in progress" on public.matches
  for delete to authenticated
  using (public.is_admin(league_id) and public.league_status_of(league_id) = 'in_progress');

revoke update on public.matches from authenticated;
grant update (team_a_id, team_b_id, games_a, games_b, stage, played_on, replay_urls, note)
  on public.matches to authenticated;

-- ---------------------------------------------------------------------------
-- League functions
-- ---------------------------------------------------------------------------

create function public.new_league_code() returns text
  language plpgsql volatile set search_path = ''
as $$
declare
  v_alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  v_code text;
begin
  loop
    v_code := '';
    for i in 1..6 loop
      v_code := v_code || substr(v_alphabet, 1 + floor(random() * length(v_alphabet))::int, 1);
    end loop;
    exit when not exists (select 1 from public.leagues where code = v_code);
  end loop;
  return v_code;
end;
$$;

create function public.create_league(
  p_name             text,
  p_join_password    text,
  p_pokemon_per_team int,
  p_max_players      int,
  p_playoff_spots    int,
  p_best_of          int,
  p_match_format     text,
  p_rules_md         text
) returns text
  language plpgsql security definer set search_path = ''
as $$
declare
  v_id   uuid;
  v_code text;
begin
  if auth.uid() is null then
    raise exception 'You must be logged in.' using errcode = 'P0001';
  end if;
  if char_length(coalesce(p_join_password, '')) < 4 then
    raise exception 'The join password must have at least 4 characters.' using errcode = 'P0001';
  end if;

  v_code := public.new_league_code();

  insert into public.leagues
    (code, name, admin_id, pokemon_per_team, max_players, playoff_spots, best_of, match_format, rules_md)
  values
    (v_code, btrim(p_name), auth.uid(), p_pokemon_per_team, p_max_players, p_playoff_spots,
     p_best_of, coalesce(p_match_format, ''), coalesce(p_rules_md, ''))
  returning id into v_id;

  insert into public.league_secrets (league_id, join_password_hash)
  values (v_id, extensions.crypt(p_join_password, extensions.gen_salt('bf')));

  insert into public.league_members (league_id, user_id) values (v_id, auth.uid());

  return v_code;
end;
$$;

create function public.join_league(p_code text, p_password text) returns text
  language plpgsql security definer set search_path = ''
as $$
declare
  v_league public.leagues;
  v_hash   text;
begin
  if auth.uid() is null then
    raise exception 'You must be logged in.' using errcode = 'P0001';
  end if;

  select * into v_league from public.leagues where code = upper(btrim(p_code)) for update;
  select join_password_hash into v_hash from public.league_secrets where league_id = v_league.id;

  if v_league.id is null or v_hash is null
     or extensions.crypt(coalesce(p_password, ''), v_hash) <> v_hash then
    raise exception 'Wrong league code or password.' using errcode = 'P0001';
  end if;

  if exists (select 1 from public.league_members where league_id = v_league.id and user_id = auth.uid()) then
    return v_league.code;
  end if;

  if v_league.status not in ('new', 'drafting') then
    raise exception 'This league is no longer accepting players.' using errcode = 'P0001';
  end if;

  if v_league.max_players is not null and public.player_count(v_league.id) >= v_league.max_players then
    raise exception 'This league is full.' using errcode = 'P0001';
  end if;

  insert into public.league_members (league_id, user_id) values (v_league.id, auth.uid());
  return v_league.code;
end;
$$;

-- Settings that can change depend on the status (SPEC §4).
create function public.update_league(
  p_league_id        uuid,
  p_name             text,
  p_pokemon_per_team int,
  p_max_players      int,
  p_playoff_spots    int,
  p_best_of          int,
  p_match_format     text,
  p_rules_md         text,
  p_join_password    text default null
) returns void
  language plpgsql security definer set search_path = ''
as $$
declare
  v_league public.leagues;
begin
  select * into v_league from public.leagues where id = p_league_id for update;
  if v_league.id is null or v_league.admin_id <> auth.uid() then
    raise exception 'Only the league admin can change settings.' using errcode = 'P0001';
  end if;

  if v_league.status = 'finished' then
    raise exception 'A finished league cannot be changed. Move it back to "in progress" first.'
      using errcode = 'P0001';
  end if;

  if v_league.status = 'in_progress' then
    if p_pokemon_per_team is distinct from v_league.pokemon_per_team
       or p_max_players is distinct from v_league.max_players
       or p_best_of is distinct from v_league.best_of
       or p_match_format is distinct from v_league.match_format
       or p_join_password is not null then
      raise exception 'While the league is in progress, only the name, rules and playoff spots can change.'
        using errcode = 'P0001';
    end if;
  end if;

  if exists (
    select 1 from public.team_pokemon p where p.league_id = p_league_id
    group by p.team_id having count(*) > p_pokemon_per_team
  ) then
    raise exception 'A team already has more than % Pokémon. Remove some first.', p_pokemon_per_team
      using errcode = 'P0001';
  end if;

  if p_max_players is not null and public.player_count(p_league_id) > p_max_players then
    raise exception 'The league already has more than % players.', p_max_players using errcode = 'P0001';
  end if;

  update public.leagues set
    name             = btrim(p_name),
    pokemon_per_team = p_pokemon_per_team,
    max_players      = p_max_players,
    playoff_spots    = p_playoff_spots,
    best_of          = p_best_of,
    match_format     = coalesce(p_match_format, ''),
    rules_md         = coalesce(p_rules_md, '')
  where id = p_league_id;

  if p_join_password is not null then
    if char_length(p_join_password) < 4 then
      raise exception 'The join password must have at least 4 characters.' using errcode = 'P0001';
    end if;
    update public.league_secrets
      set join_password_hash = extensions.crypt(p_join_password, extensions.gen_salt('bf'))
    where league_id = p_league_id;
  end if;
end;
$$;

-- What blocks drafting -> in_progress (SPEC §3.9). Empty = ready.
create function public.season_start_problems(p_league_id uuid) returns setof text
  language sql stable security definer set search_path = ''
as $$
  select p.username || ': no team'
  from public.league_members m
  join public.profiles p on p.id = m.user_id
  join public.leagues l on l.id = m.league_id
  where m.league_id = p_league_id
    and m.user_id <> l.admin_id
    and not exists (select 1 from public.teams t where t.league_id = m.league_id and t.owner_id = m.user_id)
  union all
  select format('%s''s %s: %s/%s Pokémon', p.username, t.name, count(tp.id), l.pokemon_per_team)
  from public.teams t
  join public.leagues l on l.id = t.league_id
  join public.profiles p on p.id = t.owner_id
  left join public.team_pokemon tp on tp.team_id = t.id
  where t.league_id = p_league_id
  group by t.id, t.name, p.username, l.pokemon_per_team
  having count(tp.id) <> l.pokemon_per_team
  union all
  select 'No teams yet'
  where not exists (select 1 from public.teams t where t.league_id = p_league_id);
$$;

create function public.set_league_status(p_league_id uuid, p_status public.league_status) returns void
  language plpgsql security definer set search_path = ''
as $$
declare
  v_league public.leagues;
  v_order  constant public.league_status[] := array['new', 'drafting', 'in_progress', 'finished'];
  v_from   int;
  v_to     int;
begin
  select * into v_league from public.leagues where id = p_league_id for update;
  if v_league.id is null or v_league.admin_id <> auth.uid() then
    raise exception 'Only the league admin can change the status.' using errcode = 'P0001';
  end if;

  v_from := array_position(v_order, v_league.status);
  v_to   := array_position(v_order, p_status);
  if abs(v_to - v_from) <> 1 then
    raise exception 'The status can only move one step at a time.' using errcode = 'P0001';
  end if;

  if v_league.status = 'drafting' and p_status = 'in_progress'
     and exists (select 1 from public.season_start_problems(p_league_id)) then
    raise exception 'Not every player has a complete team yet.' using errcode = 'P0001';
  end if;

  update public.leagues set status = p_status where id = p_league_id;
end;
$$;

create function public.set_public_link(p_league_id uuid, p_enabled boolean) returns text
  language plpgsql security definer set search_path = ''
as $$
declare
  v_token text;
begin
  if not public.is_admin(p_league_id) then
    raise exception 'Only the league admin can change the public link.' using errcode = 'P0001';
  end if;
  if p_enabled then
    v_token := encode(extensions.gen_random_bytes(18), 'hex');
  end if;
  update public.leagues set public_token = v_token where id = p_league_id;
  return v_token;
end;
$$;

-- ---------------------------------------------------------------------------
-- Team functions
-- ---------------------------------------------------------------------------

create function public.remove_member(p_league_id uuid, p_user_id uuid) returns void
  language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_admin(p_league_id) then
    raise exception 'Only the league admin can remove players.' using errcode = 'P0001';
  end if;
  if public.league_status_of(p_league_id) = 'finished' then
    raise exception 'A finished league cannot be changed.' using errcode = 'P0001';
  end if;
  if p_user_id = auth.uid() then
    raise exception 'The admin cannot remove themselves.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.teams where league_id = p_league_id and owner_id = p_user_id) then
    raise exception 'This player has a team. Remove the team instead.' using errcode = 'P0001';
  end if;
  delete from public.league_members where league_id = p_league_id and user_id = p_user_id;
end;
$$;

-- Removes a team with no matches, and its owner from the league (unless the owner is
-- the admin). Returns the league id so the caller can clean up the team's images.
create function public.remove_team(p_team_id uuid) returns uuid
  language plpgsql security definer set search_path = ''
as $$
declare
  v_team public.teams;
begin
  select * into v_team from public.teams where id = p_team_id;
  if v_team.id is null or not public.is_admin(v_team.league_id) then
    raise exception 'Only the league admin can remove teams.' using errcode = 'P0001';
  end if;
  if public.league_status_of(v_team.league_id) = 'finished' then
    raise exception 'A finished league cannot be changed.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.matches where p_team_id in (team_a_id, team_b_id)) then
    raise exception 'This team has recorded matches and cannot be removed.' using errcode = 'P0001';
  end if;

  delete from public.teams where id = p_team_id;
  if v_team.owner_id <> auth.uid() then
    delete from public.league_members where league_id = v_team.league_id and user_id = v_team.owner_id;
  end if;
  return v_team.league_id;
end;
$$;

-- Admin roster swap (SPEC §3.5). Returns the old image path so the caller can delete it.
create function public.swap_pokemon(p_pokemon_id uuid, p_new_name text, p_new_image_path text)
  returns text
  language plpgsql security definer set search_path = ''
as $$
declare
  v_row public.team_pokemon;
begin
  select * into v_row from public.team_pokemon where id = p_pokemon_id for update;
  if v_row.id is null or not public.is_admin(v_row.league_id) then
    raise exception 'Only the league admin can swap Pokémon.' using errcode = 'P0001';
  end if;
  if public.league_status_of(v_row.league_id) <> 'in_progress' then
    raise exception 'Swaps are only allowed while the league is in progress.' using errcode = 'P0001';
  end if;

  update public.team_pokemon
    set name = p_new_name, image_path = p_new_image_path
  where id = p_pokemon_id;

  insert into public.roster_changes (team_id, league_id, old_name, new_name, changed_by)
  values (v_row.team_id, v_row.league_id, v_row.name, btrim(p_new_name), auth.uid());

  return v_row.image_path;
end;
$$;

-- ---------------------------------------------------------------------------
-- Reading a whole league (members and spectators get the same shape)
-- ---------------------------------------------------------------------------

create function public.league_json(p_league_id uuid, p_public boolean) returns jsonb
  language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'league', (
      select to_jsonb(l) - 'public_token' - 'admin_id'
             || jsonb_build_object(
                  'admin_id', case when p_public then null else l.admin_id end,
                  'admin_username', (select username from public.profiles where id = l.admin_id),
                  'public_token', case when p_public then null else l.public_token end)
      from public.leagues l where l.id = p_league_id),
    'members', case when p_public then '[]'::jsonb else coalesce((
      select jsonb_agg(jsonb_build_object('user_id', m.user_id, 'username', p.username, 'joined_at', m.joined_at)
                       order by m.joined_at)
      from public.league_members m join public.profiles p on p.id = m.user_id
      where m.league_id = p_league_id), '[]'::jsonb) end,
    'teams', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', t.id, 'name', t.name, 'logo_path', t.logo_path, 'created_at', t.created_at,
               'owner_id', case when p_public then null else t.owner_id end,
               'owner_username', p.username,
               'pokemon', coalesce((
                 select jsonb_agg(jsonb_build_object('id', tp.id, 'name', tp.name, 'position', tp.position,
                                                     'image_path', tp.image_path)
                                  order by tp.position, tp.created_at)
                 from public.team_pokemon tp where tp.team_id = t.id), '[]'::jsonb))
             order by t.name)
      from public.teams t join public.profiles p on p.id = t.owner_id
      where t.league_id = p_league_id), '[]'::jsonb),
    'matches', coalesce((
      select jsonb_agg(to_jsonb(m) - 'created_by' order by m.played_on desc, m.created_at desc)
      from public.matches m where m.league_id = p_league_id), '[]'::jsonb),
    'roster_changes', coalesce((
      select jsonb_agg(jsonb_build_object('id', r.id, 'team_id', r.team_id, 'old_name', r.old_name,
                                          'new_name', r.new_name, 'changed_at', r.changed_at)
                       order by r.changed_at)
      from public.roster_changes r where r.league_id = p_league_id), '[]'::jsonb)
  );
$$;

create function public.get_league(p_code text) returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
declare
  v_id uuid;
begin
  select id into v_id from public.leagues where code = upper(btrim(p_code));
  if v_id is null or not public.is_member(v_id) then
    raise exception 'League not found, or you are not a member.' using errcode = 'P0001';
  end if;
  return public.league_json(v_id, false);
end;
$$;

create function public.get_public_league(p_token text) returns jsonb
  language plpgsql stable security definer set search_path = ''
as $$
declare
  v_id uuid;
begin
  select id into v_id from public.leagues where public_token = p_token and p_token is not null;
  if v_id is null then
    raise exception 'This public link does not exist or was turned off.' using errcode = 'P0001';
  end if;
  return public.league_json(v_id, true);
end;
$$;

-- Used by the keep-alive workflow.
create function public.ping() returns int language sql stable return 1;

-- ---------------------------------------------------------------------------
-- Function privileges: internal helpers are not callable from the API.
-- ---------------------------------------------------------------------------

revoke execute on all functions in schema public from public, anon, authenticated;

grant execute on function
  public.create_league(text, text, int, int, int, int, text, text),
  public.join_league(text, text),
  public.update_league(uuid, text, int, int, int, int, text, text, text),
  public.season_start_problems(uuid),
  public.set_league_status(uuid, public.league_status),
  public.set_public_link(uuid, boolean),
  public.remove_member(uuid, uuid),
  public.remove_team(uuid),
  public.swap_pokemon(uuid, text, text),
  public.get_league(text)
  to authenticated;

-- Policies call these as the querying role.
grant execute on function
  public.is_member(uuid), public.is_admin(uuid), public.league_status_of(uuid),
  public.pokemon_key(text)
  to authenticated;

grant execute on function public.get_public_league(text), public.ping() to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Storage: one public bucket for logos and Pokémon pictures.
-- Paths: <league_id>/<team_id>/<random>.<ext>
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('images', 'images', true, 2 * 1024 * 1024, array['image/webp', 'image/png', 'image/jpeg']);

-- Owner of the team (or someone creating a team that does not exist yet), or the league admin.
create function public.can_write_team_files(p_object_name text) returns boolean
  language plpgsql stable security definer set search_path = ''
as $$
declare
  v_parts text[] := string_to_array(p_object_name, '/');
  v_league uuid;
  v_team   uuid;
begin
  if array_length(v_parts, 1) <> 3 then
    return false;
  end if;
  begin
    v_league := v_parts[1]::uuid;
    v_team   := v_parts[2]::uuid;
  exception when invalid_text_representation then
    return false;
  end;

  if public.is_admin(v_league) then
    return true;
  end if;
  if not public.is_member(v_league) then
    return false;
  end if;
  return exists (select 1 from public.teams where id = v_team and league_id = v_league and owner_id = auth.uid())
      or not exists (select 1 from public.teams where id = v_team);
end;
$$;

create function public.can_read_league_files(p_object_name text) returns boolean
  language plpgsql stable security definer set search_path = ''
as $$
begin
  return public.is_member(split_part(p_object_name, '/', 1)::uuid);
exception when invalid_text_representation then
  return false;
end;
$$;

grant execute on function public.can_write_team_files(text), public.can_read_league_files(text)
  to authenticated;

create policy "images: upload own team files" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'images' and public.can_write_team_files(name));

create policy "images: replace own team files" on storage.objects
  for update to authenticated
  using (bucket_id = 'images' and public.can_write_team_files(name));

create policy "images: delete own team files" on storage.objects
  for delete to authenticated
  using (bucket_id = 'images' and public.can_write_team_files(name));

-- Listing (needed to clean up after removing a team). Downloads use public URLs.
create policy "images: members list league files" on storage.objects
  for select to authenticated
  using (bucket_id = 'images' and public.can_read_league_files(name));
