import type { TeamWithParticipants } from "@/types/database";

export function teamLabel(team: TeamWithParticipants | null | undefined): string {
  if (!team) return "Por definir";
  if (team.name?.trim()) return team.name.trim();
  const names = team.participants?.map((participant) => participant.full_name.trim()).filter(Boolean) ?? [];
  return names.length ? names.join(" / ") : "Equipo inscripto";
}

export default function TeamDisplay({ team, compact = false }: { team: TeamWithParticipants | null; compact?: boolean }) {
  return <span className={compact ? "team-display compact" : "team-display"}>{teamLabel(team)}</span>;
}
