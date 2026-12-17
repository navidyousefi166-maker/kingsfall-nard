CREATE OR REPLACE FUNCTION nard.league_tick()
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare f nard.league_fixtures; g nard.games; w uuid; a int;b int; gid bigint; next_game uuid; blocked1 boolean;blocked2 boolean;
begin
 for f in select * from nard.league_fixtures where not done and starts_at<=clock_timestamp() order by starts_at,id for update skip locked loop
 if f.game_id is not null then
  select * into g from nard.games where id=f.game_id;
  if g.phase in ('roll','move') then continue; end if;
  w:=case g.winner when 1 then g.white_id when -1 then g.black_id end;
  if w=f.p1 then f.wins1:=f.wins1+1; elsif w=f.p2 then f.wins2:=f.wins2+1; end if;
  update nard.league_fixtures set wins1=f.wins1,wins2=f.wins2,game_id=null,
    done=greatest(f.wins1,f.wins2)>=2,winner=case when greatest(f.wins1,f.wins2)>=2 then w end where id=f.id;
  if greatest(f.wins1,f.wins2)>=2 then continue; end if;
 end if;
 select exists(select from nard.active_game_accounts where account_id=f.p1) or exists(select from nard.tournament_entries e join nard.tournaments t on t.id=e.tournament_id where t.phase='running' and not e.eliminated and e.account_id=f.p1),
 exists(select from nard.active_game_accounts where account_id=f.p2) or exists(select from nard.tournament_entries e join nard.tournaments t on t.id=e.tournament_id where t.phase='running' and not e.eliminated and e.account_id=f.p2)
 into blocked1,blocked2;
 if blocked1 or blocked2 then continue; end if;
 loop a:=nard.secure_die();b:=nard.secure_die();exit when a<>b;end loop;
 begin
  insert into nard.games(white_id,black_id,phase,turn,dice,rolled,quick_play_ranked,rematch_declined)
  values(f.p1,f.p2,'move',case when a>b then 1 else -1 end,array[a,b],array[a,b],false,true) returning id into next_game;
  update nard.league_fixtures set game_id=next_game where id=f.id;
 exception when unique_violation then null;
 end;
 end loop;
 for gid in select id from nard.leagues l where first_day is not null and not finished and not exists(select from nard.league_fixtures f2 where f2.league_id=l.id and not f2.done) for update skip locked loop
  insert into nard.league_levels(account_id,level)
  select m.account_id,greatest(1,m.entry_level+case when t.place=1 then 2 when t.place<=4 then 1 when t.place=8 then -2 else -1 end)
  from nard.league_members m join nard.league_table(gid) t using(account_id) where m.league_id=gid
  on conflict(account_id) do update set level=excluded.level;
  update nard.leagues set finished=true where id=gid;
  update nard.league_members set active=false where league_id=gid;
 end loop;
end $function$
;
CREATE OR REPLACE FUNCTION public.nard_league(action text DEFAULT 'status'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u uuid:=auth.uid(); g nard.leagues; lv int; rows jsonb; fixtures jsonb;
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
 return jsonb_build_object('state',case when g.finished then 'finished' when g.first_day is null then 'waiting' else 'running' end,'level',lv,'rows',rows,'fixtures',coalesce(fixtures,'[]'));
end $function$
;
