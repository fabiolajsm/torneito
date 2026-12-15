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

export async function POST(request: Request, context: RouteContext) {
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
    if (
      !isJsonObject(body) ||
      (body.action !== "start" && body.action !== "reset")
    ) {
      return NextResponse.json(
        { error: "La acción del torneo no es válida." },
        { status: 400 },
      );
    }

    if (body.action === "reset") {
      if (authorization.tournament.status === "draft") {
        const { count, error } = await authorization.supabase
          .from("matches")
          .select("id", { count: "exact", head: true })
          .eq("tournament_id", id);
        if (error) throw error;
        if (!count) {
          return NextResponse.json(
            { error: "El torneo no tiene partidos que necesiten resetearse." },
            { status: 409 },
          );
        }
      }

      const { data: reset, error } = await authorization.supabase.rpc(
        "reset_tournament_for_restart",
        { p_tournament_id: id },
      );
      if (error) throw error;
      if (!reset) {
        return NextResponse.json(
          { error: "No se encontró el torneo." },
          { status: 404 },
        );
      }
      return NextResponse.json({ reset: true });
    }

    if (authorization.tournament.status !== "draft") {
      return NextResponse.json(
        { error: "El torneo ya inició o fue finalizado." },
        { status: 409 },
      );
    }

    const [teamsResult, bracketsResult, matchesResult] = await Promise.all([
      authorization.supabase
        .from("teams")
        .select("id")
        .eq("tournament_id", id),
      authorization.supabase
        .from("tournament_brackets")
        .select("id, name, qualifiers_count, order_index")
        .eq("tournament_id", id)
        .order("order_index"),
      authorization.supabase
        .from("matches")
        .select(
          "id, group_id, bracket_id, team_a_id, team_b_id, slot_a_ref, slot_b_ref, status",
        )
        .eq("tournament_id", id),
    ]);
    if (teamsResult.error) throw teamsResult.error;
    if (bracketsResult.error) throw bracketsResult.error;
    if (matchesResult.error) throw matchesResult.error;

    const teams = teamsResult.data ?? [];
    const brackets = bracketsResult.data ?? [];
    const matches = matchesResult.data ?? [];
    const registeredTeamIds = new Set(teams.map((team) => team.id));
    const missing: string[] = [];

    if (teams.length !== authorization.tournament.teams_count) {
      missing.push(
        `inscribí exactamente ${authorization.tournament.teams_count} equipos/duplas (hay ${teams.length})`,
      );
    }

    let groupFixturesReady = true;
    if (authorization.tournament.has_group_stage) {
      const { data: groups, error: groupsError } = await authorization.supabase
        .from("groups")
        .select("id")
        .eq("tournament_id", id);
      if (groupsError) throw groupsError;
      const groupRows = groups ?? [];
      if (groupRows.length !== authorization.tournament.groups_count) {
        missing.push(
          `creá los ${authorization.tournament.groups_count} grupos configurados (hay ${groupRows.length})`,
        );
      }

      const groupIds = groupRows.map((group) => group.id);
      const { data: entries, error: entriesError } = groupIds.length
        ? await authorization.supabase
            .from("group_entries")
            .select("group_id, team_id")
            .in("group_id", groupIds)
        : { data: [], error: null };
      if (entriesError) throw entriesError;

      const entryRows = entries ?? [];
      const assignedIds = new Set(entryRows.map((entry) => entry.team_id));
      const maxTeamsPerGroup = Math.ceil(
        authorization.tournament.teams_count /
          Math.max(1, authorization.tournament.groups_count),
      );
      const entriesByGroup = new Map(
        groupRows.map((group) => [
          group.id,
          entryRows
            .filter((entry) => entry.group_id === group.id)
            .map((entry) => entry.team_id),
        ]),
      );
      const assignmentsAreValid =
        entryRows.length === assignedIds.size &&
        entryRows.every((entry) => registeredTeamIds.has(entry.team_id)) &&
        assignedIds.size === teams.length &&
        groupRows.every((group) => {
          const groupTeamIds = entriesByGroup.get(group.id) ?? [];
          return (
            groupTeamIds.length > 0 &&
            groupTeamIds.length <= maxTeamsPerGroup
          );
        });
      if (!assignmentsAreValid) {
        missing.push(
          "asigná todos los equipos una sola vez, sin grupos vacíos y respetando el máximo por grupo",
        );
      }

      const smallestGroupSize = Math.min(
        ...Array.from(
          entriesByGroup.values(),
          (groupTeamIds) => groupTeamIds.length,
        ),
      );
      if (
        authorization.tournament.qualifiers_per_group < 1 ||
        !Number.isFinite(smallestGroupSize) ||
        authorization.tournament.qualifiers_per_group > smallestGroupSize
      ) {
        missing.push(
          "configurá una cantidad de clasificados por grupo válida para los equipos asignados",
        );
      }

      const expectedPairs = new Set<string>();
      for (const [groupId, groupTeamIds] of entriesByGroup) {
        for (let first = 0; first < groupTeamIds.length; first++) {
          for (
            let second = first + 1;
            second < groupTeamIds.length;
            second++
          ) {
            expectedPairs.add(
              `${groupId}:${[groupTeamIds[first], groupTeamIds[second]].sort().join(":")}`,
            );
          }
        }
      }
      const actualGroupMatches = matches.filter((match) => match.group_id);
      const actualPairs = actualGroupMatches.map((match) =>
        match.team_a_id && match.team_b_id
          ? `${match.group_id}:${[match.team_a_id, match.team_b_id].sort().join(":")}`
          : "",
      );
      groupFixturesReady =
        expectedPairs.size > 0 &&
        actualGroupMatches.length === expectedPairs.size &&
        actualPairs.every(
          (pair, index) =>
            Boolean(pair) &&
            expectedPairs.has(pair) &&
            actualPairs.indexOf(pair) === index,
        );
    }

    const orderedBrackets = [...brackets].sort(
      (left, right) => left.order_index - right.order_index,
    );
    const knownBracketIds = new Set(
      orderedBrackets.map((bracket) => bracket.id),
    );
    const phasesAreValid =
      orderedBrackets.length > 0 &&
      orderedBrackets.every(
        (bracket, index) =>
          bracket.name.trim().length > 0 &&
          bracket.qualifiers_count >= 1 &&
          bracket.qualifiers_count <=
            (index === 0
              ? authorization.tournament.teams_count
              : orderedBrackets[index - 1].qualifiers_count),
      );
    if (!phasesAreValid) {
      missing.push("configurá las etapas de eliminación en orden");
    }

    const allMatchesReady =
      matches.length > 0 &&
      matches.every(
        (match) =>
          match.status === "SCHEDULED" &&
          Boolean(match.team_a_id || match.slot_a_ref) &&
          Boolean(match.team_b_id || match.slot_b_ref) &&
          (!match.team_a_id || registeredTeamIds.has(match.team_a_id)) &&
          (!match.team_b_id || registeredTeamIds.has(match.team_b_id)) &&
          (match.group_id
            ? authorization.tournament.has_group_stage && !match.bracket_id
            : Boolean(
                match.bracket_id && knownBracketIds.has(match.bracket_id),
              )),
      );
    if (!allMatchesReady || !groupFixturesReady) {
      missing.push(
        authorization.tournament.has_group_stage
          ? "generá todos los partidos de todos contra todos y verificá que estén listos"
          : "generá los partidos de la llave con ambos lugares definidos",
      );
    }

    if (missing.length) {
      return NextResponse.json(
        {
          error: `No se puede iniciar el torneo. Falta completar: ${missing.join("; ")}.`,
          missing,
        },
        { status: 409 },
      );
    }

    const { data: startedTournament, error: startError } =
      await authorization.supabase
        .from("tournaments")
        .update({ status: "active", updated_at: new Date().toISOString() })
        .eq("id", id)
        .eq("status", "draft")
        .select("id")
        .maybeSingle();
    if (startError) throw startError;
    if (!startedTournament) {
      return NextResponse.json(
        {
          error:
            "El torneo cambió de estado. Actualizá la página e intentá nuevamente.",
        },
        { status: 409 },
      );
    }

    return NextResponse.json({ started: true });
  } catch (error) {
    console.error("Error en el ciclo de vida del torneo:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "No se pudo completar la acción del torneo.",
      },
      { status: 500 },
    );
  }
}

export async function DELETE(_request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const authorization = await authorizeTournamentManagement(id);
    if ("response" in authorization) return authorization.response;

    const { data: deleted, error } = await authorization.supabase.rpc(
      "delete_tournament_with_participants",
      { p_tournament_id: id },
    );
    if (error) throw error;
    if (!deleted) {
      return NextResponse.json(
        { error: "No se encontró el torneo." },
        { status: 404 },
      );
    }
    return NextResponse.json({ deleted: true });
  } catch (error) {
    console.error("Error al eliminar el torneo:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "No se pudo eliminar el torneo.",
      },
      { status: 500 },
    );
  }
}
