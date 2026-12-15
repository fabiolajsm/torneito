import { NextResponse } from "next/server";
import {
  authorizeTournamentManagement,
  isJsonObject,
} from "@/lib/tournament-admin-auth";

type RouteContext = {
  params: Promise<{ id: string; matchId: string }>;
};

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function PATCH(request: Request, context: RouteContext) {
  try {
    const { id, matchId } = await context.params;
    const authorization = await authorizeTournamentManagement(id, {
      draftOnly: true,
    });
    if ("response" in authorization) return authorization.response;
    if (!uuidPattern.test(matchId)) {
      return NextResponse.json(
        { error: "El identificador del partido no es válido." },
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
      (body.side !== "team_a_id" && body.side !== "team_b_id") ||
      (body.team_id !== null &&
        (typeof body.team_id !== "string" ||
          !uuidPattern.test(body.team_id)))
    ) {
      return NextResponse.json(
        { error: "Revisá los datos del partido." },
        { status: 400 },
      );
    }

    const { data: match, error: matchError } = await authorization.supabase
      .from("matches")
      .select("id, status")
      .eq("id", matchId)
      .eq("tournament_id", id)
      .maybeSingle();
    if (matchError) throw matchError;
    if (!match) {
      return NextResponse.json(
        { error: "No se encontró el partido." },
        { status: 404 },
      );
    }
    if (match.status !== "SCHEDULED") {
      return NextResponse.json(
        { error: "Solo se pueden modificar partidos programados." },
        { status: 409 },
      );
    }

    if (body.team_id !== null) {
      const { data: team, error: teamError } = await authorization.supabase
        .from("teams")
        .select("id")
        .eq("id", body.team_id)
        .eq("tournament_id", id)
        .maybeSingle();
      if (teamError) throw teamError;
      if (!team) {
        return NextResponse.json(
          { error: "El equipo no pertenece a este torneo." },
          { status: 400 },
        );
      }
    }

    const update =
      body.side === "team_a_id"
        ? {
            team_a_id: body.team_id,
            slot_a_ref: null,
            updated_at: new Date().toISOString(),
          }
        : {
            team_b_id: body.team_id,
            slot_b_ref: null,
            updated_at: new Date().toISOString(),
          };
    const { data: updatedMatch, error: updateError } =
      await authorization.supabase
        .from("matches")
        .update(update)
        .eq("id", matchId)
        .eq("tournament_id", id)
        .eq("status", "SCHEDULED")
        .select("id")
        .maybeSingle();
    if (updateError) throw updateError;
    if (!updatedMatch) {
      return NextResponse.json(
        { error: "El partido dejó de estar programado." },
        { status: 409 },
      );
    }

    return NextResponse.json({ match: updatedMatch });
  } catch (error) {
    console.error("Error al actualizar el partido:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "No se pudo actualizar el partido.",
      },
      { status: 500 },
    );
  }
}
