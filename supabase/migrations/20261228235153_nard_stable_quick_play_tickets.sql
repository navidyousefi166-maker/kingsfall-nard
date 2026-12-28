-- Supabase runs this migration atomically. No player data or permissions change.
-- Preserve the handle a client joined with, even if the second quick-play
-- ticket is paired into the first game. There is still just one authoritative
-- board, clock, score and match route. Cancel only touches a waiting ticket.
SET LOCAL lock_timeout = '2s';

CREATE INDEX IF NOT EXISTS nard_linked_quick_ticket
  ON nard.games (quick_queue_match_id) WHERE quick_queue_match_id IS NOT NULL;

-- Only the owner of the retired ticket can resolve it. Each caller also
-- checks membership in the destination and retains its normal rate limit.
CREATE FUNCTION nard.quick_ticket_target(p_id uuid) RETURNS uuid
LANGUAGE sql STABLE STRICT SECURITY INVOKER SET search_path = ''
AS $resolve$
  SELECT coalesce((
    SELECT t.quick_queue_match_id
    FROM nard.games t
    WHERE t.id = p_id AND t.white_id = (SELECT auth.uid())
      AND t.black_id IS NULL AND t.phase = 'left' AND t.quick_play_ranked
      AND t.quick_queue_match_id IS NOT NULL
  ), p_id)
$resolve$;
REVOKE ALL ON FUNCTION nard.quick_ticket_target(uuid) FROM PUBLIC, anon, authenticated;

-- Keep the existing RPC signatures, grants, game rules, checks and clocks.
-- Make only these substitutions in the installed definitions. Refuse to
-- apply a partial patch if the upstream routines no longer match.
DO $patch$
DECLARE
  change record;
  definition text;
BEGIN
  FOR change IN SELECT * FROM (VALUES
    ('public.nard_play(text,uuid,integer,integer,integer,integer)'::regprocedure,
     $old$if action in ('status','join') and g.quick_queue_match_id is not null then$old$,
     $new$if g.quick_queue_match_id is not null then$new$),
    ('public.nard_play(text,uuid,integer,integer,integer,integer)'::regprocedure,
     $old$'id',g.id,'seat',seat$old$,
     $new$'id',case when action='join' then g.id else game_id end,'seat',seat$new$),
    ('public.nard_play_turn(uuid,integer,jsonb)'::regprocedure,
     $old$WHERE id=game_id AND u IN$old$,
     $new$WHERE id=nard.quick_ticket_target(game_id) AND u IN$new$),
    ('public.nard_play_turn(uuid,integer,jsonb)'::regprocedure,
     $old$'id',g.id,'seat',seat$old$,
     $new$'id',game_id,'seat',seat$new$),
    ('public.nard_get_avatars(uuid)'::regprocedure,
     $old$where id=game_id and u in$old$,
     $new$where id=nard.quick_ticket_target(game_id) and u in$new$),
    ('public.nard_rematch(uuid,text)'::regprocedure,
     $old$where x.id=game_id and u in$old$,
     $new$where x.id=nard.quick_ticket_target(game_id) and u in$new$),
    ('public.nard_match_chat(uuid,bigint,text)'::regprocedure,
     $old$where x.id=game_id and u in$old$,
     $new$where x.id=nard.quick_ticket_target(game_id) and u in$new$),
    ('public.nard_voice_signal(uuid,text,uuid,uuid,jsonb)'::regprocedure,
     $old$where x.id=game_id and u in$old$,
     $new$where x.id=nard.quick_ticket_target(game_id) and u in$new$),
    ('nard.broadcast_match_revision()'::regprocedure,
     $old$DECLARE snapshot jsonb;
BEGIN$old$,
     $new$DECLARE snapshot jsonb;
BEGIN
  -- A paired ticket is superseded, not a resignation. Its match update
  -- below will wake this private channel in the very same transaction.
  IF new.quick_queue_match_id IS NOT NULL THEN RETURN new; END IF;$new$),
    ('nard.broadcast_match_revision()'::regprocedure,
     $old$  RETURN new;
END$old$,
     $new$  -- Old clients stay subscribed to their own ticket. Send only a wake-up
  -- and let nard_play revalidate both memberships before returning state.
  IF new.black_id IS NOT NULL AND new.quick_play_ranked THEN
    PERFORM realtime.send(jsonb_build_object('version', new.version),
                          'revision', 'nard:game:' || ticket.id::text, true)
    FROM nard.games ticket
    WHERE ticket.quick_queue_match_id = new.id
      AND ticket.white_id = new.black_id AND ticket.black_id IS NULL
      AND ticket.phase = 'left' AND ticket.quick_play_ranked;
  END IF;
  RETURN new;
END$new$)
  ) AS changes(routine, before_text, after_text)
  LOOP
    SELECT pg_get_functiondef(p.oid) INTO STRICT definition
    FROM pg_proc p WHERE p.oid = change.routine
      AND p.proowner = 'postgres'::regrole AND p.prosecdef;
    IF array_length(string_to_array(definition, change.before_text), 1) IS DISTINCT FROM 2 THEN
      RAISE EXCEPTION 'Unexpected definition of %', change.routine;
    END IF;
    EXECUTE replace(definition, change.before_text, change.after_text);
  END LOOP;
END
$patch$;

-- Test two synthetic IDs in a nested, rolled-back transaction. Never join
-- the live queue, persist a game or change an existing player's record.
DO $test$
DECLARE
  player_a uuid := gen_random_uuid();
  player_b uuid := gen_random_uuid();
  first_id uuid;
  second_id uuid;
  a jsonb;
  b jsonb;
  route jsonb;
BEGIN
  BEGIN
    INSERT INTO nard.games(white_id) VALUES(player_a) RETURNING id INTO first_id;
    INSERT INTO nard.games(white_id) VALUES(player_b) RETURNING id INTO second_id;
    UPDATE nard.games SET phase='left',quick_queue_match_id=first_id,version=1 WHERE id=second_id;
    UPDATE nard.games SET phase='roll',black_id=player_b,version=1 WHERE id=first_id;
    PERFORM set_config('request.jwt.claim.sub',player_b::text,true);
    b := public.nard_play('status',second_id);
    route := public.nard_match_route();
    IF (b->>'id')::uuid IS DISTINCT FROM second_id OR b->>'phase' IS DISTINCT FROM 'roll'
       OR (b->>'seat')::int IS DISTINCT FROM -1 OR (route->>'game_id')::uuid IS DISTINCT FROM first_id
       OR nard.quick_ticket_target(second_id) IS DISTINCT FROM first_id THEN
      RAISE EXCEPTION 'Ticket did not reach the shared game';
    END IF;
    b := public.nard_play('roll',second_id,(b->>'version')::int);
    PERFORM set_config('request.jwt.claim.sub',player_a::text,true);
    a := public.nard_play('status',first_id);
    IF (a->>'id')::uuid IS DISTINCT FROM first_id OR (b->>'id')::uuid IS DISTINCT FROM second_id
       OR coalesce((a->'opening_rolls'->>1)::integer,0) NOT BETWEEN 1 AND 6
       OR a->'opening_rolls' IS DISTINCT FROM b->'opening_rolls'
       OR nard.quick_ticket_target(second_id) IS DISTINCT FROM second_id THEN
      RAISE EXCEPTION 'Ticket roll or membership check failed';
    END IF;
    RAISE SQLSTATE 'ZX001' USING MESSAGE = 'rollback synthetic game';
  EXCEPTION WHEN SQLSTATE 'ZX001' THEN NULL;
  END;
  IF EXISTS(SELECT FROM nard.games WHERE white_id IN (player_a,player_b)) OR
     EXISTS(SELECT FROM nard.active_game_accounts WHERE account_id IN (player_a,player_b))
     THEN RAISE EXCEPTION 'Unclean test'; END IF;
END
$test$;
