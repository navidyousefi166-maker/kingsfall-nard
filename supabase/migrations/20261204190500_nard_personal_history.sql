-- Read-only RPCs for private history. Keep wallet mutation in existing verified settlement.
begin;
create function public.nard_my_purchases()
returns table(paid_at timestamptz, tokens bigint, amount_toman bigint)
language sql stable security definer set search_path = ''
as $$
  with me as (select auth.uid() as id where not coalesce((auth.jwt()->>'is_anonymous')::boolean, true))
  select o.paid_at, o.tokens::bigint, o.amount_toman::bigint
  from nard.token_purchase_orders o join me on me.id=o.account_id
  where o.paid_at is not null and o.provider='cafebazaar'
  union all
  select b.credited_at, b.tokens::bigint, null::bigint
  from nard.bazaar_receipts b join me on me.id=b.account_id
  order by 1 desc limit 100;
$$;
revoke all on function public.nard_my_purchases() from public, anon, authenticated;
grant execute on function public.nard_my_purchases() to authenticated;

create function public.nard_my_matches()
returns table(id uuid, played_at timestamptz, won boolean, opponent text)
language sql stable security definer set search_path = ''
as $$
  with me as (select auth.uid() as id where not coalesce((auth.jwt()->>'is_anonymous')::boolean, true))
  select g.id, coalesce(g.finished_at,g.touched),
         g.winner = case when g.white_id=me.id then 1 else -1 end, p.username::text
  from nard.games g join me on (g.white_id=me.id or g.black_id=me.id)
  left join nard.profile_usernames p on p.account_id = case when g.white_id=me.id then g.black_id else g.white_id end
  where g.phase='done' and g.winner in (-1,1) and g.black_id is not null
  order by 2 desc, 1 limit 100;
$$;
revoke all on function public.nard_my_matches() from public, anon, authenticated;
grant execute on function public.nard_my_matches() to authenticated;
commit;
