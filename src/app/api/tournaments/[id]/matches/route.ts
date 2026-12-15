import { NextResponse } from "next/server";
import {
  authorizeTournamentManagement,
  isJsonObject,
} from "@/lib/tournament-admin-auth";

type RouteContext = { params: Promise<{ id: string }> };
type MatchInsert = {
  tournament_id: string;
  group_id?: string;
  bracket_id?: string;
  round_name: string;
  team_a_id: string | null;
  team_b_id: string | null;
  slot_a_ref?: string | null;
  slot_b_ref?: string | null;
  status: "SCHEDULED";
  period_sequence: [];
};
type Slot = { teamId: string | null; reference: string | null };

function shuffle(items: string[]): string[] {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index--) {
    const other = Math.floor(Math.random() * (index + 1));
    [result[index], result[other]] = [result[other], result[index]];
  }
  return result;
}

function createEliminationMatches(
  tournamentId: string,
  bracketId: string,
  bracketName: string,
  teamIds: string[],
): MatchInsert[] {
  const payload: MatchInsert[] = [];
  const bracketSize = 2 ** Math.ceil(Math.log2(teamIds.length));
  const preliminaryMatches = teamIds.length - bracketSize / 2;
  const nextSlots: Slot[] = [];

  for (let index = 0; index < preliminaryMatches; index++) {
    const matchNumber = payload.length + 1;
    payload.push({
      tournament_id: tournamentId,
      bracket_id: bracketId,
      round_name: bracketName,
      team_a_id: teamIds[index * 2],
      team_b_id: teamIds[index * 2 + 1],
      status: "SCHEDULED",
      period_sequence: [],
    });
    nextSlots.push({ teamId: null, reference: `Ganador M${matchNumber}` });
  }
  for (const teamId of teamIds.slice(preliminaryMatches * 2)) {
    nextSlots.push({ teamId, reference: null });
  }

  let slots = nextSlots;
  let roundNumber = 2;
  while (slots.length > 1) {
    const nextRound: Slot[] = [];
    for (let index = 0; index < slots.length; index += 2) {
      const sideA = slots[index];
      const sideB = slots[index + 1];
      const matchNumber = payload.length + 1;
      payload.push({
        tournament_id: tournamentId,
        bracket_id: bracketId,
        round_name:
          slots.length === 2 ? "Final" : `${bracketName} · Ronda ${roundNumber}`,
        team_a_id: sideA.teamId,
        team_b_id: sideB.teamId,
        slot_a_ref: sideA.reference,
        slot_b_ref: sideB.reference,
        status: "SCHEDULED",
        period_sequence: [],
      });
      nextRound.push({ teamId: null, reference: `Ganador M${matchNumber}` });
    }
    slots = nextRound;
    roundNumber++;
  }
  return payload;
}

export async function POST(request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const authorization = await authorizeTournamentManagement(id, {
      draftOnly: true,
    });
    if ("response" in authorization) return authorization.response;
    const { supabase, tournament } = authorization;

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { error: "Solicitud inválida." },
        { status: 400 },
      );
    }
    if (!isJsonObject(body) || typeof body.randomize !== "boolean") {
      return NextResponse.json(
        { error: "Indicá si hay que sortear los cruces." },
        { status: 400 },
      );
    }
    const randomize = body.randomize;

    const { data: existingMatches, error: existingMatchesError } = await supabase
      .from("matches")
      .select("id, status")
      .eq("tournament_id", id);
    if (existingMatchesError) throw existingMatchesError;
    if (existingMatches?.some((match) => match.status !== "SCHEDULED")) {
      return NextResponse.json(
        { error: "No se pueden regenerar cruces después de iniciar un partido." },
        { status: 409 },
      );
    }

    let payload: MatchInsert[] = [];
    if (tournament.has_group_stage) {
      const { data: groups, error: groupsError } = await supabase
        .from("groups")
        .select("id")
        .eq("tournament_id", id);
      if (groupsError) throw groupsError;
      if (!groups?.length) {
        return NextResponse.json(
          { error: "Creá y asigná los grupos antes de generar partidos." },
          { status: 400 },
        );
      }

      const groupIds = groups.map((group) => group.id);
      const { data: entries, error: entriesError } = await supabase
        .from("group_entries")
        .select("group_id, team_id")
        .in("group_id", groupIds);
      if (entriesError) throw entriesError;

      for (const group of groups) {
        let groupTeams = (entries ?? [])
          .filter((entry) => entry.group_id === group.id)
          .map((entry) => entry.team_id);
        if (randomize) groupTeams = shuffle(groupTeams);
        for (let first = 0; first < groupTeams.length; first++) {
          for (let second = first + 1; second < groupTeams.length; second++) {
            payload.push({
              tournament_id: id,
              group_id: group.id,
              round_name: "Fase de grupos",
              team_a_id: groupTeams[first],
              team_b_id: groupTeams[second],
              status: "SCHEDULED",
              period_sequence: [],
            });
          }
        }
      }
    } else {
      const { data: teams, error: teamsError } = await supabase
        .from("teams")
        .select("id")
        .eq("tournament_id", id)
        .order("created_at");
      if (teamsError) throw teamsError;
      let teamIds = (teams ?? []).map((team) => team.id);
      if (randomize) teamIds = shuffle(teamIds);

      const { data: bracket, error: bracketError } = await supabase
        .from("tournament_brackets")
        .select("id, name")
        .eq("tournament_id", id)
        .order("order_index")
        .limit(1)
        .maybeSingle();
      if (bracketError) throw bracketError;
      if (!bracket) {
        return NextResponse.json(
          { error: "Agregá una llave antes de generar los cruces eliminatorios." },
          { status: 400 },
        );
      }
      if (teamIds.length > 1) {
        payload = createEliminationMatches(id, bracket.id, bracket.name, teamIds);
      }
    }

    if (!payload.length) {
      return NextResponse.json(
        { error: "No hay suficientes equipos asignados para generar partidos." },
        { status: 400 },
      );
    }

    if (existingMatches?.length) {
      const { error: deleteError } = await supabase
        .from("matches")
        .delete()
        .eq("tournament_id", id)
        .eq("status", "SCHEDULED");
      if (deleteError) throw deleteError;
    }

    const { data: matches, error: insertError } = await supabase
      .from("matches")
      .insert(payload)
      .select("id");
    if (insertError) throw insertError;

    return NextResponse.json({ matches }, { status: 201 });
  } catch (error) {
    console.error("Error al generar los partidos:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "No se pudieron generar los partidos.",
      },
      { status: 500 },
    );
  }
}
