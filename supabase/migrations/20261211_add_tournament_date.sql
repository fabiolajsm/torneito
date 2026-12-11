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

grant select (
  id,
  user_id,
  sport_id,
  name,
  teams_count,
  min_players_per_team,
  max_players_per_team,
  periods_count,
  target_points,
  min_point_diff,
  period_duration_minutes,
  has_group_stage,
  groups_count,
  qualifiers_per_group,
  tournament_date,
  grace_period_hours,
  status,
  created_at,
  updated_at
) on public.tournaments to anon;
