import { NextResponse } from "next/server";
import { isValidTournamentDate } from "@/lib/tournament-lifecycle";
import {
  authorizeTournamentManagement,
  isJsonObject,
} from "@/lib/tournament-admin-auth";

type RouteContext = { params: Promise<{ id: string }> };

function isIntegerInRange(
  value: unknown,
  minimum: number,
  maximum: number,
): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= minimum &&
    value <= maximum
  );
}

function isOptionalPositiveInteger(value: unknown): boolean {
  return (
    value === null ||
    (typeof value === "number" &&
      Number.isInteger(value) &&
      value >= 1 &&
      value <= 2147483647)
  );
}

export async function PATCH(request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const authorization = await authorizeTournamentManagement(id);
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
    if (!isJsonObject(body)) {
      return NextResponse.json(
        { error: "Revisá los datos enviados." },
        { status: 400 },
      );
    }

    let updates: Record<string, unknown>;
    if (body.section === "details") {
      if (
        typeof body.name !== "string" ||
        body.name.trim().length < 2 ||
        body.name.trim().length > 120 ||
        !isValidTournamentDate(body.tournament_date) ||
        !isIntegerInRange(body.teams_count, 2, 128) ||
        typeof body.has_group_stage !== "boolean"
      ) {
        return NextResponse.json(
          { error: "Revisá los datos del torneo." },
          { status: 400 },
        );
      }
      if (
        body.has_group_stage &&
        (!isIntegerInRange(body.groups_count, 2, body.teams_count) ||
          !isIntegerInRange(body.qualifiers_per_group, 1, body.teams_count))
      ) {
        return NextResponse.json(
          { error: "Revisá la cantidad de grupos y clasificados." },
          { status: 400 },
        );
      }

      updates = {
        name: body.name.trim(),
        tournament_date: body.tournament_date,
        teams_count: body.teams_count,
        has_group_stage: body.has_group_stage,
        groups_count: body.has_group_stage ? body.groups_count : 0,
        qualifiers_per_group: body.has_group_stage
          ? body.qualifiers_per_group
          : 0,
        updated_at: new Date().toISOString(),
      };
    } else if (body.section === "gameRules") {
      if (
        !isIntegerInRange(body.grace_period_hours, 0, 2147483647) ||
        !isIntegerInRange(body.min_players_per_team, 1, 2147483647) ||
        !isIntegerInRange(body.max_players_per_team, 1, 2147483647) ||
        body.max_players_per_team < body.min_players_per_team ||
        !isIntegerInRange(body.periods_count, 1, 2147483647) ||
        !isOptionalPositiveInteger(body.target_points) ||
        !isOptionalPositiveInteger(body.min_point_diff) ||
        !isOptionalPositiveInteger(body.period_duration_minutes)
      ) {
        return NextResponse.json(
          { error: "Revisá las reglas del juego." },
          { status: 400 },
        );
      }
      updates = {
        grace_period_hours: body.grace_period_hours,
        min_players_per_team: body.min_players_per_team,
        max_players_per_team: body.max_players_per_team,
        periods_count: body.periods_count,
        target_points: body.target_points,
        min_point_diff: body.min_point_diff,
        period_duration_minutes: body.period_duration_minutes,
        updated_at: new Date().toISOString(),
      };
    } else {
      return NextResponse.json(
        { error: "La sección del torneo no es válida." },
        { status: 400 },
      );
    }

    const { data: tournament, error } = await authorization.supabase
      .from("tournaments")
      .update(updates)
      .eq("id", id)
      .select("*")
      .single();
    if (error) throw error;

    return NextResponse.json({ tournament });
  } catch (error) {
    console.error("Error al actualizar el torneo:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "No se pudo actualizar el torneo.",
      },
      { status: 500 },
    );
  }
}
