CREATE OR REPLACE FUNCTION public.nard_league(action text DEFAULT 'status'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u uuid:=auth.uid(); g nard.leagues; lv int; rows jsonb; fixtures jsonb; group_fixtures jsonb;
begin
 if u is null or not exists(select from auth.users where id=u and email is not null and not coalesce(is_anonymous,false)) then raise exception 'Sign in required'; end if;
 if action not in ('status','join','watch') or action is null then raise exception 'Invalid action'; end if;
 if action='join' then perform nard.league_join(u); end if;
 select l.* into g from nard.league_members m join nard.leagues l on l.id=m.league_id where m.account_id=u order by m.active desc,l.id desc limit 1;
 select coalesce((select level from nard.league_levels where account_id=u),1) into lv;
 if g.id is null then return jsonb_build_object('state','new','level',lv); end if;
 if action='watch' then return jsonb_build_object('game',(select f.game_id from nard.league_fixtures f join nard.games gm on gm.id=f.game_id where f.league_id=g.id and u in(f.p1,f.p2) and gm.phase in('roll','move') limit 1)); end if;
 select jsonb_agg(jsonb_build_object('name',coalesce(p.username,'بازیکن '||t.seat),'seat',t.seat,'me',t.account_id=u,'level',coalesce(ll.level,1),'points',t.points,'diff',t.diff,'place',t.place) order by t.place)
 into rows from nard.league_table(g.id) t left join nard.profile_usernames p using(account_id) left join nard.league_levels ll using(account_id);
 select jsonb_agg(jsonb_build_object('night',f.night,'at',f.starts_at,'opponent',coalesce(p.username,'بازیکن '||m.seat),'done',f.done,'score',case when f.p1=u then array[f.wins1,f.wins2] else array[f.wins2,f.wins1] end,'result',case when f.winner=u then 'win' when f.winner is not null then 'loss' else 'none' end,'game',case when not f.done and gm.phase in('roll','move') then f.game_id end) order by f.night) into fixtures
 from nard.league_fixtures f join nard.league_members m on m.league_id=f.league_id and m.account_id=case when f.p1=u then f.p2 else f.p1 end left join nard.profile_usernames p on p.account_id=m.account_id left join nard.games gm on gm.id=f.game_id where f.league_id=g.id and u in(f.p1,f.p2);
 select coalesce(jsonb_agg(jsonb_build_object(
   'night',f.night,'at',f.starts_at,
   'player1',coalesce(a.username,'بازیکن '||m1.seat),
   'player2',coalesce(b.username,'بازیکن '||m2.seat),
   'mine',u in(f.p1,f.p2),
   'score',array[f.wins1,f.wins2],
   'winner',case when f.winner=f.p1 then 1 when f.winner=f.p2 then 2 else null end,
   'state',case when f.done then 'done' when gm.phase in('roll','move') then 'playing'
                 when f.starts_at<=clock_timestamp() then 'pending' else 'scheduled' end
 ) order by f.night,f.id),'[]'::jsonb) into group_fixtures
 from nard.league_fixtures f
 join nard.league_members m1 on m1.league_id=f.league_id and m1.account_id=f.p1
 join nard.league_members m2 on m2.league_id=f.league_id and m2.account_id=f.p2
 left join nard.profile_usernames a on a.account_id=f.p1
 left join nard.profile_usernames b on b.account_id=f.p2
 left join nard.games gm on gm.id=f.game_id
 where f.league_id=g.id;
 return jsonb_build_object('state',case when g.finished then 'finished' when g.first_day is null then 'waiting' else 'running' end,'level',lv,'rows',rows,'fixtures',coalesce(fixtures,'[]'),'group_fixtures',group_fixtures);
end $function$
;
