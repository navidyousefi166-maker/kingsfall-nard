begin;
create schema if not exists nard;
revoke all on schema nard from public, anon, authenticated;
create table if not exists nard.games (
 id uuid primary key default gen_random_uuid(), white_id uuid not null, black_id uuid,
 pos int[] not null default array[-2,0,0,0,0,5,0,3,0,0,0,-5,5,0,0,0,-3,0,-5,0,0,0,0,2,0,0,0,0],
 turn int not null default 1, dice int[] not null default '{}', rolled int[] not null default '{}',
 phase text not null default 'waiting', winner int, version int not null default 0,
 touched timestamptz not null default now()
);
alter table nard.games enable row level security;
create index if not exists nard_white on nard.games(white_id,touched desc);
create index if not exists nard_black on nard.games(black_id,touched desc);
-- Positions 1..24 are points; 25/26 hold captured checkers; 27/28 count borne-off checkers.
create or replace function nard.steps(p int[], t int, d int)
returns table(src int,dst int,after_pos int[]) language plpgsql immutable set search_path='' as $$
declare i int; dest int; dist int; far int:=0; bar int:=case when t=1 then 25 else 26 end;
begin
 if p[bar]>0 then far:=25;
 else for i in 1..24 loop
   if p[i]*t>0 then far:=greatest(far,case when t=1 then i else 25-i end); end if;
 end loop; end if;
 for i in 1..25 loop
   if i=25 then
     if p[bar]=0 then continue; end if;
     dest:=case when t=1 then 25-d else d end;
   else
     if p[bar]>0 or p[i]*t<=0 then continue; end if;
     dest:=i-t*d;
   end if;
   after_pos:=p;
   if dest between 1 and 24 then
     if p[dest]*t < -1 then continue; end if;
     if p[dest]=-t then after_pos[51-bar]:=p[51-bar]+1; after_pos[dest]:=0; end if;
     after_pos[dest]:=after_pos[dest]+t; dst:=dest-1;
   else
     dist:=case when t=1 then i else 25-i end;
     if far>6 or (dist<>d and dist<>far) then continue; end if;
     after_pos[bar+2]:=p[bar+2]+1;dst:=25;
   end if;
   if i=25 then after_pos[bar]:=p[bar]-1;else after_pos[i]:=p[i]-t; end if;
   src:=i-1;return next;
 end loop;
end $$;
create or replace function nard.rest(ds int[],d int) returns int[] language sql immutable set search_path='' as $$
 select ds[1:array_position(ds,d)-1] || ds[array_position(ds,d)+1:cardinality(ds)]
$$;
create or replace function nard.depth(p int[],t int,ds int[]) returns int language plpgsql immutable set search_path='' as $$
declare d int; m record; n int:=0;
begin
 for d in select distinct unnest(ds) loop
  for m in select * from nard.steps(p,t,d) loop
   n:=greatest(n,1+nard.depth(m.after_pos,t,nard.rest(ds,d)));
   if n=cardinality(ds) then return n; end if;
  end loop;
 end loop;return n;
end $$;
create or replace function public.nard_play(action text, game_id uuid default null, revision int default null,
 source_point int default null, target_point int default null, die int default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid();g nard.games; seat int; a int;b int; nextpos int[];best int;
begin
 if u is null then raise exception 'Sign in required';end if;
 if action='join' then
  perform pg_advisory_xact_lock(772536181);
  select * into g from nard.games where u in(white_id,black_id) and phase in ('waiting','roll','move')
   and touched>clock_timestamp()-case when phase='waiting' then interval '45 seconds' else interval '1 day' end
   order by touched desc limit 1 for update;
  if not found then
   select * into g from nard.games where phase='waiting' and white_id<>u and touched>clock_timestamp()-interval '45 seconds' order by touched limit 1 for update;
   if found then
    loop a:=1+floor(random()*6)::int;b:=1+floor(random()*6)::int;exit when a<>b;end loop;
    update nard.games set black_id=u,phase='move',turn=case when a>b then 1 else -1 end,rolled=array[a,b],dice=array[a,b],version=version+1,touched=clock_timestamp() where id=g.id returning * into g;
   else insert into nard.games(white_id) values(u) returning * into g;
   end if;
  end if;
 else
  select * into g from nard.games where id=game_id and u in(white_id,black_id) for update;
  if not found then raise exception 'Game unavailable'; end if;
 end if;
 seat:=case when u=g.white_id then 1 else -1 end;
 if action='status' and g.phase='waiting' then
   update nard.games set touched=clock_timestamp() where id=g.id returning * into g;
 elsif action='leave' and g.phase in ('waiting','move','roll') then
   update nard.games set phase='left',winner=case when black_id is not null then -seat end,version=version+1 where id=g.id returning * into g;
 elsif action in ('roll','move') then
   if revision is distinct from g.version or g.turn<>seat or g.phase<>action then raise exception 'Turn changed';end if;
   if action='roll' then
    a:=1+floor(random()*6)::int;b:=1+floor(random()*6)::int;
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
 return jsonb_build_object('id',g.id,'seat',seat,'phase',g.phase,'version',g.version,'t',g.turn,'ds',g.dice,'rolled',g.rolled,'winner',g.winner,
 'b',jsonb_build_object('p',g.pos[1:24],'bar',g.pos[25:26],'off',g.pos[27:28]));
end $$;
revoke all on function public.nard_play(text,uuid,int,int,int,int) from public,anon;
grant execute on function public.nard_play(text,uuid,int,int,int,int) to authenticated;
create or replace function public.nard_cancel_search(game_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
 update nard.games g set phase='left',version=g.version+1,touched=clock_timestamp()
 where g.id=game_id and g.white_id=auth.uid() and g.phase='waiting';
 return public.nard_play('status',game_id);
end $$;
revoke all on function public.nard_cancel_search(uuid) from public,anon;
grant execute on function public.nard_cancel_search(uuid) to authenticated;
commit;
