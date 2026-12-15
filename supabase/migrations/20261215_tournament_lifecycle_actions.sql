CREATE OR REPLACE FUNCTION public.reset_tournament_for_restart(
  p_tournament_id uuid
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  PERFORM 1
  FROM public.tournaments t
  WHERE t.id = p_tournament_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN false;
  END IF;

  DELETE FROM public.matches
  WHERE tournament_id = p_tournament_id;

  UPDATE public.group_entries
  SET
    points = 0,
    score_for = 0,
    score_against = 0,
    score_diff = 0,
    current_rank = NULL
  WHERE group_id IN (
    SELECT g.id
    FROM public.groups g
    WHERE g.tournament_id = p_tournament_id
  );

  UPDATE public.prizes
  SET winner_team_id = NULL
  WHERE tournament_id = p_tournament_id;

  UPDATE public.tournaments
  SET status = 'draft', updated_at = now()
  WHERE id = p_tournament_id;

  RETURN true;
END;
$function$;

REVOKE ALL ON FUNCTION public.reset_tournament_for_restart(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.reset_tournament_for_restart(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.delete_tournament_with_participants(
  p_tournament_id uuid
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_participant_ids uuid[];
BEGIN
  SELECT array_agg(DISTINCT referenced.id)
  INTO v_participant_ids
  FROM (
    SELECT tp.participant_id AS id
    FROM public.tournament_participants tp
    WHERE tp.tournament_id = p_tournament_id

    UNION

    SELECT p.id
    FROM public.teams t
    CROSS JOIN LATERAL jsonb_array_elements_text(t.participant_ids) AS refs(value)
    JOIN public.participants p ON p.id::text = refs.value
    WHERE t.tournament_id = p_tournament_id
  ) AS referenced;

  DELETE FROM public.tournaments
  WHERE id = p_tournament_id;

  IF NOT FOUND THEN
    RETURN false;
  END IF;

  DELETE FROM public.participants p
  WHERE p.id = ANY(coalesce(v_participant_ids, ARRAY[]::uuid[]))
    AND NOT EXISTS (
      SELECT 1
      FROM public.tournament_participants tp
      WHERE tp.participant_id = p.id
    )
    AND NOT EXISTS (
      SELECT 1
      FROM public.teams t
      WHERE t.participant_ids @> jsonb_build_array(p.id::text)
    );

  RETURN true;
END;
$function$;

REVOKE ALL ON FUNCTION public.delete_tournament_with_participants(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.delete_tournament_with_participants(uuid) TO service_role;
