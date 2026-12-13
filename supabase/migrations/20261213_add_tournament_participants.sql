create table public.tournament_participants (
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  participant_id uuid not null references public.participants(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (tournament_id, participant_id)
);

alter table public.tournament_participants enable row level security;

create policy "Owners manage tournament participants"
on public.tournament_participants for all
using (
  exists (
    select 1
    from public.tournaments t
    where t.id = tournament_id and t.user_id = auth.uid()
  )
)
with check (
  exists (
    select 1
    from public.tournaments t
    where t.id = tournament_id and t.user_id = auth.uid()
  )
);
