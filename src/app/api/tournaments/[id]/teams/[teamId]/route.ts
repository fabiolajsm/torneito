import { NextResponse } from "next/server";
import {
  authorizeTournamentManagement,
  isJsonObject,
} from "@/lib/tournament-admin-auth";
import { getSupabaseAdmin } from "@/lib/supabase-admin";

type RouteContext = { params: Promise<{ id: string; teamId: string }> };
type EditableParticipant = {
  id: string;
  full_name: string;
  age: number | null;
  contact: string | null;
};

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function idsFromJson(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return Array.from(
    new Set(
      value
        .filter((item): item is string => typeof item === "string")
        .map((item) => item.toLowerCase()),
    ),
  );
}

async function findTeam(
  supabase: ReturnType<typeof getSupabaseAdmin>,
  tournamentId: string,
  teamId: string,
) {
  return supabase
    .from("teams")
    .select("*")
    .eq("id", teamId)
    .eq("tournament_id", tournamentId)
    .maybeSingle();
}

export async function GET(_request: Request, context: RouteContext) {
  try {
    const { id, teamId } = await context.params;
    const authorization = await authorizeTournamentManagement(id);
    if ("response" in authorization) return authorization.response;
    if (!uuidPattern.test(teamId)) {
      return NextResponse.json(
        { error: "El identificador del equipo no es válido." },
        { status: 400 },
      );
    }

    const { data: team, error: teamError } = await findTeam(
      authorization.supabase,
      id,
      teamId,
    );
    if (teamError) throw teamError;
    if (!team) {
      return NextResponse.json(
        { error: "No se encontró el equipo de este torneo." },
        { status: 404 },
      );
    }

    const participantIds = idsFromJson(team.participant_ids);
    let participants: EditableParticipant[] = [];
    if (participantIds.length) {
      const { data, error } = await authorization.supabase
        .from("participants")
        .select("id, full_name, age, contact")
        .in("id", participantIds);
      if (error) throw error;
      const participantsById = new Map(
        (data ?? []).map((participant) => [participant.id, participant]),
      );
      participants = participantIds.flatMap((participantId) => {
        const participant = participantsById.get(participantId);
        return participant ? [participant as EditableParticipant] : [];
      });
    }

    return NextResponse.json({ team: { ...team, participants } });
  } catch (error) {
    console.error("Error al consultar el equipo:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "No se pudo cargar el equipo.",
      },
      { status: 500 },
    );
  }
}

export async function PATCH(request: Request, context: RouteContext) {
  try {
    const { id, teamId } = await context.params;
    const authorization = await authorizeTournamentManagement(id, {
      draftOnly: true,
    });
    if ("response" in authorization) return authorization.response;
    if (!uuidPattern.test(teamId)) {
      return NextResponse.json(
        { error: "El identificador del equipo no es válido." },
        { status: 400 },
      );
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { error: "Solicitud inválida." },
        { status: 400 },
      );
    }
    if (
      !isJsonObject(body) ||
      !Array.isArray(body.participants) ||
      body.participants.length <
        authorization.tournament.min_players_per_team ||
      body.participants.length >
        authorization.tournament.max_players_per_team ||
      (body.name !== null &&
        (typeof body.name !== "string" || body.name.trim().length > 120))
    ) {
      return NextResponse.json(
        { error: "Revisá los datos del equipo y sus participantes." },
        { status: 400 },
      );
    }

    const participants: EditableParticipant[] = [];
    for (const value of body.participants) {
      if (
        !isJsonObject(value) ||
        typeof value.id !== "string" ||
        !uuidPattern.test(value.id) ||
        typeof value.full_name !== "string" ||
        !value.full_name.trim() ||
        value.full_name.trim().length > 120 ||
        (value.age !== null &&
          (typeof value.age !== "number" ||
            !Number.isInteger(value.age) ||
            value.age < 0 ||
            value.age > 150)) ||
        (value.contact !== null &&
          (typeof value.contact !== "string" || value.contact.length > 500))
      ) {
        return NextResponse.json(
          { error: "Revisá los datos de los participantes." },
          { status: 400 },
        );
      }
      participants.push({
        id: value.id.toLowerCase(),
        full_name: value.full_name.trim(),
        age: value.age,
        contact: value.contact?.trim() || null,
      });
    }

    const { data: team, error: teamError } = await findTeam(
      authorization.supabase,
      id,
      teamId,
    );
    if (teamError) throw teamError;
    if (!team) {
      return NextResponse.json(
        { error: "No se encontró el equipo de este torneo." },
        { status: 404 },
      );
    }

    const existingIds = idsFromJson(team.participant_ids);
    const submittedIds = participants.map((participant) => participant.id);
    if (
      new Set(submittedIds).size !== submittedIds.length ||
      existingIds.length !== submittedIds.length ||
      existingIds.some((participantId) => !submittedIds.includes(participantId))
    ) {
      return NextResponse.json(
        { error: "Solo se pueden modificar los participantes de este equipo." },
        { status: 400 },
      );
    }

    const { error: participantError } = await authorization.supabase
      .from("participants")
      .upsert(participants, { onConflict: "id" });
    if (participantError) throw participantError;

    const { data: updatedTeam, error: updateError } =
      await authorization.supabase
        .from("teams")
        .update({
          name: typeof body.name === "string" ? body.name.trim() || null : null,
        })
        .eq("id", teamId)
        .eq("tournament_id", id)
        .select("*")
        .single();
    if (updateError) throw updateError;

    return NextResponse.json({ team: updatedTeam });
  } catch (error) {
    console.error("Error al actualizar el equipo:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "No se pudo actualizar el equipo.",
      },
      { status: 500 },
    );
  }
}

export async function DELETE(_request: Request, context: RouteContext) {
  try {
    const { id, teamId } = await context.params;
    const authorization = await authorizeTournamentManagement(id, {
      draftOnly: true,
    });
    if ("response" in authorization) return authorization.response;
    if (!uuidPattern.test(teamId)) {
      return NextResponse.json(
        { error: "El identificador del equipo no es válido." },
        { status: 400 },
      );
    }

    const { data: team, error: teamError } = await findTeam(
      authorization.supabase,
      id,
      teamId,
    );
    if (teamError) throw teamError;
    if (!team) {
      return NextResponse.json(
        { error: "No se encontró el equipo de este torneo." },
        { status: 404 },
      );
    }

    const participantIds = idsFromJson(team.participant_ids);
    if (participantIds.length) {
      const { error: registrationError } = await authorization.supabase
        .from("tournament_participants")
        .upsert(
          participantIds.map((participantId) => ({
            tournament_id: id,
            participant_id: participantId,
          })),
          {
            onConflict: "tournament_id,participant_id",
            ignoreDuplicates: true,
          },
        );
      if (registrationError) throw registrationError;
    }

    const { data: deletedTeam, error: deleteError } = await authorization.supabase
      .from("teams")
      .delete()
      .eq("id", teamId)
      .eq("tournament_id", id)
      .select("id")
      .maybeSingle();
    if (deleteError) throw deleteError;
    if (!deletedTeam) {
      return NextResponse.json(
        { error: "No se encontró el equipo de este torneo." },
        { status: 404 },
      );
    }

    return NextResponse.json({ deleted: true });
  } catch (error) {
    console.error("Error al eliminar el equipo:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "No se pudo eliminar el equipo.",
      },
      { status: 500 },
    );
  }
}
