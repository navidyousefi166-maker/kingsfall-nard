create or replace function public.nard_match_route()
returns jsonb language sql stable security definer set search_path = ''
as $$
  select coalesce((
    select jsonb_build_object('game_id', g.id, 'priority', a.priority,
      'kind', case when a.priority=3 then 'league' when a.priority=2 then 'tournament'
                   when g.lobby_id is not null or g.room_code is not null then 'room' else 'quick' end)
    from nard.active_game_accounts a
    join nard.games g on g.id=a.game_id
    where a.account_id=auth.uid() and auth.uid() is not null
      and auth.uid() in (g.white_id,g.black_id)
      and g.phase in ('roll','move') and g.white_id is not null and g.black_id is not null
    order by a.priority desc, g.touched desc, g.id limit 1
  ), '{}'::jsonb);
$$;
revoke all on function public.nard_match_route() from public, anon;
grant execute on function public.nard_match_route() to authenticated;
