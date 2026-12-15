import { NextResponse } from "next/server";
import {
  authorizeTournamentManagement,
  isJsonObject,
} from "@/lib/tournament-admin-auth";

type RouteContext = { params: Promise<{ id: string }> };
type NewParticipant = {
  full_name: string;
  age: number | null;
  contact: string | null;
};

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

    const participants: NewParticipant[] = [];
    for (const value of body.participants) {
      if (
        !isJsonObject(value) ||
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
        full_name: value.full_name.trim(),
        age: value.age,
        contact: value.contact?.trim() || null,
      });
    }

    const { count, error: countError } = await authorization.supabase
      .from("teams")
      .select("id", { count: "exact", head: true })
      .eq("tournament_id", id);
    if (countError) throw countError;
    if (count === null) {
      throw new Error("No se pudo verificar la cantidad de equipos.");
    }
    if (count >= authorization.tournament.teams_count) {
      return NextResponse.json(
        { error: "Se alcanzó el límite de equipos del torneo." },
        { status: 409 },
      );
    }

    const { data: createdParticipants, error: participantError } =
      await authorization.supabase
        .from("participants")
        .insert(participants)
        .select("id");
    if (participantError) throw participantError;

    const participantIds = (createdParticipants ?? []).map(
      (participant) => participant.id,
    );
    const { data: team, error: teamError } = await authorization.supabase
      .from("teams")
      .insert({
        tournament_id: id,
        name: typeof body.name === "string" ? body.name.trim() || null : null,
        participant_ids: participantIds,
      })
      .select("*")
      .single();
    if (teamError) {
      const { error: cleanupError } = await authorization.supabase
        .from("participants")
        .delete()
        .in("id", participantIds);
      if (cleanupError) {
        throw new Error(
          `${teamError.message} Además, no se pudieron limpiar los participantes: ${cleanupError.message}`,
        );
      }
      throw teamError;
    }

    return NextResponse.json({ team }, { status: 201 });
  } catch (error) {
    console.error("Error al crear el equipo:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "No se pudo crear el equipo.",
      },
      { status: 500 },
    );
  }
}
