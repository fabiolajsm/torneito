import { NextResponse } from "next/server";
import { authorizeTournamentManagement } from "@/lib/tournament-admin-auth";

type RouteContext = { params: Promise<{ id: string }> };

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

export async function POST(_request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const authorization = await authorizeTournamentManagement(id);
    if ("response" in authorization) return authorization.response;
    const { tournament, supabase } = authorization;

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
          name: `Grupo ${code}`,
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
