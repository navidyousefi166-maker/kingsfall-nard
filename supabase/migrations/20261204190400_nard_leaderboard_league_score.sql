create or replace function public.nard_league_leaderboard()
returns table(username text,tournament_wins bigint,quick_play_wins bigint,league_level integer)
language sql stable security definer set search_path=''
as $$
 select s.username,s.tournament_wins,s.quick_play_wins,coalesce(l.level,1)
 from public.nard_leaderboard() s join nard.profile_usernames p on p.username=s.username left join nard.league_levels l using(account_id)
 order by (20*s.tournament_wins+s.quick_play_wins+50::bigint*coalesce(l.level,1)) desc,s.username
$$;
