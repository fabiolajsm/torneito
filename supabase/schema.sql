create extension if not exists pgcrypto;

create table public.users (
  id uuid primary key default gen_random_uuid(),
  email varchar unique not null,
  password text not null default '',
  names varchar not null,
  academy_name varchar null,
  role varchar not null default 'user',
  is_active boolean not null default true,
  can_create_tournaments boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.users
  add column if not exists can_create_tournaments boolean not null default false;

create table public.sports (
  id uuid primary key default gen_random_uuid(),
  code varchar unique not null,
  name varchar not null,
  description text null
);

create table public.sport_details (
  id uuid primary key default gen_random_uuid(),
  sport_id uuid not null references public.sports(id) on delete cascade,
  scoring_mode varchar not null,
  min_players_per_team integer not null,
  max_players_per_team integer not null,
  periods_count integer not null,
  target_points integer null,
  min_point_diff integer null,
  period_duration_minutes integer null
);

create table public.tournaments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  sport_id uuid not null references public.sports(id),
  name varchar not null,
  teams_count integer not null,
  min_players_per_team integer not null,
  max_players_per_team integer not null,
  periods_count integer not null,
  target_points integer null,
  min_point_diff integer null,
  period_duration_minutes integer null,
  has_group_stage boolean not null default false,
  groups_count integer not null default 0,
  qualifiers_per_group integer not null default 0,
  tournament_date date not null,
  referee_pin varchar not null,
  grace_period_hours integer not null default 24,
  status varchar not null default 'draft' check (status in ('draft', 'active', 'finished')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.tournaments
  add column if not exists tournament_date date;
update public.tournaments
set tournament_date = case status
  when 'draft' then current_date + 1
  when 'active' then current_date
  when 'finished' then current_date - 1
  else current_date
end
where tournament_date is null;
alter table public.tournaments
  alter column tournament_date set not null;

create table public.tournament_brackets (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  name varchar not null,
  qualifiers_count integer not null,
  source_ranks jsonb not null default '[]'::jsonb,
  order_index integer not null default 0
);

create table public.teams (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  name varchar null,
  participant_ids jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create table public.prizes (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  bracket_id uuid not null references public.tournament_brackets(id) on delete cascade,
  rank_position integer not null,
  title varchar not null,
  description text null,
  winner_team_id uuid null references public.teams(id) on delete set null
);

create table public.participants (
  id uuid primary key default gen_random_uuid(),
  full_name varchar not null,
  age integer null,
  contact varchar null
);

create table public.tournament_participants (
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  participant_id uuid not null references public.participants(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (tournament_id, participant_id)
);

create table public.groups (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  name varchar not null,
  code varchar not null
);

create table public.group_entries (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  team_id uuid not null references public.teams(id) on delete cascade,
  points integer not null default 0,
  score_for integer not null default 0,
  score_against integer not null default 0,
  score_diff integer not null default 0,
  current_rank integer null
);

create table public.matches (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  group_id uuid null references public.groups(id) on delete set null,
  bracket_id uuid null references public.tournament_brackets(id) on delete set null,
  round_name varchar not null,
  court_label varchar null,
  team_a_id uuid null references public.teams(id) on delete set null,
  team_b_id uuid null references public.teams(id) on delete set null,
  slot_a_ref varchar null,
  slot_b_ref varchar null,
  periods_won_a integer not null default 0,
  periods_won_b integer not null default 0,
  penalty_score_a integer null,
  penalty_score_b integer null,
  period_sequence jsonb not null default '[]'::jsonb,
  winner_team_id uuid null references public.teams(id) on delete set null,
  status varchar not null default 'SCHEDULED' check (status in ('SCHEDULED', 'LIVE', 'COMPLETED_GRACE', 'LOCKED')),
  grace_expires_at timestamptz null,
  updated_at timestamptz not null default now()
);

create table public.match_periods (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches(id) on delete cascade,
  period_number integer not null,
  period_type varchar not null default 'REGULAR' check (period_type in ('REGULAR', 'PENALTIES')),
  score_a integer not null default 0,
  score_b integer not null default 0,
  is_completed boolean not null default false,
  winner_team_id uuid null references public.teams(id) on delete set null
);

create index tournaments_status_created_idx on public.tournaments(status, created_at desc);
create index tournaments_user_id_idx on public.tournaments(user_id);
create index tournament_brackets_tournament_idx on public.tournament_brackets(tournament_id, order_index);
create index teams_tournament_idx on public.teams(tournament_id);
create index prizes_tournament_idx on public.prizes(tournament_id);
create index groups_tournament_idx on public.groups(tournament_id);
create index group_entries_group_rank_idx on public.group_entries(group_id, current_rank);
create index matches_tournament_status_idx on public.matches(tournament_id, status);
create index matches_group_idx on public.matches(group_id);
create index match_periods_match_idx on public.match_periods(match_id, period_number);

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

insert into public.sports (code, name, description) values
  ('BEACH_VOLLEY', 'Beach vóley', 'Vóley de playa por sets.'),
  ('VOLLEYBALL', 'Vóley', 'Vóley de sala por sets.'),
  ('FOOTBALL', 'Fútbol', 'Fútbol por períodos y penales.')
on conflict (code) do update set name = excluded.name, description = excluded.description;

insert into public.sport_details
  (sport_id, scoring_mode, min_players_per_team, max_players_per_team, periods_count, target_points, min_point_diff, period_duration_minutes)
select id, seed.scoring_mode, seed.min_players, seed.max_players, seed.periods, seed.target_points, seed.point_diff, seed.duration
from (values
  ('BEACH_VOLLEY', 'SETS', 2, 2, 3, 21, 2, null::integer),
  ('VOLLEYBALL', 'SETS', 6, 12, 5, 25, 2, null::integer),
  ('FOOTBALL', 'TIME', 5, 11, 2, null::integer, null::integer, 25)
) as seed(code, scoring_mode, min_players, max_players, periods, target_points, point_diff, duration)
join public.sports s on s.code = seed.code
where not exists (select 1 from public.sport_details d where d.sport_id = s.id);

alter table public.users enable row level security;
alter table public.sports enable row level security;
alter table public.sport_details enable row level security;
alter table public.tournaments enable row level security;
alter table public.tournament_brackets enable row level security;
alter table public.prizes enable row level security;
alter table public.teams enable row level security;
alter table public.participants enable row level security;
alter table public.tournament_participants enable row level security;
alter table public.groups enable row level security;
alter table public.group_entries enable row level security;
alter table public.matches enable row level security;
alter table public.match_periods enable row level security;

create policy "Public can read sports" on public.sports for select using (true);
create policy "Public can read sport details" on public.sport_details for select using (true);
create policy "Public can read tournaments" on public.tournaments for select using (true);
revoke select on public.tournaments from public, anon;
grant select (id, user_id, sport_id, name, teams_count, min_players_per_team, max_players_per_team,
  periods_count, target_points, min_point_diff, period_duration_minutes, has_group_stage, groups_count,
  qualifiers_per_group, tournament_date, grace_period_hours, status, created_at, updated_at) on public.tournaments to anon;
grant select on public.tournaments to authenticated;
create policy "Owners can manage tournaments" on public.tournaments for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "Public can read brackets" on public.tournament_brackets for select using (true);
create policy "Owners manage brackets" on public.tournament_brackets for all using (
  exists (select 1 from public.tournaments t where t.id = tournament_id and t.user_id = auth.uid())
) with check (
  exists (select 1 from public.tournaments t where t.id = tournament_id and t.user_id = auth.uid())
);
create policy "Public can read prizes" on public.prizes for select using (true);
create policy "Owners manage prizes" on public.prizes for all using (
  exists (select 1 from public.tournaments t where t.id = tournament_id and t.user_id = auth.uid())
) with check (
  exists (select 1 from public.tournaments t where t.id = tournament_id and t.user_id = auth.uid())
);
create policy "Public can read teams" on public.teams for select using (true);
create policy "Owners manage teams" on public.teams for all using (
  exists (select 1 from public.tournaments t where t.id = tournament_id and t.user_id = auth.uid())
) with check (
  exists (select 1 from public.tournaments t where t.id = tournament_id and t.user_id = auth.uid())
);
create policy "Public can read participants" on public.participants for select using (true);
create policy "Authenticated can manage participants" on public.participants for all
  using (auth.uid() is not null) with check (auth.uid() is not null);
revoke select on public.participants from public, anon, authenticated;
grant select (id, full_name) on public.participants to anon, authenticated;
create policy "Owners manage tournament participants" on public.tournament_participants for all
  using (
    exists (select 1 from public.tournaments t
      where t.id = tournament_id and t.user_id = auth.uid())
  ) with check (
    exists (select 1 from public.tournaments t
      where t.id = tournament_id and t.user_id = auth.uid())
  );
create policy "Public can read groups" on public.groups for select using (true);
create policy "Owners manage groups" on public.groups for all using (
  exists (select 1 from public.tournaments t where t.id = tournament_id and t.user_id = auth.uid())
) with check (
  exists (select 1 from public.tournaments t where t.id = tournament_id and t.user_id = auth.uid())
);
create policy "Public can read group entries" on public.group_entries for select using (true);
create policy "Owners manage group entries" on public.group_entries for all using (
  exists (select 1 from public.groups g join public.tournaments t on t.id = g.tournament_id
    where g.id = group_id and t.user_id = auth.uid())
) with check (
  exists (select 1 from public.groups g join public.tournaments t on t.id = g.tournament_id
    where g.id = group_id and t.user_id = auth.uid())
);
create policy "Public can read matches" on public.matches for select using (true);
create policy "Owners manage matches" on public.matches for all using (
  exists (select 1 from public.tournaments t where t.id = tournament_id and t.user_id = auth.uid())
) with check (
  exists (select 1 from public.tournaments t where t.id = tournament_id and t.user_id = auth.uid())
);
create policy "Public can read match periods" on public.match_periods for select using (true);
create policy "Owners manage match periods" on public.match_periods for all using (
  exists (select 1 from public.matches m join public.tournaments t on t.id = m.tournament_id
    where m.id = match_id and t.user_id = auth.uid())
) with check (
  exists (select 1 from public.matches m join public.tournaments t on t.id = m.tournament_id
    where m.id = match_id and t.user_id = auth.uid())
);
