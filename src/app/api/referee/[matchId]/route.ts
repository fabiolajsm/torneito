import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

function adminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key)
    throw new Error(
      "El servidor requiere NEXT_PUBLIC_SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY.",
    );
  return createClient(url, key, { auth: { persistSession: false } });
}

async function recalculateGroupStandings(
  supabase: ReturnType<typeof adminClient>,
  groupId: string,
) {
  const { data: entries, error: entriesError } = await supabase
    .from("group_entries")
    .select("id, team_id")
    .eq("group_id", groupId);
  if (entriesError) throw entriesError;
  const { data: matches, error: matchesError } = await supabase
    .from("matches")
    .select("id, team_a_id, team_b_id, winner_team_id")
    .eq("group_id", groupId)
    .in("status", ["COMPLETED_GRACE", "LOCKED"]);
  if (matchesError) throw matchesError;
  const matchIds = (matches ?? []).map((item) => item.id);
  const { data: periods, error: periodsError } = matchIds.length
    ? await supabase
        .from("match_periods")
        .select("match_id, period_type, score_a, score_b")
        .in("match_id", matchIds)
    : { data: [], error: null };
  if (periodsError) throw periodsError;

  const totals = new Map(
    (entries ?? []).map((entry) => [
      entry.team_id,
      {
        points: 0,
        scoreFor: 0,
        scoreAgainst: 0,
      },
    ]),
  );
  for (const match of matches ?? []) {
    const regular = (periods ?? []).filter(
      (period) =>
        period.match_id === match.id && period.period_type === "REGULAR",
    );
    const scoreA = regular.reduce((sum, period) => sum + period.score_a, 0);
    const scoreB = regular.reduce((sum, period) => sum + period.score_b, 0);
    const totalA = match.team_a_id ? totals.get(match.team_a_id) : undefined;
    const totalB = match.team_b_id ? totals.get(match.team_b_id) : undefined;
    if (totalA) {
      totalA.scoreFor += scoreA;
      totalA.scoreAgainst += scoreB;
    }
    if (totalB) {
      totalB.scoreFor += scoreB;
      totalB.scoreAgainst += scoreA;
    }
    if (
      match.winner_team_id &&
      match.winner_team_id === match.team_a_id &&
      totalA
    )
      totalA.points += 3;
    else if (
      match.winner_team_id &&
      match.winner_team_id === match.team_b_id &&
      totalB
    )
      totalB.points += 3;
    else {
      if (totalA) totalA.points += 1;
      if (totalB) totalB.points += 1;
    }
  }
  const ranking = (entries ?? [])
    .map((entry) => {
      const score = totals.get(entry.team_id) ?? {
        points: 0,
        scoreFor: 0,
        scoreAgainst: 0,
      };
      return {
        ...entry,
        ...score,
        scoreDiff: score.scoreFor - score.scoreAgainst,
      };
    })
    .sort(
      (a, b) =>
        b.points - a.points ||
        b.scoreDiff - a.scoreDiff ||
        b.scoreFor - a.scoreFor,
    );
  for (let index = 0; index < ranking.length; index++) {
    const row = ranking[index];
    const { error } = await supabase
      .from("group_entries")
      .update({
        points: row.points,
        score_for: row.scoreFor,
        score_against: row.scoreAgainst,
        score_diff: row.scoreDiff,
        current_rank: index + 1,
      })
      .eq("id", row.id);
    if (error) throw error;
  }
}

async function advanceBracketWinner(
  supabase: ReturnType<typeof adminClient>,
  bracketId: string,
  matchId: string,
  winnerTeamId: string,
) {
  const reference = `WINNER:${matchId}`;
  for (const side of ["a", "b"] as const) {
    const slotColumn = side === "a" ? "slot_a_ref" : "slot_b_ref";
    const teamColumn = side === "a" ? "team_a_id" : "team_b_id";
    const { data: nextMatch, error: nextMatchError } = await supabase
      .from("matches")
      .select("id")
      .eq("bracket_id", bracketId)
      .eq(slotColumn, reference)
      .eq("status", "SCHEDULED")
      .maybeSingle();
    if (nextMatchError) throw nextMatchError;
    if (!nextMatch) continue;
    const { error: advanceError } = await supabase
      .from("matches")
      .update({
        [teamColumn]: winnerTeamId,
        [slotColumn]: null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", nextMatch.id)
      .eq("status", "SCHEDULED");
    if (advanceError) throw advanceError;
  }
}

export async function GET(
  request: Request,
  context: { params: Promise<{ matchId: string }> },
) {
  try {
    const { matchId } = await context.params;
    const tournamentId = new URL(request.url).searchParams.get("tournamentId");
    if (!tournamentId)
      return NextResponse.json({ error: "Falta el torneo." }, { status: 400 });
    const supabase = adminClient();
    const { data: match, error } = await supabase
      .from("matches")
      .select("id, status, grace_expires_at")
      .eq("id", matchId)
      .eq("tournament_id", tournamentId)
      .maybeSingle();
    if (error) throw error;
    if (!match)
      return NextResponse.json(
        { error: "No se encontró el partido." },
        { status: 404 },
      );
    if (
      match.status === "COMPLETED_GRACE" &&
      match.grace_expires_at &&
      Date.now() >= Date.parse(match.grace_expires_at)
    ) {
      const { error: updateError } = await supabase
        .from("matches")
        .update({ status: "LOCKED", updated_at: new Date().toISOString() })
        .eq("id", match.id);
      if (updateError) throw updateError;
      return NextResponse.json({ status: "LOCKED" });
    }
    return NextResponse.json({ status: match.status });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Error inesperado." },
      { status: 500 },
    );
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ matchId: string }> },
) {
  try {
    const body = (await request.json()) as {
      tournamentId?: string;
      pin?: string;
      verifyOnly?: boolean;
      periodNumber?: number;
      scoreA?: number;
      scoreB?: number;
      periodType?: "REGULAR" | "PENALTIES";
      complete?: boolean;
    };
    if (!body.tournamentId || !body.pin)
      return NextResponse.json(
        { error: "Falta el torneo o el PIN." },
        { status: 400 },
      );
    const supabase = adminClient();
    const { data: tournament, error: tournamentError } = await supabase
      .from("tournaments")
      .select("id, referee_pin, grace_period_hours, status")
      .eq("id", body.tournamentId)
      .maybeSingle();
    if (tournamentError) throw tournamentError;
    if (!tournament || tournament.referee_pin !== body.pin)
      return NextResponse.json({ error: "PIN incorrecto." }, { status: 401 });
    if (body.verifyOnly) return NextResponse.json({ success: true });

    const { matchId } = await context.params;
    const { data: match, error: matchError } = await supabase
      .from("matches")
      .select(
        "id, tournament_id, group_id, status, grace_expires_at, team_a_id, team_b_id, bracket_id",
      )
      .eq("id", matchId)
      .eq("tournament_id", body.tournamentId)
      .maybeSingle();
    if (matchError) throw matchError;
    if (!match)
      return NextResponse.json(
        { error: "No se encontró el partido." },
        { status: 404 },
      );
    if (
      match.status === "COMPLETED_GRACE" &&
      match.grace_expires_at &&
      Date.now() >= Date.parse(match.grace_expires_at)
    ) {
      const { error } = await supabase
        .from("matches")
        .update({ status: "LOCKED", updated_at: new Date().toISOString() })
        .eq("id", match.id);
      if (error) throw error;
      return NextResponse.json(
        {
          error: "El período de revisión terminó y el resultado quedó cerrado.",
        },
        { status: 409 },
      );
    }
    if (match.status === "LOCKED")
      return NextResponse.json(
        { error: "El resultado está cerrado." },
        { status: 409 },
      );
    if (body.complete) {
      const { data: periods, error } = await supabase
        .from("match_periods")
        .select("period_number, period_type, score_a, score_b, winner_team_id")
        .eq("match_id", match.id);
      if (error) throw error;
      const regularPeriods = (periods ?? []).filter(
        (item) => item.period_type === "REGULAR",
      );
      if (!regularPeriods.length)
        return NextResponse.json(
          { error: "Cargá al menos un período antes de completar el partido." },
          { status: 400 },
        );
      const winsA = regularPeriods.filter(
        (item) => item.score_a > item.score_b,
      ).length;
      const winsB = regularPeriods.filter(
        (item) => item.score_b > item.score_a,
      ).length;
      const penaltyPeriods = (periods ?? [])
        .filter((item) => item.period_type === "PENALTIES")
        .sort((a, b) => a.period_number - b.period_number);
      const penalties = penaltyPeriods[penaltyPeriods.length - 1];
      const winnerId =
        winsA === winsB
          ? penalties && penalties.score_a !== penalties.score_b
            ? penalties.winner_team_id
            : null
          : winsA > winsB
            ? match.team_a_id
            : match.team_b_id;
      if (!winnerId && match.bracket_id)
        return NextResponse.json(
          {
            error:
              "El empate en una llave requiere cargar penales antes de cerrar.",
          },
          { status: 400 },
        );
      const graceExpiresAt = new Date(
        Date.now() + Number(tournament.grace_period_hours) * 60 * 60 * 1000,
      ).toISOString();
      const { error: updateError } = await supabase
        .from("matches")
        .update({
          periods_won_a: winsA,
          periods_won_b: winsB,
          winner_team_id: winnerId,
          penalty_score_a: penalties?.score_a ?? null,
          penalty_score_b: penalties?.score_b ?? null,
          status: "COMPLETED_GRACE",
          grace_expires_at: graceExpiresAt,
          updated_at: new Date().toISOString(),
        })
        .eq("id", match.id);
      if (updateError) throw updateError;
      if (match.group_id)
        await recalculateGroupStandings(supabase, match.group_id);
      if (match.bracket_id && winnerId)
        await advanceBracketWinner(
          supabase,
          match.bracket_id,
          match.id,
          winnerId,
        );
      return NextResponse.json({ success: true, graceExpiresAt });
    }

    const periodNumber = Number(body.periodNumber);
    const scoreA = Number(body.scoreA);
    const scoreB = Number(body.scoreB);
    const periodType = body.periodType ?? "REGULAR";
    if (
      !Number.isInteger(periodNumber) ||
      periodNumber < 1 ||
      !Number.isInteger(scoreA) ||
      scoreA < 0 ||
      !Number.isInteger(scoreB) ||
      scoreB < 0
    ) {
      return NextResponse.json(
        { error: "Set/período y puntos deben ser números enteros válidos." },
        { status: 400 },
      );
    }
    const { data: existing, error: periodError } = await supabase
      .from("match_periods")
      .select("id")
      .eq("match_id", match.id)
      .eq("period_number", periodNumber)
      .eq("period_type", periodType)
      .maybeSingle();
    if (periodError) throw periodError;
    const payload = {
      match_id: match.id,
      period_number: periodNumber,
      period_type: periodType,
      score_a: scoreA,
      score_b: scoreB,
      is_completed: true,
      winner_team_id:
        scoreA === scoreB
          ? null
          : scoreA > scoreB
            ? match.team_a_id
            : match.team_b_id,
    };
    const result = existing
      ? await supabase
          .from("match_periods")
          .update(payload)
          .eq("id", existing.id)
      : await supabase.from("match_periods").insert(payload);
    if (result.error) throw result.error;
    const { data: savedPeriods, error: savedPeriodsError } = await supabase
      .from("match_periods")
      .select("period_number, period_type, score_a, score_b")
      .eq("match_id", match.id)
      .order("period_number");
    if (savedPeriodsError) throw savedPeriodsError;
    const { error: updateError } = await supabase
      .from("matches")
      .update({
        status: "LIVE",
        period_sequence: savedPeriods ?? [],
        updated_at: new Date().toISOString(),
      })
      .eq("id", match.id);
    if (updateError) throw updateError;
    if (match.group_id)
      await recalculateGroupStandings(supabase, match.group_id);
    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Error inesperado." },
      { status: 500 },
    );
  }
}
