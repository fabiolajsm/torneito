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

function groupCode(index: number) {
  let value = index + 1;
  let code = "";
  while (value > 0) {
    value--;
    code = String.fromCharCode(65 + (value % 26)) + code;
    value = Math.floor(value / 26);
  }
  return code;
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

      let groupNames: string[] = [];
      if (body.has_group_stage) {
        if (
          !Array.isArray(body.group_names) ||
          body.group_names.length !== body.groups_count ||
          !body.group_names.every(
            (name): name is string =>
              typeof name === "string" && name.trim().length <= 120,
          )
        ) {
          return NextResponse.json(
            { error: "Revisá los nombres de los grupos." },
            { status: 400 },
          );
        }
        groupNames = body.group_names.map(
          (name, index) => name.trim() || `Grupo ${groupCode(index)}`,
        );
      }

      const { data: tournament, error } = await authorization.supabase.rpc(
        "update_tournament_details_with_groups",
        {
          p_tournament_id: id,
          p_name: body.name.trim(),
          p_tournament_date: body.tournament_date,
          p_teams_count: body.teams_count,
          p_has_group_stage: body.has_group_stage,
          p_groups_count: body.has_group_stage ? body.groups_count : 0,
          p_qualifiers_per_group: body.has_group_stage
            ? body.qualifiers_per_group
            : 0,
          p_group_names: groupNames,
        },
      );
      if (error) {
        if (error.message.includes("GROUPS_HAVE_RESULTS")) {
          return NextResponse.json(
            {
              error:
                "No se pueden quitar grupos que tengan partidos iniciados o resultados cargados.",
            },
            { status: 409 },
          );
        }
        throw error;
      }
      return NextResponse.json({ tournament });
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
