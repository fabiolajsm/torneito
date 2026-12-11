import type { TournamentStatus } from "@/types/database";

export function isValidTournamentDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return (
    !Number.isNaN(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === value
  );
}

export function getTournamentStatus(
  tournamentDate: string,
  today = new Date(),
): TournamentStatus {
  if (!isValidTournamentDate(tournamentDate)) {
    throw new Error("La fecha del torneo no es válida.");
  }

  const todayDate = [
    today.getFullYear(),
    String(today.getMonth() + 1).padStart(2, "0"),
    String(today.getDate()).padStart(2, "0"),
  ].join("-");

  if (tournamentDate > todayDate) return "draft";
  if (tournamentDate < todayDate) return "finished";
  return "active";
}

export function formatTournamentDate(tournamentDate: string): string {
  if (!isValidTournamentDate(tournamentDate)) {
    throw new Error("La fecha del torneo no es válida.");
  }
  const [year, month, day] = tournamentDate.split("-").map(Number);
  return new Date(year, month - 1, day).toLocaleDateString();
}
