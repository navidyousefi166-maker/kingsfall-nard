create table nard.league_levels(account_id uuid primary key, level integer not null check(level>=1));
create table nard.leagues(id bigint generated always as identity primary key, first_day date, finished boolean not null default false);
create table nard.league_members(
 league_id bigint not null references nard.leagues, account_id uuid not null, seat integer not null check(seat between 1 and 8),
 entry_level integer not null, active boolean not null default true,
 primary key(league_id,account_id), unique(league_id,seat)
);
create unique index league_one_group on nard.league_members(account_id) where active;
create index league_latest on nard.league_members(account_id,league_id desc);
create table nard.league_fixtures(
 id bigint generated always as identity primary key, league_id bigint not null references nard.leagues,
 night integer not null check(night between 1 and 7), starts_at timestamptz not null,
 p1 uuid not null,p2 uuid not null,ready1 boolean not null default false,ready2 boolean not null default false,
 wins1 integer not null default 0,wins2 integer not null default 0, game_id uuid, winner uuid, done boolean not null default false,
 check(p1<>p2),check(winner is null or winner in(p1,p2)), unique(league_id,p1,p2)
);
create index league_pending on nard.league_fixtures(starts_at) where not done;
create function nard.league_table(gid bigint)
returns table(account_id uuid,seat integer,points bigint,diff bigint,place bigint)
language sql stable set search_path='' as $$
 with scores as (
 select m.account_id,m.seat,count(f.id) filter(where f.winner=m.account_id) points,
 coalesce(sum(case when f.p1=m.account_id then f.wins1-f.wins2 else f.wins2-f.wins1 end),0) diff
 from nard.league_members m left join nard.league_fixtures f on f.league_id=m.league_id and f.done and m.account_id in(f.p1,f.p2)
 where m.league_id=gid group by m.account_id,m.seat)
 select *,row_number() over(order by points desc,diff desc,seat) from scores
$$;
create function nard.league_join(u uuid) returns void language plpgsql set search_path='' as $$
declare gid bigint; lv integer; n integer; players uuid[]; ring integer[]:=array[1,2,3,4,5,6,7,8]; day1 date; local_now timestamp:=clock_timestamp() at time zone 'Asia/Tehran';
begin
 perform pg_advisory_xact_lock(75240911);
 if exists(select from nard.league_members where account_id=u and active) then return; end if;
 select coalesce((select level from nard.league_levels where account_id=u),1) into lv;
 select g.id into gid from nard.leagues g join nard.league_members m on m.league_id=g.id
 where g.first_day is null and not g.finished group by g.id
 having count(*)<8 and (greatest(max(m.entry_level),lv)<=9 or
 least(min(m.entry_level),lv)>=greatest(5,((greatest(max(m.entry_level),lv)-1)/5-1)*5))
 order by g.id limit 1;
 if gid is null then insert into nard.leagues default values returning id into gid; end if;
 select count(*)+1 into n from nard.league_members where league_id=gid;
 insert into nard.league_members values(gid,u,n,lv,true);
 if n=8 then
 day1:=local_now::date + case when local_now::time>=time '22:00' then 1 else 0 end;
 update nard.leagues set first_day=day1 where id=gid;
 select array_agg(account_id order by seat) into players from nard.league_members where league_id=gid;
 for rd in 1..7 loop
  for i in 1..4 loop
   insert into nard.league_fixtures(league_id,night,starts_at,p1,p2)
   values(gid,rd,((day1+rd-1)+time '22:00') at time zone 'Asia/Tehran',players[ring[i]],players[ring[9-i]]);
  end loop;
  ring:=array[ring[1],ring[8]]||ring[2:7];
 end loop;
 end if;
end $$;
create function nard.league_tick() returns void language plpgsql set search_path='' as $$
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
 if not(f.ready1 and f.ready2) or blocked1 or blocked2 then
  if clock_timestamp()>=f.starts_at+interval '2 minutes' then
   update nard.league_fixtures set done=true,winner=case when (f.ready1 and not blocked1)<>(f.ready2 and not blocked2)
   then case when f.ready1 and not blocked1 then f.p1 else f.p2 end end where id=f.id;
  end if;
  continue;
 end if;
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
end $$;
create function public.nard_league(action text default 'status') returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); g nard.leagues; lv int; rows jsonb; fixtures jsonb;
begin
 if u is null or not exists(select from auth.users where id=u and email is not null and not coalesce(is_anonymous,false)) then raise exception 'Sign in required'; end if;
 if action not in ('status','join','watch') or action is null then raise exception 'Invalid action'; end if;
 if action='join' then perform nard.league_join(u); end if;
 select l.* into g from nard.league_members m join nard.leagues l on l.id=m.league_id where m.account_id=u order by m.active desc,l.id desc limit 1;
 select coalesce((select level from nard.league_levels where account_id=u),1) into lv;
 if g.id is null then return jsonb_build_object('state','new','level',lv); end if;
 update nard.league_fixtures set ready1=ready1 or p1=u,ready2=ready2 or p2=u where league_id=g.id and not done and starts_at<=clock_timestamp() and starts_at+interval '2 minutes'>clock_timestamp() and ((p1=u and not ready1) or (p2=u and not ready2));
 if action='watch' then return jsonb_build_object('game',(select f.game_id from nard.league_fixtures f join nard.games gm on gm.id=f.game_id where f.league_id=g.id and u in(f.p1,f.p2) and gm.phase in('roll','move') limit 1)); end if;
 select jsonb_agg(jsonb_build_object('name',coalesce(p.username,'بازیکن '||t.seat),'seat',t.seat,'me',t.account_id=u,'level',coalesce(ll.level,1),'points',t.points,'diff',t.diff,'place',t.place) order by t.place)
 into rows from nard.league_table(g.id) t left join nard.profile_usernames p using(account_id) left join nard.league_levels ll using(account_id);
 select jsonb_agg(jsonb_build_object('night',f.night,'at',f.starts_at,'opponent',coalesce(p.username,'بازیکن '||m.seat),'done',f.done,'score',case when f.p1=u then array[f.wins1,f.wins2] else array[f.wins2,f.wins1] end,'result',case when f.winner=u then 'win' when f.winner is not null then 'loss' else 'none' end,'game',case when not f.done and gm.phase in('roll','move') then f.game_id end) order by f.night) into fixtures
 from nard.league_fixtures f join nard.league_members m on m.league_id=f.league_id and m.account_id=case when f.p1=u then f.p2 else f.p1 end left join nard.profile_usernames p on p.account_id=m.account_id left join nard.games gm on gm.id=f.game_id where f.league_id=g.id and u in(f.p1,f.p2);
 return jsonb_build_object('state',case when g.finished then 'finished' when g.first_day is null then 'waiting' else 'running' end,'level',lv,'rows',rows,'fixtures',coalesce(fixtures,'[]'));
end $$;
create function public.nard_league_leaderboard() returns table(username text,tournament_wins bigint,quick_play_wins bigint,league_level integer) language sql stable security definer set search_path='' as $$
 select s.username,s.tournament_wins,s.quick_play_wins,coalesce(l.level,1)
 from public.nard_leaderboard() s join nard.profile_usernames p on p.username=s.username left join nard.league_levels l using(account_id)
 order by (20*s.tournament_wins+s.quick_play_wins) desc,s.username
$$;
revoke all on nard.league_levels,nard.leagues,nard.league_members,nard.league_fixtures from public,anon,authenticated;
revoke all on function nard.league_join(uuid),nard.league_tick(),nard.league_table(bigint),public.nard_league(text),public.nard_league_leaderboard() from public,anon,authenticated;
grant execute on function public.nard_league(text) to authenticated;
grant execute on function public.nard_league_leaderboard() to anon,authenticated;
select cron.schedule('nard-league-rounds','5 seconds','select nard.league_tick()');
