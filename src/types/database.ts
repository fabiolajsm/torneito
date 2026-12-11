export type TournamentStatus = "draft" | "active" | "finished";
export type MatchStatus = "SCHEDULED" | "LIVE" | "COMPLETED_GRACE" | "LOCKED";
export type PeriodType = "REGULAR" | "PENALTIES";
export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export interface User {
  id: string;
  email: string;
  password: string;
  names: string;
  academy_name: string | null;
  role: string;
  can_create_tournaments: boolean;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}
export interface Sport {
  id: string;
  code: string;
  name: string;
  description: string | null;
}
export interface SportDetail {
  id: string;
  sport_id: string;
  scoring_mode: "points" | "sets";
  min_players_per_team: number;
  max_players_per_team: number;
  periods_count: number;
  target_points: number | null;
  min_point_diff: number | null;
  period_duration_minutes: number | null;
}
export interface Tournament {
  id: string;
  user_id: string;
  sport_id: string;
  name: string;
  teams_count: number;
  min_players_per_team: number;
  max_players_per_team: number;
  periods_count: number;
  target_points: number | null;
  min_point_diff: number | null;
  period_duration_minutes: number | null;
  has_group_stage: boolean;
  groups_count: number;
  qualifiers_per_group: number;
  tournament_date: string;
  referee_pin: string;
  grace_period_hours: number;
  status: TournamentStatus;
  created_at: string;
  updated_at: string;
}
export interface TournamentBracket {
  id: string;
  tournament_id: string;
  name: string;
  qualifiers_count: number;
  source_ranks: Json;
  order_index: number;
}
export interface Prize {
  id: string;
  tournament_id: string;
  bracket_id: string;
  rank_position: number;
  title: string;
  description: string | null;
  winner_team_id: string | null;
}
export interface Team {
  id: string;
  tournament_id: string;
  name: string | null;
  participant_ids: Json;
  created_at: string;
}
export interface Participant {
  id: string;
  full_name: string;
  age: number | null;
  contact: string | null;
}
export interface TournamentGroup {
  id: string;
  tournament_id: string;
  name: string;
  code: string;
}
export interface GroupEntry {
  id: string;
  group_id: string;
  team_id: string;
  points: number;
  score_for: number;
  score_against: number;
  score_diff: number;
  current_rank: number | null;
}
export interface Match {
  id: string;
  tournament_id: string;
  group_id: string | null;
  bracket_id: string | null;
  round_name: string;
  court_label: string | null;
  team_a_id: string | null;
  team_b_id: string | null;
  slot_a_ref: string | null;
  slot_b_ref: string | null;
  periods_won_a: number;
  periods_won_b: number;
  penalty_score_a: number | null;
  penalty_score_b: number | null;
  period_sequence: Json;
  winner_team_id: string | null;
  status: MatchStatus;
  grace_expires_at: string | null;
  updated_at: string;
}
export interface MatchPeriod {
  id: string;
  match_id: string;
  period_number: number;
  period_type: PeriodType;
  score_a: number;
  score_b: number;
  is_completed: boolean;
  winner_team_id: string | null;
}

export interface TeamWithParticipants extends Team {
  participants: Participant[];
}
export interface StandingRow extends GroupEntry {
  team: TeamWithParticipants;
}
export interface MatchWithTeams extends Match {
  team_a: TeamWithParticipants | null;
  team_b: TeamWithParticipants | null;
  periods?: MatchPeriod[];
}
export interface TournamentOverview extends Tournament {
  sport: Sport;
  teams: TeamWithParticipants[];
  brackets: TournamentBracket[];
  prizes: Prize[];
  groups?: TournamentGroup[];
}
