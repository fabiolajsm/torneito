import type { PersonDraft } from "./types";

// Page
export async function requestTournamentApi(
  tournamentId: string,
  resource: string,
  method: "POST" | "PATCH" | "DELETE",
  payload: Record<string, unknown>,
) {
  const suffix = resource ? `/${resource}` : "";
  const response = await fetch(
    `/api/tournaments/${encodeURIComponent(tournamentId)}${suffix}`,
    {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    },
  );
  const result = (await response.json()) as { error?: string };
  if (!response.ok) {
    throw new Error(result.error || "No se pudo completar la operación.");
  }
}

// Tornament Registration API
type ParticipantApiRow = {
  id: string;
  full_name: string;
  age: number | null;
  contact: string | null;
};

type TeamEditApiRow = {
  name: string | null;
  participants: ParticipantApiRow[];
};

export type DraftTeamPayload = {
  name: string | null;
  participant_ids: string[];
};

function toPersonDraft(row: ParticipantApiRow): PersonDraft {
  return {
    id: row.id,
    full_name: row.full_name,
    age: row.age === null ? "" : String(row.age),
    contact: row.contact ?? "",
  };
}

function toParticipantBody(person: Omit<PersonDraft, "id">) {
  const age = person.age.trim();
  const contact = person.contact.trim();
  return {
    full_name: person.full_name.trim(),
    age: age ? Number(age) : null,
    contact: contact || null,
  };
}

async function requestJson<T>(
  input: RequestInfo,
  init: RequestInit | undefined,
  fallbackError: string,
): Promise<T> {
  const response = await fetch(input, init);
  const data = (await response.json()) as T & { error?: string };
  if (!response.ok) {
    throw new Error(data.error || fallbackError);
  }
  return data;
}

function registrationsUrl(tournamentId: string): string {
  return `/api/tournaments/${encodeURIComponent(tournamentId)}/registrations`;
}

function participantsUrl(tournamentId: string): string {
  return `${registrationsUrl(tournamentId)}/participants`;
}

function teamUrl(tournamentId: string, teamId: string): string {
  return `/api/tournaments/${encodeURIComponent(tournamentId)}/teams/${encodeURIComponent(teamId)}`;
}

export async function fetchUnassignedPeople(
  tournamentId: string,
): Promise<PersonDraft[]> {
  const data = await requestJson<{ participants?: ParticipantApiRow[] }>(
    registrationsUrl(tournamentId),
    { cache: "no-store" },
    "No se pudieron cargar las personas.",
  );
  return (data.participants ?? []).map(toPersonDraft);
}

export async function createParticipant(
  tournamentId: string,
  person: Omit<PersonDraft, "id">,
): Promise<PersonDraft> {
  const data = await requestJson<{ participant: ParticipantApiRow }>(
    participantsUrl(tournamentId),
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(toParticipantBody(person)),
    },
    "No se pudieron guardar las personas.",
  );
  return toPersonDraft(data.participant);
}

export async function updateParticipant(
  tournamentId: string,
  person: PersonDraft,
): Promise<PersonDraft> {
  const data = await requestJson<{ participant: ParticipantApiRow }>(
    participantsUrl(tournamentId),
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        participant_id: person.id,
        ...toParticipantBody(person),
      }),
    },
    "No se pudo actualizar la persona.",
  );
  return toPersonDraft(data.participant);
}

export async function deleteParticipant(
  tournamentId: string,
  participantId: string,
): Promise<void> {
  await requestJson(
    participantsUrl(tournamentId),
    {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ participant_id: participantId }),
    },
    "No se pudo quitar la persona.",
  );
}

export async function createTeamsBatch(
  tournamentId: string,
  teams: DraftTeamPayload[],
): Promise<void> {
  await requestJson(
    registrationsUrl(tournamentId),
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ teams }),
    },
    "No se pudieron guardar las inscripciones.",
  );
}

export async function fetchTeamForEdit(
  tournamentId: string,
  teamId: string,
): Promise<{ name: string; participants: PersonDraft[] }> {
  const data = await requestJson<{ team: TeamEditApiRow }>(
    teamUrl(tournamentId, teamId),
    { cache: "no-store" },
    "No se pudo cargar el equipo.",
  );
  return {
    name: data.team.name ?? "",
    participants: data.team.participants.map(toPersonDraft),
  };
}

export async function updateTeam(
  tournamentId: string,
  teamId: string,
  payload: { name: string | null; participants: PersonDraft[] },
): Promise<void> {
  await requestJson(
    teamUrl(tournamentId, teamId),
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: payload.name,
        participants: payload.participants.map((person) => ({
          id: person.id,
          ...toParticipantBody(person),
        })),
      }),
    },
    "No se pudo actualizar el equipo.",
  );
}

export async function deleteTeam(
  tournamentId: string,
  teamId: string,
  fallbackError = "No se pudo eliminar el equipo.",
): Promise<void> {
  await requestJson(
    teamUrl(tournamentId, teamId),
    { method: "DELETE" },
    fallbackError,
  );
}
