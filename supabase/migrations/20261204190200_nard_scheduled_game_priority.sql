alter table nard.games add column league_fixture_id bigint;
update nard.games g set league_fixture_id=f.id from nard.league_fixtures f where f.game_id=g.id;
alter table nard.active_game_accounts add column priority smallint not null default 1;
update nard.active_game_accounts a set priority=case when g.league_fixture_id is not null then 3 else 2 end from nard.games g where a.game_id=g.id and (g.league_fixture_id is not null or g.tournament_id is not null);
alter table nard.active_game_accounts drop constraint active_game_accounts_pkey, add primary key(account_id,priority);
CREATE OR REPLACE FUNCTION nard.sync_active_game_accounts()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  if TG_OP='UPDATE' then
    if old.white_id is not distinct from new.white_id and old.black_id is not distinct from new.black_id
      and (old.phase in ('waiting','roll','move')) = (new.phase in ('waiting','roll','move')) then
      return new;
    end if;
    delete from nard.active_game_accounts where game_id=old.id;
  end if;
  if new.phase in ('waiting','roll','move') then
    insert into nard.active_game_accounts(account_id,game_id,priority)
    select participant,new.id,case when new.league_fixture_id is not null then 3 when new.tournament_id is not null then 2 else 1 end from unnest(array[new.white_id,new.black_id]) as participant
    where participant is not null order by participant;
  end if;
  return new;
end $function$
;
CREATE OR REPLACE FUNCTION nard.guard_tournament_game()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
 if new.league_fixture_id is not null or new.phase not in ('waiting','roll','move') then return new;end if;
 if tg_op='UPDATE' then
  if old.phase in ('waiting','roll','move') and old.white_id is not distinct from new.white_id and old.black_id is not distinct from new.black_id then return new;end if;
 end if;
 if exists(select 1 from nard.tournament_entries e join nard.tournaments t on t.id=e.tournament_id where t.phase='running' and not e.eliminated and e.account_id in(new.white_id,new.black_id) and e.tournament_id is distinct from new.tournament_id) then
 raise exception 'Active tournament reserves this account';end if;
 return new;
end $function$
;
CREATE OR REPLACE FUNCTION nard.tournament_process(p_tournament uuid, p_event_game uuid)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare t nard.tournaments;m nard.tournament_matches;l nard.tournament_matches;h nard.tournament_matches;g nard.games;a int;b int;w uuid;players uuid[];i int;r int;n int;slots int;rounds int;
begin
 perform pg_advisory_xact_lock(772536181);
 if p_tournament is null then
  insert into nard.tournaments(best_of) values((select best_of from nard.tournament_settings where singleton)) on conflict do nothing;
 end if;
 for t in select * from nard.tournaments where (p_tournament is null and phase in ('open','running')) or (id=p_tournament and phase='running') order by starts_at loop
  if t.phase='open' then
   if clock_timestamp()<t.starts_at then continue;end if;
   select array_agg(account_id order by random()),count(*) into players,n from nard.tournament_entries where tournament_id=t.id;
   if n<2 then
    update nard.tournaments set phase='done' where id=t.id;
    update nard.tournament_entries set eliminated=true where tournament_id=t.id;
    insert into nard.tournaments(best_of) values((select best_of from nard.tournament_settings where singleton)) on conflict do nothing;continue;
   end if;
   slots:=2;rounds:=1;
   while slots<n loop slots:=slots*2;rounds:=rounds+1;end loop;
   update nard.tournaments set phase='running',round=1,total_rounds=rounds where id=t.id;
   for i in 1..(slots/2) loop
    insert into nard.tournament_matches(tournament_id,round,slot,p1,p2,deadline)
    values(t.id,1,i,players[i],players[slots/2+i],clock_timestamp()+interval '60 seconds');
   end loop;
   t.total_rounds:=rounds;
   insert into nard.tournaments(best_of) values((select best_of from nard.tournament_settings where singleton)) on conflict do nothing;
  end if;
  -- Pre-create the entire bracket. Infinity marks a slot awaiting its feeder matches.
  for r in 2..t.total_rounds loop
   for i in 1..(power(2,t.total_rounds-r)::int) loop
    insert into nard.tournament_matches(tournament_id,round,slot,deadline)
    values(t.id,r,i,'infinity'::timestamptz) on conflict(tournament_id,round,slot) do nothing;
   end loop;
  end loop;
  -- Process in feeder order, not by a global round barrier.
  for m in select * from nard.tournament_matches where tournament_id=t.id and phase<>'done' order by round,slot loop
   w:=null;
   if m.round>1 and m.phase='ready' and m.deadline='infinity'::timestamptz then
    select * into l from nard.tournament_matches where tournament_id=t.id and round=m.round-1 and slot=m.slot*2-1;
    select * into h from nard.tournament_matches where tournament_id=t.id and round=m.round-1 and slot=m.slot*2;
    update nard.tournament_matches set p1=case when l.phase='done' then l.winner end,p2=case when h.phase='done' then h.winner end where id=m.id returning * into m;
    if l.phase is distinct from 'done' or h.phase is distinct from 'done' then continue;end if;
    update nard.tournament_matches set deadline=clock_timestamp()+interval '60 seconds' where id=m.id returning * into m;
   end if;
   if m.phase='playing' then
    if p_event_game is not null and m.game_id is distinct from p_event_game then continue;end if;
    select * into g from nard.games where id=m.game_id;
    if p_event_game is null and g.phase in ('roll','move') and g.tournament_waiting and clock_timestamp()>=m.deadline then
    update nard.games set phase='done',winner=case when m.ready1 and not m.ready2 then 1 when m.ready2 and not m.ready1 then -1 else null end,tournament_waiting=false,end_reason='absence',version=version+1,touched=clock_timestamp() where id=g.id and tournament_waiting and phase in ('roll','move') returning * into g;
    if not found then continue;end if;
   end if;
   if not found or g.phase not in ('done','left') then continue;end if;
    w:=case g.winner when 1 then g.white_id when -1 then g.black_id else null end;
    -- An absent player forfeits the series, preserving existing absence rules.
    if w is not null and g.end_reason is distinct from 'absence' then
      update nard.tournament_matches set wins1=wins1+case when w=m.p1 then 1 else 0 end,wins2=wins2+case when w=m.p2 then 1 else 0 end where id=m.id returning * into m;
      if greatest(m.wins1,m.wins2)<(t.best_of+1)/2 then
        loop a:=nard.secure_die();b:=nard.secure_die();exit when a<>b;end loop;
        insert into nard.games(white_id,black_id,phase,turn,rolled,dice,tournament_id,tournament_waiting) values(m.p1,m.p2,'move',case when a>b then 1 else -1 end,array[a,b],array[a,b],t.id,true) returning * into g;
        update nard.tournament_matches set game_id=g.id,ready1=false,ready2=false,deadline=clock_timestamp()+interval '60 seconds' where id=m.id;
        continue;
      end if;
    end if;
   elsif m.p1 is null or m.p2 is null then w:=coalesce(m.p1,m.p2);
   else
    if exists(select 1 from nard.active_game_accounts x where x.priority=2 and x.account_id in(m.p1,m.p2)) then continue;end if;
    loop a:=nard.secure_die();b:=nard.secure_die();exit when a<>b;end loop;
    insert into nard.games(white_id,black_id,phase,turn,rolled,dice,tournament_id,tournament_waiting) values(m.p1,m.p2,'move',case when a>b then 1 else -1 end,array[a,b],array[a,b],t.id,true) returning * into g;
    update nard.tournament_matches set phase='playing',game_id=g.id,ready1=false,ready2=false,deadline=clock_timestamp()+interval '60 seconds' where id=m.id;
    continue;
   
   end if;
   update nard.tournament_matches set phase='done',winner=w where id=m.id;
   update nard.tournament_entries set eliminated=true where tournament_id=t.id and account_id in(m.p1,m.p2) and account_id is distinct from w;
  end loop;
  select * into m from nard.tournament_matches where tournament_id=t.id and round=t.total_rounds and slot=1;
  if m.phase='done' then
   update nard.tournaments set phase='done',champion=m.winner,round=t.total_rounds where id=t.id;
   update nard.tournament_entries set eliminated=true where tournament_id=t.id;
  else
   update nard.tournaments set round=coalesce((select max(x.round) from nard.tournament_matches x where x.tournament_id=t.id and x.deadline<>'infinity'::timestamptz),1) where id=t.id;
  end if;
 end loop;
end $function$
;
CREATE OR REPLACE FUNCTION nard.league_tick()
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare f nard.league_fixtures; g nard.games; w uuid; a int;b int; gid bigint; next_game uuid;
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
 loop a:=nard.secure_die();b:=nard.secure_die();exit when a<>b;end loop;
 begin
  insert into nard.games(white_id,black_id,phase,turn,dice,rolled,quick_play_ranked,rematch_declined,league_fixture_id)
  values(f.p1,f.p2,'move',case when a>b then 1 else -1 end,array[a,b],array[a,b],false,true,f.id) returning id into next_game;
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
CREATE OR REPLACE FUNCTION public.nard_play(action text, game_id uuid DEFAULT NULL::uuid, revision integer DEFAULT NULL::integer, source_point integer DEFAULT NULL::integer, target_point integer DEFAULT NULL::integer, die integer DEFAULT NULL::integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u uuid:=auth.uid();g nard.games; seat int; a int;b int; nextpos int[];best int;
begin
 if u is null then raise exception 'Sign in required';end if;
 perform nard.check_rpc_rate(u, case when action='status' then 'play_status' when action='roll' then 'play_roll' when action='move' then 'play_move' else 'play_control' end, case when action='roll' then 5 else 10 end, 1);
 if action in ('arrive','join') or (action='status' and exists(select 1 from nard.games x where x.id=game_id and x.white_id=u and x.phase='waiting' and x.quick_play_ranked and x.room_code is null and x.lobby_id is null and x.tournament_id is null)) then
  perform pg_advisory_xact_lock(772536181);
 end if;
 if action='join' then
  update nard.games set phase='left',version=version+1,touched=clock_timestamp()
   where white_id=u and phase='waiting' and ((room_code is null and touched<=clock_timestamp()-interval '45 seconds') or (room_code is not null and room_expires_at<=clock_timestamp()));
  select * into g from nard.games where u in(white_id,black_id) and phase in ('waiting','roll','move')
   
   order by (league_fixture_id is not null) desc,(tournament_id is not null) desc,touched desc limit 1 for update;
  if not found then
   insert into nard.games(white_id) values(u) returning * into g;
  end if;
 else
  select * into g from nard.games where id=game_id and u in(white_id,black_id) for update;
  if not found then raise exception 'Game unavailable'; end if;
 end if;
 if action in ('status','join') and g.quick_queue_match_id is not null then
  select * into g from nard.games x where x.id=g.quick_queue_match_id and u in(x.white_id,x.black_id) for update;
  if not found then raise exception 'Game unavailable';end if;
 end if;
 if action in ('status','join') and g.phase='waiting' and g.quick_play_ranked and g.room_code is null and g.lobby_id is null and g.tournament_id is null then
  if g.touched<=clock_timestamp()-interval '45 seconds' then
   update nard.games set phase='left',version=version+1,touched=clock_timestamp() where id=g.id returning * into g;
  else
   update nard.games set touched=clock_timestamp() where id=g.id returning * into g;
   perform nard.match_ranked_queue();
   select * into g from nard.games x where x.id=g.id;
   if g.quick_queue_match_id is not null then
    select * into g from nard.games x where x.id=g.quick_queue_match_id and u in(x.white_id,x.black_id) for update;
    if not found then raise exception 'Game unavailable';end if;
   end if;
  end if;
 end if;
 seat:=case when u=g.white_id then 1 else -1 end;
 if action='arrive' then
  if g.tournament_waiting and g.phase in ('roll','move') then
   update nard.tournament_matches m set ready1=m.ready1 or m.p1=u,ready2=m.ready2 or m.p2=u where m.game_id=g.id and m.phase='playing' and m.deadline>clock_timestamp() and u in(m.p1,m.p2);
   if exists(select 1 from nard.tournament_matches m where m.game_id=g.id and m.ready1 and m.ready2 and m.deadline>clock_timestamp()) then
    update nard.games set tournament_waiting=false,version=version+1,touched=clock_timestamp() where id=g.id returning * into g;
   end if;
  end if;
  action:='status';
 end if;
 if g.tournament_waiting and action in ('roll','move') then raise exception 'Waiting for opponent arrival';end if;
 if g.phase in ('roll','move') and g.turn_deadline <= clock_timestamp() then
   update nard.games set phase='done',winner=-g.turn,end_reason='timeout',version=version+1,touched=clock_timestamp() where id=g.id returning * into g;
 elsif g.phase='done' and g.end_reason='timeout' then
   null;
 elsif action='status' and g.phase='waiting' then
   update nard.games set touched=clock_timestamp() where id=g.id returning * into g;
 elsif action='leave' and g.phase in ('waiting','move','roll') then
   update nard.games set phase='left',winner=case when black_id is not null then -seat end,version=version+1 where id=g.id returning * into g;
 elsif action in ('roll','move') then
   if revision is distinct from g.version or g.turn<>seat or g.phase<>action then raise exception 'Turn changed';end if;
   if action='roll' then
    a:=nard.secure_die();b:=nard.secure_die();
    g.dice:=case when a=b then array[a,a,a,a] else array[a,b] end;g.rolled:=g.dice;g.phase:='move';
   else
    if die is null or not(die=any(g.dice)) then raise exception 'Invalid die';end if;
    select after_pos into nextpos from nard.steps(g.pos,seat,die) where src=source_point and dst=target_point;
    if nextpos is null then raise exception 'Invalid move';end if;
    best:=nard.depth(g.pos,seat,g.dice);
    if best<>1+nard.depth(nextpos,seat,nard.rest(g.dice,die)) or
      (best=1 and exists(select from unnest(g.dice) d where d>die and exists(select from nard.steps(g.pos,seat,d)))) then raise exception 'Use available dice';end if;
    g.pos:=nextpos;g.dice:=nard.rest(g.dice,die);
   end if;
   if 15=any(g.pos[27:28]) then g.phase:='done';g.winner:=seat;
   elsif nard.depth(g.pos,seat,g.dice)=0 then g.phase:='roll';g.turn:=-seat;g.dice:='{}';end if;
   update nard.games set pos=g.pos,dice=g.dice,rolled=g.rolled,phase=g.phase,turn=g.turn,winner=g.winner,version=version+1,touched=clock_timestamp() where id=g.id returning * into g;
 elsif action not in ('join','status','leave') then raise exception 'Unknown action';end if;
 return jsonb_build_object('id',g.id,'seat',seat,'phase',g.phase,'version',g.version,'t',g.turn,'ds',g.dice,'rolled',g.rolled,'winner',g.winner,'end_reason',g.end_reason,'private_room',g.room_code is not null or g.lobby_id is not null,'lobby_id',g.lobby_id,'tournament_id',g.tournament_id,'tournament_waiting',g.tournament_waiting,'arrival_deadline',(select m.deadline from nard.tournament_matches m where m.game_id=g.id and g.tournament_waiting),'turn_deadline',g.turn_deadline,'server_now',clock_timestamp(),
 'b',jsonb_build_object('p',g.pos[1:24],'bar',g.pos[25:26],'off',g.pos[27:28]));
end $function$
;
create function public.nard_preferred_match() returns jsonb language sql stable security definer set search_path='' as $$
select jsonb_build_object('id',g.id,'priority',a.priority)
from nard.active_game_accounts a join nard.games g on g.id=a.game_id
where a.account_id=auth.uid() and g.phase in ('roll','move')
and (a.priority>1 or g.quick_play_ranked)
and (a.priority=3 or not exists(select from nard.league_fixtures f where not f.done and f.starts_at<=now() and a.account_id in(f.p1,f.p2)))
order by a.priority desc limit 1
$$;
revoke all on function public.nard_preferred_match() from public,anon;
grant execute on function public.nard_preferred_match() to authenticated;