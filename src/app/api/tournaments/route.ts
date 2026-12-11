import { randomInt } from "node:crypto";
import { NextResponse } from "next/server";
import { getAuthSession } from "@/lib/auth-session";
import { getActiveAuthUser } from "@/lib/auth-user";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { isValidTournamentDate } from "@/lib/tournament-lifecycle";

export async function POST(request: Request) {
  try {
    const session = await getAuthSession();
    if (!session) {
      return NextResponse.json({ error: "No autenticado." }, { status: 401 });
    }

    const user = await getActiveAuthUser();
    if (!user) {
      return NextResponse.json({ error: "No autenticado." }, { status: 401 });
    }
    const sessionCanCreate =
      session.role === "SUPERADMIN" || session.can_create_tournaments;
    const userCanCreate =
      user.role === "SUPERADMIN" || user.can_create_tournaments;
    if (!sessionCanCreate || !userCanCreate) {
      return NextResponse.json(
        { error: "Tu plan todavía no permite crear torneos." },
        { status: 403 },
      );
    }

    let body: {
      name?: unknown;
      sport_id?: unknown;
      teams_count?: unknown;
      has_group_stage?: unknown;
      groups_count?: unknown;
      qualifiers_per_group?: unknown;
      tournament_date?: unknown;
    } | null;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { error: "Solicitud inválida." },
        { status: 400 },
      );
    }

    if (
      !body ||
      typeof body !== "object" ||
      typeof body.name !== "string" ||
      body.name.trim().length < 2 ||
      body.name.trim().length > 120 ||
      typeof body.sport_id !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        body.sport_id,
      ) ||
      typeof body.teams_count !== "number" ||
      !Number.isInteger(body.teams_count) ||
      body.teams_count < 2 ||
      body.teams_count > 128 ||
      typeof body.has_group_stage !== "boolean" ||
      !isValidTournamentDate(body.tournament_date)
    ) {
      return NextResponse.json(
        { error: "Revisá los datos del torneo." },
        { status: 400 },
      );
    }

    if (
      body.has_group_stage &&
      (typeof body.groups_count !== "number" ||
        !Number.isInteger(body.groups_count) ||
        body.groups_count < 2 ||
        body.groups_count > body.teams_count ||
        typeof body.qualifiers_per_group !== "number" ||
        !Number.isInteger(body.qualifiers_per_group) ||
        body.qualifiers_per_group < 1 ||
        body.qualifiers_per_group > body.teams_count)
    ) {
      return NextResponse.json(
        { error: "Revisá la cantidad de grupos y clasificados." },
        { status: 400 },
      );
    }

    const supabase = getSupabaseAdmin();
    const { data: details, error: detailError } = await supabase
      .from("sport_details")
      .select(
        "min_players_per_team, max_players_per_team, periods_count, target_points, min_point_diff, period_duration_minutes",
      )
      .eq("sport_id", body.sport_id)
      .limit(1)
      .maybeSingle();
    if (detailError) throw detailError;
    if (!details) {
      return NextResponse.json(
        { error: "No hay reglas configuradas para este deporte." },
        { status: 400 },
      );
    }

    const hasGroupStage = body.has_group_stage;
    const groupsCount = hasGroupStage ? Number(body.groups_count) : 0;
    const qualifiersPerGroup = hasGroupStage
      ? Number(body.qualifiers_per_group)
      : 0;
    const { data: tournament, error: insertError } = await supabase
      .from("tournaments")
      .insert({
        user_id: user.id,
        sport_id: body.sport_id,
        name: body.name.trim(),
        teams_count: body.teams_count,
        min_players_per_team: details.min_players_per_team,
        max_players_per_team: details.max_players_per_team,
        periods_count: details.periods_count,
        target_points: details.target_points,
        min_point_diff: details.min_point_diff,
        period_duration_minutes: details.period_duration_minutes,
        has_group_stage: hasGroupStage,
        groups_count: groupsCount,
        qualifiers_per_group: qualifiersPerGroup,
        tournament_date: body.tournament_date,
        referee_pin: String(randomInt(0, 1_000_000)).padStart(6, "0"),
        status: "draft",
      })
      .select("id")
      .single();
    if (insertError) throw insertError;

    return NextResponse.json({ tournament }, { status: 201 });
  } catch (error) {
    console.error("Error al crear el torneo:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "No se pudo crear el torneo.",
      },
      { status: 500 },
    );
  }
}
