CREATE OR REPLACE FUNCTION public.update_tournament_details_with_groups(
  p_tournament_id uuid,
  p_name text,
  p_tournament_date date,
  p_teams_count integer,
  p_has_group_stage boolean,
  p_groups_count integer,
  p_qualifiers_per_group integer,
  p_group_names text[]
)
RETURNS public.tournaments
LANGUAGE plpgsql
SET search_path = ''
AS $function$
DECLARE
  v_tournament public.tournaments%ROWTYPE;
  v_group_ids uuid[] := ARRAY[]::uuid[];
  v_removed_group_ids uuid[] := ARRAY[]::uuid[];
  v_desired_count integer;
  v_index integer;
  v_code_value integer;
  v_code text;
BEGIN
  SELECT t.*
  INTO v_tournament
  FROM public.tournaments t
  WHERE t.id = p_tournament_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'TOURNAMENT_NOT_FOUND';
  END IF;

  v_desired_count := CASE WHEN p_has_group_stage THEN p_groups_count ELSE 0 END;
  IF v_desired_count > 0
    AND cardinality(coalesce(p_group_names, ARRAY[]::text[])) <> v_desired_count
  THEN
    RAISE EXCEPTION 'INVALID_GROUP_NAMES';
  END IF;

  PERFORM 1
  FROM public.groups g
  WHERE g.tournament_id = p_tournament_id
  FOR UPDATE;

  SELECT coalesce(
    array_agg(g.id ORDER BY length(g.code), g.code COLLATE "C"),
    ARRAY[]::uuid[]
  )
  INTO v_group_ids
  FROM public.groups g
  WHERE g.tournament_id = p_tournament_id;

  IF cardinality(v_group_ids) > v_desired_count THEN
    v_removed_group_ids :=
      v_group_ids[v_desired_count + 1:cardinality(v_group_ids)];

    IF EXISTS (
      SELECT 1
      FROM public.matches m
      WHERE m.group_id = ANY(v_removed_group_ids)
        AND (
          m.status <> 'SCHEDULED'
          OR m.periods_won_a <> 0
          OR m.periods_won_b <> 0
          OR m.penalty_score_a IS NOT NULL
          OR m.penalty_score_b IS NOT NULL
          OR m.winner_team_id IS NOT NULL
        )
    ) OR EXISTS (
      SELECT 1
      FROM public.match_periods mp
      JOIN public.matches m ON m.id = mp.match_id
      WHERE m.group_id = ANY(v_removed_group_ids)
    ) OR EXISTS (
      SELECT 1
      FROM public.group_entries ge
      WHERE ge.group_id = ANY(v_removed_group_ids)
        AND (
          ge.points <> 0
          OR ge.score_for <> 0
          OR ge.score_against <> 0
          OR ge.score_diff <> 0
          OR ge.current_rank IS NOT NULL
        )
    ) THEN
      RAISE EXCEPTION USING
        ERRCODE = 'P0001',
        MESSAGE = 'GROUPS_HAVE_RESULTS';
    END IF;

    DELETE FROM public.matches m
    WHERE m.group_id = ANY(v_removed_group_ids)
      AND m.status = 'SCHEDULED';

    DELETE FROM public.groups g
    WHERE g.id = ANY(v_removed_group_ids);
  END IF;

  IF v_desired_count > 0 THEN
    FOR v_index IN 1..v_desired_count LOOP
      v_code_value := v_index;
      v_code := '';
      WHILE v_code_value > 0 LOOP
        v_code_value := v_code_value - 1;
        v_code := chr(65 + (v_code_value % 26)) || v_code;
        v_code_value := v_code_value / 26;
      END LOOP;

      IF v_index <= cardinality(v_group_ids) THEN
        UPDATE public.groups
        SET name = btrim(p_group_names[v_index]), code = v_code
        WHERE id = v_group_ids[v_index];
      ELSE
        INSERT INTO public.groups (tournament_id, name, code)
        VALUES (p_tournament_id, btrim(p_group_names[v_index]), v_code);
      END IF;
    END LOOP;
  END IF;

  UPDATE public.tournaments
  SET
    name = p_name,
    tournament_date = p_tournament_date,
    teams_count = p_teams_count,
    has_group_stage = p_has_group_stage,
    groups_count = CASE WHEN p_has_group_stage THEN p_groups_count ELSE 0 END,
    qualifiers_per_group = CASE
      WHEN p_has_group_stage THEN p_qualifiers_per_group
      ELSE 0
    END,
    updated_at = now()
  WHERE id = p_tournament_id
  RETURNING * INTO v_tournament;

  RETURN v_tournament;
END;
$function$;

REVOKE ALL ON FUNCTION public.update_tournament_details_with_groups(
  uuid, text, date, integer, boolean, integer, integer, text[]
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_tournament_details_with_groups(
  uuid, text, date, integer, boolean, integer, integer, text[]
) TO service_role;
