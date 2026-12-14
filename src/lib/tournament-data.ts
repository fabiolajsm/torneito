"use client";

import { getSupabase } from "@/lib/supabase";
import type {
  GroupEntry, MatchPeriod, MatchWithTeams, Participant, Prize, Sport, StandingRow, Team,
  TeamWithParticipants, Tournament, TournamentBracket, TournamentGroup, TournamentOverview,
} from "@/types/database";
import { getTournamentStatus } from "@/lib/tournament-lifecycle";

function idsFromJson(value: Team["participant_ids"]): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string");
}

function compareGroupCodes(left: string, right: string): number {
  if (left.length !== right.length) return left.length - right.length;
  return left < right ? -1 : left > right ? 1 : 0;
}

export async function fetchTeams(tournamentId: string): Promise<TeamWithParticipants[]> {
  const supabase = getSupabase();
  const { data: teams, error } = await supabase.from("teams").select("*").eq("tournament_id", tournamentId).order("created_at");
  if (error) throw error;
  const teamRows = (teams ?? []) as Team[];
  const participantIds = Array.from(new Set(teamRows.flatMap((team) => idsFromJson(team.participant_ids))));
  let participants: Participant[] = [];
  if (participantIds.length) {
    const result = await supabase.from("participants").select("id,full_name").in("id", participantIds);
    if (result.error) throw result.error;
    participants = (result.data ?? []) as Participant[];
  }
  const participantMap = new Map(participants.map((participant) => [participant.id, participant]));
  return teamRows.map((team) => ({
    ...team,
    participants: idsFromJson(team.participant_ids).map((id) => participantMap.get(id)).filter((item): item is Participant => Boolean(item)),
  }));
}

export async function fetchTournamentBundle(tournamentId: string): Promise<TournamentOverview> {
  const supabase = getSupabase();
  const { data: tournament, error } = await supabase.from("tournaments").select(
    "id,user_id,sport_id,name,teams_count,min_players_per_team,max_players_per_team,periods_count,target_points,min_point_diff,period_duration_minutes,has_group_stage,groups_count,qualifiers_per_group,tournament_date,grace_period_hours,status,created_at,updated_at",
  ).eq("id", tournamentId).maybeSingle();
  if (error) throw error;
  if (!tournament) throw new Error("NOT_FOUND");
  const row = tournament as Tournament;
  const [sportResult, bracketResult, prizeResult, groupsResult, teams] = await Promise.all([
    supabase.from("sports").select("*").eq("id", row.sport_id).single(),
    supabase.from("tournament_brackets").select("*").eq("tournament_id", tournamentId).order("order_index"),
    supabase.from("prizes").select("*").eq("tournament_id", tournamentId).order("rank_position"),
    supabase.from("groups").select("*").eq("tournament_id", tournamentId),
    fetchTeams(tournamentId),
  ]);
  for (const result of [sportResult, bracketResult, prizeResult, groupsResult]) if (result.error) throw result.error;
  const groups = ((groupsResult.data ?? []) as TournamentGroup[]).sort(
    (left, right) => compareGroupCodes(left.code, right.code),
  );
  return {
    ...row, status: getTournamentStatus(row.tournament_date), sport: sportResult.data as Sport, brackets: (bracketResult.data ?? []) as TournamentBracket[],
    prizes: (prizeResult.data ?? []) as Prize[], groups, teams,
  };
}

export async function fetchStandings(groupId: string): Promise<StandingRow[]> {
  const supabase = getSupabase();
  const [{ data: entries, error }, teams] = await Promise.all([
    supabase.from("group_entries").select("*").eq("group_id", groupId).order("current_rank", { ascending: true, nullsFirst: false }),
    fetchGroupTeams(groupId),
  ]);
  if (error) throw error;
  const teamMap = new Map(teams.map((team) => [team.id, team]));
  return ((entries ?? []) as GroupEntry[]).flatMap((entry) => {
    const team = teamMap.get(entry.team_id);
    return team ? [{ ...entry, team }] : [];
  });
}

async function fetchGroupTeams(groupId: string): Promise<TeamWithParticipants[]> {
  const supabase = getSupabase();
  const { data, error } = await supabase.from("group_entries").select("team_id").eq("group_id", groupId);
  if (error) throw error;
  const ids = (data ?? []).map((entry) => entry.team_id as string);
  if (!ids.length) return [];
  const { data: teams, error: teamsError } = await supabase.from("teams").select("*").in("id", ids);
  if (teamsError) throw teamsError;
  const teamRows = (teams ?? []) as Team[];
  const participantsIds = Array.from(new Set(teamRows.flatMap((team) => idsFromJson(team.participant_ids))));
  let participants: Participant[] = [];
  if (participantsIds.length) {
    const result = await supabase.from("participants").select("id,full_name").in("id", participantsIds);
    if (result.error) throw result.error;
    participants = (result.data ?? []) as Participant[];
  }
  const byId = new Map(participants.map((participant) => [participant.id, participant]));
  return teamRows.map((team) => ({ ...team, participants: idsFromJson(team.participant_ids).map((id) => byId.get(id)).filter((p): p is Participant => Boolean(p)) }));
}

export async function fetchMatches(tournamentId: string): Promise<MatchWithTeams[]> {
  const supabase = getSupabase();
  const { data, error } = await supabase.from("matches").select("*").eq("tournament_id", tournamentId).order("updated_at");
  if (error) throw error;
  let matches = (data ?? []) as MatchWithTeams[];
  const graceMatches = matches.filter((match) => match.status === "COMPLETED_GRACE");
  if (graceMatches.length) {
    const refreshed = await Promise.all(graceMatches.map(async (match) => {
      const response = await fetch(`/api/referee/${match.id}?tournamentId=${encodeURIComponent(tournamentId)}`);
      if (!response.ok) throw new Error(`No se pudo verificar el período de revisión del partido ${match.id}.`);
      const result = await response.json() as { status: MatchWithTeams["status"] };
      return [match.id, result.status] as const;
    }));
    const statusById = new Map(refreshed);
    matches = matches.map((match) => ({ ...match, status: statusById.get(match.id) ?? match.status }));
  }
  const teams = await fetchTeams(tournamentId);
  const teamMap = new Map(teams.map((team) => [team.id, team]));
  const matchIds = matches.map((match) => match.id);
  let periodsByMatch = new Map<string, MatchPeriod[]>();
  if (matchIds.length) {
    const result = await supabase.from("match_periods").select("*").in("match_id", matchIds).order("period_number");
    if (result.error) throw result.error;
    periodsByMatch = (result.data ?? []).reduce((map, period) => {
      const current = map.get(period.match_id) ?? [];
      current.push(period as MatchPeriod);
      map.set(period.match_id, current);
      return map;
    }, new Map<string, MatchPeriod[]>());
  }
  return matches.map((match) => ({
    ...match, team_a: match.team_a_id ? teamMap.get(match.team_a_id) ?? null : null,
    team_b: match.team_b_id ? teamMap.get(match.team_b_id) ?? null : null,
    periods: periodsByMatch.get(match.id) ?? [],
  }));
}
