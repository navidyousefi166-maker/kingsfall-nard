-- Run in isolation on a test database as the database owner. Only generated players.
-- Fail closed if there is another fresh queue ticket. All test rows roll back.
DO $test$
DECLARE
  player_a uuid := gen_random_uuid();
  player_b uuid := gen_random_uuid();
  first_id uuid;
  second_id uuid;
  a jsonb;
  b jsonb;
  route jsonb;
  report jsonb;
  rev integer;
  step record;
BEGIN
  BEGIN
    IF NOT pg_try_advisory_xact_lock(772536181) OR EXISTS (
      SELECT 1 FROM nard.games WHERE phase = 'waiting' AND quick_play_ranked
      AND touched > clock_timestamp() - interval '46 seconds'
    ) THEN RAISE EXCEPTION 'Busy queue, no test run'; END IF;
    PERFORM set_config('request.jwt.claim.sub',player_a::text,true);
    a := public.nard_play('join');
    first_id := (a->>'id')::uuid;
    PERFORM set_config('request.jwt.claim.sub',player_b::text,true);
    b := public.nard_play('join');
    second_id := (b->>'id')::uuid;
    IF a->>'phase' IS DISTINCT FROM 'waiting' OR b->>'phase' IS DISTINCT FROM 'waiting'
       OR first_id IS NOT DISTINCT FROM second_id THEN RAISE EXCEPTION 'Expected two tickets'; END IF;
    UPDATE nard.games SET quick_queue_entered_at=clock_timestamp()-
      CASE WHEN id=first_id THEN interval '14 seconds' ELSE interval '12 seconds' END
      WHERE id IN (first_id,second_id) AND white_id IN (player_a,player_b);
    -- Exercise the other ordering: first player polls at pairing time.
    PERFORM set_config('request.jwt.claim.sub',player_a::text,true);
    a := public.nard_play('status',first_id);
    PERFORM set_config('request.jwt.claim.sub',player_b::text,true);
    b := public.nard_play('status',second_id);
    route := public.nard_match_route();
    PERFORM set_config('request.jwt.claim.sub',player_a::text,true);
    a := public.nard_play('status',first_id);
    report := jsonb_build_object('a_kept_id', (a->>'id')::uuid=first_id, 'b_kept_id',(b->>'id')::uuid=second_id,
      'a_phase',a->>'phase','b_phase',b->>'phase','seat_a',a->'seat','seat_b',b->'seat',
      'same_board',a->'b'=b->'b','route_ok',(route->>'game_id')::uuid=first_id);
    IF (b->>'id')::uuid IS DISTINCT FROM second_id OR (a->>'id')::uuid IS DISTINCT FROM first_id OR (route->>'game_id')::uuid IS DISTINCT FROM first_id
       OR (a->>'seat')::int IS DISTINCT FROM 1 OR (b->>'seat')::int IS DISTINCT FROM -1
       OR b->>'phase' IS DISTINCT FROM 'roll' OR NOT (b->>'opening_pending')::boolean THEN
      RAISE EXCEPTION 'Incorrect assignment';
    END IF;
    rev := (a->>'version')::integer;
    a := public.nard_play('roll',first_id,rev);
    PERFORM set_config('request.jwt.claim.sub',player_b::text,true);
    PERFORM public.nard_get_avatars(second_id);
    b := public.nard_cancel_search(second_id);
    IF b->>'phase' IS DISTINCT FROM 'roll' OR (b->>'id')::uuid IS DISTINCT FROM second_id OR (b->'opening_rolls'->>0)::int NOT BETWEEN 1 AND 6 THEN
      RAISE EXCEPTION 'Late cancel or partner roll lost';
    END IF;
    b := public.nard_play('roll',second_id,rev);
    PERFORM set_config('request.jwt.claim.sub',player_a::text,true);
    a := public.nard_play('status',first_id);
    IF a->'version' IS DISTINCT FROM b->'version' OR (a->>'version')::int IS DISTINCT FROM rev+2
       OR a->'opening_rolls' IS DISTINCT FROM b->'opening_rolls' THEN RAISE EXCEPTION 'Dice not synchronized'; END IF;
    report:=report || jsonb_build_object('both_rolls',true,'cancel_race',true,'avatars',true);
    -- Set up the second seat with a single legal die independent of the random opening.
    UPDATE nard.games SET phase='move',turn=-1,dice=ARRAY[1],rolled=ARRAY[1],
      opening_pending=false,opening_rolls=NULL,version=version+1
      WHERE id=first_id AND white_id=player_a AND black_id=player_b RETURNING version INTO rev;
    SELECT m.src,m.dst INTO STRICT step FROM nard.games g CROSS JOIN LATERAL nard.steps(g.pos,-1,1) m
      WHERE g.id=first_id LIMIT 1;
    PERFORM set_config('request.jwt.claim.sub',player_b::text,true);
    b:=public.nard_play('move',second_id,rev,step.src,step.dst,1);
    PERFORM set_config('request.jwt.claim.sub',player_a::text,true);
    a:=public.nard_play('status',first_id);
    IF a->'b' IS DISTINCT FROM b->'b' OR (a->>'version')::int IS DISTINCT FROM rev+1 OR (b->>'id')::uuid IS DISTINCT FROM second_id
       OR (a->>'t')::int IS DISTINCT FROM 1 THEN RAISE EXCEPTION 'Missing move'; END IF;
    report:=report || jsonb_build_object('move',true,'next_seat',a->'t');
    UPDATE nard.games SET phase='move',turn=-1,dice=ARRAY[2],rolled=ARRAY[2],
      version=version+1 WHERE id=first_id AND white_id=player_a AND black_id=player_b RETURNING version INTO rev;
    SELECT m.src,m.dst INTO STRICT step FROM nard.games g CROSS JOIN LATERAL nard.steps(g.pos,-1,2) m
      WHERE g.id=first_id LIMIT 1;
    PERFORM set_config('request.jwt.claim.sub',player_b::text,true);
    b:=public.nard_play_turn(second_id,rev,jsonb_build_array(jsonb_build_object('from',step.src,'to',step.dst,'d',2)));
    PERFORM set_config('request.jwt.claim.sub',player_a::text,true);
    a:=public.nard_play('status',first_id);
    IF a->'b' IS DISTINCT FROM b->'b' OR (a->>'version')::int IS DISTINCT FROM rev+1 OR (b->>'id')::uuid IS DISTINCT FROM second_id THEN RAISE EXCEPTION 'Missing full turn'; END IF;
    report:=report || jsonb_build_object('full_turn',true,'notifications',
      (SELECT count(distinct topic) FROM realtime.messages WHERE topic IN ('nard:game:'||first_id::text,'nard:game:'||second_id::text)
        AND event='revision' AND private AND (payload->>'version')::int=rev+1));
    IF (report->>'notifications')::int IS DISTINCT FROM 2 THEN RAISE EXCEPTION 'Missing private notification'; END IF;
    PERFORM set_config('request.jwt.claim.sub',player_b::text,true);
    b:=public.nard_play('leave',second_id,rev+1);
    IF b->>'phase' IS DISTINCT FROM 'left' OR (b->>'winner')::int IS DISTINCT FROM 1 THEN RAISE EXCEPTION 'Leave failed'; END IF;
    b:=public.nard_rematch(second_id,'offer');
    PERFORM set_config('request.jwt.claim.sub',player_a::text,true);
    a:=public.nard_rematch(first_id,'offer');
    IF b->>'state' IS DISTINCT FROM 'open' OR a->>'state' IS DISTINCT FROM 'matched' THEN RAISE EXCEPTION 'Rematch failed'; END IF;
    report:=report || jsonb_build_object('rematch',true);
    RAISE SQLSTATE 'ZX001' USING MESSAGE = 'rollback synthetic game';
  EXCEPTION WHEN SQLSTATE 'ZX001' THEN NULL;
  END;
  IF EXISTS(SELECT FROM nard.games WHERE white_id IN (player_a,player_b)) OR
     EXISTS(SELECT FROM nard.active_game_accounts WHERE account_id IN (player_a,player_b))
     THEN RAISE EXCEPTION 'Unclean test'; END IF;
  PERFORM set_config('nard.test_report', report::text, true);
END
$test$;
SELECT current_setting('nard.test_report')::jsonb AS report;