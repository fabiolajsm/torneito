import { NextResponse } from "next/server";
import {
  authorizeTournamentManagement,
  isJsonObject,
} from "@/lib/tournament-admin-auth";

type RouteContext = { params: Promise<{ id: string }> };
type SeededMatch = {
  id: string;
};
type SeedMatchInsert = {
  tournament_id: string;
  bracket_id: string;
  round_name: string;
  team_a_id: string | null;
  team_b_id: string | null;
  slot_a_ref?: string | null;
  slot_b_ref?: string | null;
  status: "SCHEDULED";
  period_sequence: [];
};

function compareGroupCodes(left: string, right: string) {
  if (left.length !== right.length) return left.length - right.length;
  return left < right ? -1 : left > right ? 1 : 0;
}

function roundName(matchCount: number) {
  if (matchCount === 1) return "Final";
  if (matchCount === 2) return "Semifinal";
  if (matchCount === 4) return "Cuartos de final";
  return `Ronda de ${matchCount * 2}`;
}

export async function POST(request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const authorization = await authorizeTournamentManagement(id, {
      draftOnly: true,
    });
    if ("response" in authorization) return authorization.response;
    const { tournament, supabase } = authorization;
    if (!tournament.has_group_stage) {
      return NextResponse.json(
        { error: "El torneo no tiene fase de grupos." },
        { status: 400 },
      );
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 });
    }
    if (
      !isJsonObject(body) ||
      typeof body.qualifiers_per_group !== "number" ||
      !Number.isInteger(body.qualifiers_per_group) ||
      body.qualifiers_per_group < 1 ||
      body.qualifiers_per_group !== tournament.qualifiers_per_group
    ) {
      return NextResponse.json(
        { error: "La cantidad de clasificados no coincide con la configuración del torneo." },
        { status: 400 },
      );
    }
    const qualifiersPerGroup = body.qualifiers_per_group;

    const { data: groups, error: groupsError } = await supabase
      .from("groups")
      .select("id, code")
      .eq("tournament_id", id);
    if (groupsError) throw groupsError;
    groups?.sort((left, right) => compareGroupCodes(left.code, right.code));
    if (!groups || groups.length < 2 || groups.length % 2 !== 0) {
      return NextResponse.json(
        { error: "La siembra requiere una cantidad par de grupos." },
        { status: 400 },
      );
    }

    const { data: entries, error: entriesError } = await supabase
      .from("group_entries")
      .select("group_id, team_id, current_rank, score_diff")
      .in(
        "group_id",
        groups.map((group) => group.id),
      );
    if (entriesError) throw entriesError;
    const byGroup = groups.map((group) =>
      (entries ?? [])
        .filter((entry) => entry.group_id === group.id)
        .sort(
          (left, right) =>
            (left.current_rank ?? Number.MAX_SAFE_INTEGER) -
              (right.current_rank ?? Number.MAX_SAFE_INTEGER) ||
            right.score_diff - left.score_diff,
        ),
    );
    if (byGroup.some((groupEntries) => groupEntries.length < qualifiersPerGroup)) {
      return NextResponse.json(
        { error: "Asigná suficientes equipos para cubrir los cupos de clasificación." },
        { status: 400 },
      );
    }

    const groupMatchIds = groups.map((group) => group.id);
    const { data: groupMatches, error: groupMatchesError } = await supabase
      .from("matches")
      .select("id, status")
      .in("group_id", groupMatchIds);
    if (groupMatchesError) throw groupMatchesError;
    if (
      !groupMatches?.length ||
      groupMatches.some(
        (match) =>
          match.status !== "COMPLETED_GRACE" && match.status !== "LOCKED",
      )
    ) {
      return NextResponse.json(
        { error: "Completá todos los partidos de grupos antes de sembrar la llave." },
        { status: 409 },
      );
    }

    const { data: bracket, error: bracketError } = await supabase
      .from("tournament_brackets")
      .select("id")
      .eq("tournament_id", id)
      .order("order_index")
      .limit(1)
      .maybeSingle();
    if (bracketError) throw bracketError;
    if (!bracket) {
      return NextResponse.json(
        { error: "Agregá una fase eliminatoria antes de sembrar clasificados." },
        { status: 400 },
      );
    }
    const { data: existing, error: existingError } = await supabase
      .from("matches")
      .select("id")
      .eq("bracket_id", bracket.id)
      .limit(1);
    if (existingError) throw existingError;
    if (existing?.length) {
      return NextResponse.json(
        { error: "La primera fase eliminatoria ya tiene partidos." },
        { status: 409 },
      );
    }

    const matchups: Array<[string, string]> = [];
    for (let groupIndex = 0; groupIndex < groups.length; groupIndex += 2) {
      const left = byGroup[groupIndex];
      const right = byGroup[groupIndex + 1];
      for (let rank = 0; rank < qualifiersPerGroup; rank++) {
        const oppositeRank = qualifiersPerGroup - rank - 1;
        matchups.push([left[rank].team_id, right[oppositeRank].team_id]);
      }
    }
    if (matchups.length < 1 || (matchups.length & (matchups.length - 1)) !== 0) {
      return NextResponse.json(
        { error: "La cantidad de clasificados debe formar una llave de eliminación directa." },
        { status: 400 },
      );
    }

    const createdIds: string[] = [];
    let roundMatches: SeededMatch[] = [];
    let payload: SeedMatchInsert[] = matchups.map(([team_a_id, team_b_id]) => ({
      tournament_id: id,
      bracket_id: bracket.id,
      round_name: roundName(matchups.length),
      team_a_id,
      team_b_id,
      status: "SCHEDULED" as const,
      period_sequence: [],
    }));

    try {
      while (true) {
        const { data: inserted, error: insertError } = await supabase
          .from("matches")
          .insert(payload)
          .select("id");
        if (insertError) throw insertError;
        roundMatches = (inserted ?? []) as SeededMatch[];
        createdIds.push(...roundMatches.map((match) => match.id));
        if (roundMatches.length <= 1) break;

        const nextCount = roundMatches.length / 2;
        payload = [];
        for (let index = 0; index < roundMatches.length; index += 2) {
          payload.push({
            tournament_id: id,
            bracket_id: bracket.id,
            round_name: roundName(nextCount),
            team_a_id: null,
            team_b_id: null,
            slot_a_ref: `WINNER:${roundMatches[index].id}`,
            slot_b_ref: `WINNER:${roundMatches[index + 1].id}`,
            status: "SCHEDULED" as const,
            period_sequence: [],
          });
        }
      }
    } catch (insertError) {
      if (createdIds.length) {
        const { error: cleanupError } = await supabase
          .from("matches")
          .delete()
          .in("id", createdIds);
        if (cleanupError) {
          throw new Error(
            `${insertError instanceof Error ? insertError.message : String(insertError)} Además, no se pudieron limpiar los partidos creados: ${cleanupError.message}`,
          );
        }
      }
      throw insertError;
    }

    return NextResponse.json({ seeded: true, matchCount: createdIds.length }, { status: 201 });
  } catch (error) {
    console.error("Error al sembrar la llave:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "No se pudo sembrar la llave." },
      { status: 500 },
    );
  }
}
