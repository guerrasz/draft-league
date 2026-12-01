-- Delete a whole league (SPEC §3.11). Admin only, any status, confirmed by typing the
-- league name. Members, teams, rosters, swaps, matches and the join password go with it
-- (ON DELETE CASCADE). Images are removed by the app before calling this, because only
-- the league admin may delete them and that check needs the league to still exist.

create function public.delete_league(p_league_id uuid, p_confirm_name text) returns void
  language plpgsql security definer set search_path = ''
as $$
declare
  v_league public.leagues;
begin
  select * into v_league from public.leagues where id = p_league_id for update;
  if v_league.id is null or v_league.admin_id <> auth.uid() then
    raise exception 'Only the league admin can delete the league.' using errcode = 'P0001';
  end if;
  if btrim(coalesce(p_confirm_name, '')) <> v_league.name then
    raise exception 'The name you typed does not match the league name.' using errcode = 'P0001';
  end if;

  delete from public.leagues where id = p_league_id;
end;
$$;

revoke execute on function public.delete_league(uuid, text) from public, anon;
grant execute on function public.delete_league(uuid, text) to authenticated;
