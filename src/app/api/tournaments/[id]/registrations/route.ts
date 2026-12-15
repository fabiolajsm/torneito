import { NextResponse } from "next/server";
import {
  authorizeTournamentManagement,
  isJsonObject,
} from "@/lib/tournament-admin-auth";

type RouteContext = { params: Promise<{ id: string }> };
type TeamRegistration = { name: string | null; participantIds: string[] };

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function idsFromJson(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string");
}

export async function GET(_request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const authorization = await authorizeTournamentManagement(id);
    if ("response" in authorization) return authorization.response;

    const [registrationsResult, teamsResult] = await Promise.all([
      authorization.supabase
        .from("tournament_participants")
        .select("participant_id")
        .eq("tournament_id", id),
      authorization.supabase
        .from("teams")
        .select("participant_ids")
        .eq("tournament_id", id),
    ]);
    if (registrationsResult.error) throw registrationsResult.error;
    if (teamsResult.error) throw teamsResult.error;

    const assignedIds = new Set(
      (teamsResult.data ?? []).flatMap((team) =>
        idsFromJson(team.participant_ids),
      ),
    );
    const unassignedIds = Array.from(
      new Set(
        (registrationsResult.data ?? [])
          .map((registration) => registration.participant_id)
          .filter((participantId) => !assignedIds.has(participantId)),
      ),
    );
    if (!unassignedIds.length) {
      return NextResponse.json({ participants: [] });
    }

    const { data: participants, error } = await authorization.supabase
      .from("participants")
      .select("id, full_name, age, contact")
      .in("id", unassignedIds)
      .order("full_name");
    if (error) throw error;

    return NextResponse.json({ participants: participants ?? [] });
  } catch (error) {
    console.error("Error al consultar las personas inscriptas:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "No se pudieron cargar las personas inscriptas.",
      },
      { status: 500 },
    );
  }
}

export async function POST(request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const authorization = await authorizeTournamentManagement(id, {
      draftOnly: true,
    });
    if ("response" in authorization) return authorization.response;

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { error: "Solicitud inválida." },
        { status: 400 },
      );
    }
    if (!isJsonObject(body) || !Array.isArray(body.teams)) {
      return NextResponse.json(
        { error: "Revisá los equipos enviados." },
        { status: 400 },
      );
    }
    if (!body.teams.length) {
      return NextResponse.json(
        { error: "Agregá al menos un equipo para guardar." },
        { status: 400 },
      );
    }
    if (body.teams.length > 128) {
      return NextResponse.json(
        { error: "Se pueden guardar hasta 128 equipos por solicitud." },
        { status: 400 },
      );
    }

    const teams: TeamRegistration[] = [];
    for (const value of body.teams) {
      if (
        !isJsonObject(value) ||
        !Array.isArray(value.participant_ids) ||
        value.participant_ids.length <
          authorization.tournament.min_players_per_team ||
        value.participant_ids.length >
          authorization.tournament.max_players_per_team ||
        (value.name !== null &&
          (typeof value.name !== "string" || value.name.trim().length > 120))
      ) {
        return NextResponse.json(
          { error: "Revisá los datos de los equipos y sus participantes." },
          { status: 400 },
        );
      }

      const participantIds: string[] = [];
      for (const participantId of value.participant_ids) {
        if (
          typeof participantId !== "string" ||
          !uuidPattern.test(participantId)
        ) {
          return NextResponse.json(
            { error: "Hay un identificador de participante inválido." },
            { status: 400 },
          );
        }
        participantIds.push(participantId.toLowerCase());
      }
      teams.push({
        name: typeof value.name === "string" ? value.name.trim() || null : null,
        participantIds,
      });
    }

    const allParticipantIds = teams.flatMap((team) => team.participantIds);
    const uniqueParticipantIds = new Set(allParticipantIds);
    if (uniqueParticipantIds.size !== allParticipantIds.length) {
      return NextResponse.json(
        { error: "Una persona no puede asignarse a más de un equipo." },
        { status: 400 },
      );
    }

    const [teamCountResult, teamsResult, registrationResult] =
      await Promise.all([
        authorization.supabase
          .from("teams")
          .select("id", { count: "exact", head: true })
          .eq("tournament_id", id),
        authorization.supabase
          .from("teams")
          .select("participant_ids")
          .eq("tournament_id", id),
        authorization.supabase
          .from("tournament_participants")
          .select("participant_id")
          .eq("tournament_id", id)
          .in("participant_id", Array.from(uniqueParticipantIds)),
      ]);
    if (teamCountResult.error) throw teamCountResult.error;
    if (teamsResult.error) throw teamsResult.error;
    if (registrationResult.error) throw registrationResult.error;

    const teamCount = teamCountResult.count;
    if (teamCount === null) {
      throw new Error("No se pudo verificar la cantidad de equipos.");
    }
    if (teamCount + teams.length > authorization.tournament.teams_count) {
      return NextResponse.json(
        { error: "La cantidad de equipos supera el límite del torneo." },
        { status: 409 },
      );
    }

    const registeredIds = new Set(
      (registrationResult.data ?? []).map(
        (registration) => registration.participant_id,
      ),
    );
    if (registeredIds.size !== uniqueParticipantIds.size) {
      return NextResponse.json(
        { error: "Hay personas que no están inscriptas en este torneo." },
        { status: 400 },
      );
    }

    const assignedIds = new Set(
      (teamsResult.data ?? []).flatMap((team) =>
        idsFromJson(team.participant_ids),
      ),
    );
    if (
      Array.from(uniqueParticipantIds).some((participantId) =>
        assignedIds.has(participantId),
      )
    ) {
      return NextResponse.json(
        { error: "Una o más personas ya pertenecen a un equipo." },
        { status: 409 },
      );
    }

    const teamRows = teams.map((team) => ({
      tournament_id: id,
      name: team.name,
      participant_ids: team.participantIds,
    }));
    const { error } = await authorization.supabase
      .from("teams")
      .insert(teamRows);
    if (error) throw error;

    return NextResponse.json({ savedTeams: teams.length }, { status: 201 });
  } catch (error) {
    console.error("Error al guardar las inscripciones:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "No se pudieron guardar las inscripciones.",
      },
      { status: 500 },
    );
  }
}
