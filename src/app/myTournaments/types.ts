import { SaveDialogStage } from "@/components/SaveConfirmationDialog";
import type { TeamWithParticipants } from "@/types/database";

export type TournamentSaveTarget =
  | "details"
  | "gameRules"
  | "start"
  | "reset"
  | "delete";
export type TournamentSaveDialog = {
  stage: SaveDialogStage;
  target: TournamentSaveTarget;
  errorMessage?: string;
};

export type PersonDraft = {
  id: string;
  full_name: string;
  age: string;
  contact: string;
};

export type TeamDraft = {
  id: string;
  name: string;
  participantIds: string[];
};

export type TeamEditDraft = {
  teamId: string;
  name: string;
  participants: PersonDraft[];
};

export type TeamAction =
  | { kind: "edit" | "delete"; teamId: string }
  | { kind: "edit-person"; personId: string }
  | { kind: "delete-person"; personId: string }
  | { kind: "dissolve-draft"; teamId: string }
  | null;

export type TournamentRegistrationsProps = {
  tournamentId: string;
  teams: TeamWithParticipants[];
  teamsCount: number;
  minPlayersPerTeam: number;
  maxPlayersPerTeam: number;
  groupAssignmentsExist: boolean;
  started: boolean;
  onSaved: () => Promise<void>;
};
