import { NextResponse } from "next/server";
import {
  authorizeTournamentManagement,
  isJsonObject,
} from "@/lib/tournament-admin-auth";

type RouteContext = { params: Promise<{ id: string }> };
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function compareGroupCodes(left: string, right: string) {
  if (left.length !== right.length) return left.length - right.length;
  return left < right ? -1 : left > right ? 1 : 0;
}

export async function GET(_request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const authorization = await authorizeTournamentManagement(id);
    if ("response" in authorization) return authorization.response;
    const { data: groups, error: groupsError } = await authorization.supabase
      .from("groups")
      .select("*")
      .eq("tournament_id", id);
    if (groupsError) throw groupsError;
    groups?.sort((left, right) => compareGroupCodes(left.code, right.code));
    const groupIds = (groups ?? []).map((group) => group.id);
    const { data: entries, error: entriesError } = groupIds.length
      ? await authorization.supabase
          .from("group_entries")
          .select("id, group_id, team_id, points, score_for, score_against, score_diff, current_rank")
          .in("group_id", groupIds)
      : { data: [], error: null };
    if (entriesError) throw entriesError;
    return NextResponse.json({
      groups: (groups ?? []).map((group) => ({
        group,
        entries: (entries ?? []).filter((entry) => entry.group_id === group.id),
      })),
    });
  } catch (error) {
    console.error("Error al cargar los grupos:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "No se pudieron cargar los grupos." },
      { status: 500 },
    );
  }
}

export async function PATCH(request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const authorization = await authorizeTournamentManagement(id, {
      draftOnly: true,
    });
    if ("response" in authorization) return authorization.response;
    const { tournament, supabase } = authorization;
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 });
    }
    if (
      !isJsonObject(body) ||
      !Array.isArray(body.assignments) ||
      body.assignments.length !== tournament.groups_count ||
      !body.assignments.every(
        (assignment) =>
          isJsonObject(assignment) &&
          typeof assignment.group_id === "string" &&
          uuidPattern.test(assignment.group_id) &&
          Array.isArray(assignment.team_ids) &&
          assignment.team_ids.every(
            (teamId) => typeof teamId === "string" && uuidPattern.test(teamId),
          ),
      )
    ) {
      return NextResponse.json({ error: "Revisá las asignaciones de grupos." }, { status: 400 });
    }

    const assignments = body.assignments as Array<{
      group_id: string;
      team_ids: string[];
    }>;
    const groupIds = assignments.map((assignment) => assignment.group_id);
    const allTeamIds = assignments.flatMap((assignment) => assignment.team_ids);
    const maxTeamsPerGroup = Math.ceil(
      tournament.teams_count / Math.max(1, tournament.groups_count),
    );
    if (
      new Set(groupIds).size !== groupIds.length ||
      new Set(allTeamIds).size !== allTeamIds.length ||
      assignments.some((assignment) => assignment.team_ids.length > maxTeamsPerGroup)
    ) {
      return NextResponse.json(
        { error: "No repitas equipos y respetá el máximo por grupo." },
        { status: 400 },
      );
    }

    const { data: groups, error: groupsError } = await supabase
      .from("groups")
      .select("id")
      .eq("tournament_id", id);
    if (groupsError) throw groupsError;
    if (
      !groups ||
      groups.length !== tournament.groups_count ||
      groups.some((group) => !groupIds.includes(group.id))
    ) {
      return NextResponse.json(
        { error: "Los grupos guardados no coinciden con la configuración del torneo." },
        { status: 409 },
      );
    }
    if (allTeamIds.length) {
      const { data: teams, error: teamsError } = await supabase
        .from("teams")
        .select("id")
        .eq("tournament_id", id)
        .in("id", allTeamIds);
      if (teamsError) throw teamsError;
      if (teams?.length !== allTeamIds.length) {
        return NextResponse.json(
          { error: "Uno o más equipos no pertenecen a este torneo." },
          { status: 400 },
        );
      }
    }

    const { data: existingEntries, error: existingEntriesError } = await supabase
      .from("group_entries")
      .select("id, group_id, team_id")
      .in("group_id", groupIds);
    if (existingEntriesError) throw existingEntriesError;
    const desiredByTeam = new Map(
      assignments.flatMap((assignment) =>
        assignment.team_ids.map((teamId) => [teamId, assignment.group_id] as const),
      ),
    );
    const currentByTeam = new Map(
      (existingEntries ?? []).map((entry) => [entry.team_id, entry.group_id]),
    );
    const unchanged =
      desiredByTeam.size === currentByTeam.size &&
      [...desiredByTeam].every(
        ([teamId, groupId]) => currentByTeam.get(teamId) === groupId,
      );
    if (unchanged) return NextResponse.json({ saved: true });

    const { data: groupMatches, error: matchesError } = await supabase
      .from("matches")
      .select("id, status")
      .eq("tournament_id", id)
      .not("group_id", "is", null);
    if (matchesError) throw matchesError;
    if (groupMatches?.some((match) => match.status !== "SCHEDULED")) {
      return NextResponse.json(
        { error: "No se pueden cambiar los grupos después de iniciar un partido." },
        { status: 409 },
      );
    }

    if (groupMatches?.length) {
      const { error } = await supabase
        .from("matches")
        .delete()
        .eq("tournament_id", id)
        .eq("status", "SCHEDULED")
        .not("group_id", "is", null);
      if (error) throw error;
    }

    const removed = (existingEntries ?? [])
      .filter((entry) => desiredByTeam.get(entry.team_id) !== entry.group_id)
      .map((entry) => entry.id);
    if (removed.length) {
      const { error } = await supabase
        .from("group_entries")
        .delete()
        .in("id", removed);
      if (error) throw error;
    }
    const existingByTeam = new Map(
      (existingEntries ?? []).map((entry) => [entry.team_id, entry.group_id]),
    );
    const added = assignments.flatMap((assignment) =>
      assignment.team_ids
        .filter((teamId) => existingByTeam.get(teamId) !== assignment.group_id)
        .map((teamId) => ({
          group_id: assignment.group_id,
          team_id: teamId,
          points: 0,
          score_for: 0,
          score_against: 0,
          score_diff: 0,
          current_rank: null,
        })),
    );
    if (added.length) {
      const { error } = await supabase.from("group_entries").insert(added);
      if (error) throw error;
    }
    return NextResponse.json({ saved: true });
  } catch (error) {
    console.error("Error al guardar las asignaciones:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "No se pudieron guardar las asignaciones." },
      { status: 500 },
    );
  }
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

export async function POST(request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const authorization = await authorizeTournamentManagement(id, {
      draftOnly: true,
    });
    if ("response" in authorization) return authorization.response;
    const { tournament, supabase } = authorization;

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

    if (
      !tournament.has_group_stage ||
      tournament.groups_count < 2 ||
      tournament.groups_count > tournament.teams_count
    ) {
      return NextResponse.json(
        { error: "Configurá una fase de grupos antes de asignar equipos." },
        { status: 400 },
      );
    }

    let groupNames: string[] = [];
    if (body.group_names !== undefined) {
      if (
        !Array.isArray(body.group_names) ||
        body.group_names.length !== tournament.groups_count ||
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

    const { data: existingGroups, error: existingGroupsError } = await supabase
      .from("groups")
      .select("id")
      .eq("tournament_id", id);
    if (existingGroupsError) throw existingGroupsError;
    if (existingGroups?.length) {
      return NextResponse.json(
        {
          error:
            "Ya existen grupos. Para evitar perder resultados no se reemplazan automáticamente.",
        },
        { status: 409 },
      );
    }

    const { data: teams, error: teamError } = await supabase
      .from("teams")
      .select("id")
      .eq("tournament_id", id)
      .order("created_at");
    if (teamError) throw teamError;

    const groupPayload = Array.from(
      { length: tournament.groups_count },
      (_, index) => {
        const code = groupCode(index);
        return {
          tournament_id: id,
          name: groupNames[index] || `Grupo ${code}`,
          code,
        };
      },
    );
    const { data: groups, error: groupError } = await supabase
      .from("groups")
      .insert(groupPayload)
      .select("id, code");
    if (groupError) throw groupError;

    const groupIdsByCode = new Map(
      (groups ?? []).map((group) => [group.code, group.id]),
    );
    const assignments = (teams ?? []).map((team, index) => {
      const code = groupCode(index % tournament.groups_count);
      const groupId = groupIdsByCode.get(code);
      if (!groupId) {
        throw new Error("No se pudo determinar el grupo de un equipo.");
      }
      return {
        group_id: groupId,
        team_id: team.id,
        points: 0,
        score_for: 0,
        score_against: 0,
        score_diff: 0,
      };
    });

    if (assignments.length) {
      const { error: entryError } = await supabase
        .from("group_entries")
        .insert(assignments);
      if (entryError) {
        const { error: cleanupError } = await supabase
          .from("groups")
          .delete()
          .eq("tournament_id", id);
        if (cleanupError) {
          throw new Error(
            `${entryError.message} Además, no se pudieron limpiar los grupos: ${cleanupError.message}`,
          );
        }
        throw entryError;
      }
    }

    return NextResponse.json({ groups }, { status: 201 });
  } catch (error) {
    console.error("Error al crear los grupos:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "No se pudieron crear los grupos.",
      },
      { status: 500 },
    );
  }
}
