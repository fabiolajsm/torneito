import { NextResponse } from "next/server";
import {
  authorizeTournamentManagement,
  isJsonObject,
} from "@/lib/tournament-admin-auth";
import { getSupabaseAdmin } from "@/lib/supabase-admin";

type RouteContext = { params: Promise<{ id: string }> };
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

async function bracketBelongsToTournament(
  supabase: ReturnType<typeof getSupabaseAdmin>,
  bracketId: string,
  tournamentId: string,
) {
  const { data, error } = await supabase
    .from("tournament_brackets")
    .select("id")
    .eq("id", bracketId)
    .eq("tournament_id", tournamentId)
    .maybeSingle();
  if (error) throw error;
  return Boolean(data);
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
      typeof body.bracket_id !== "string" ||
      !uuidPattern.test(body.bracket_id) ||
      typeof body.title !== "string" ||
      !body.title.trim() ||
      body.title.trim().length > 120 ||
      (body.description !== undefined &&
        body.description !== null &&
        typeof body.description !== "string") ||
      (typeof body.description === "string" &&
        body.description.length > 2000) ||
      (body.rank_position !== undefined &&
        (typeof body.rank_position !== "number" ||
          !Number.isInteger(body.rank_position) ||
          body.rank_position < 1))
    ) {
      return NextResponse.json(
        { error: "Revisá los datos del premio." },
        { status: 400 },
      );
    }
    if (
      !(await bracketBelongsToTournament(
        authorization.supabase,
        body.bracket_id,
        id,
      ))
    ) {
      return NextResponse.json(
        { error: "La llave no pertenece a este torneo." },
        { status: 400 },
      );
    }

    const { data: lastPrize, error: prizeListError } =
      await authorization.supabase
        .from("prizes")
        .select("rank_position")
        .eq("tournament_id", id)
        .order("rank_position", { ascending: false })
        .limit(1)
        .maybeSingle();
    if (prizeListError) throw prizeListError;

    const { data: prize, error } = await authorization.supabase
      .from("prizes")
      .insert({
        tournament_id: id,
        bracket_id: body.bracket_id,
        rank_position:
          typeof body.rank_position === "number"
            ? body.rank_position
            : lastPrize
              ? lastPrize.rank_position + 1
              : 1,
        title: body.title.trim(),
        description:
          typeof body.description === "string"
            ? body.description.trim() || null
            : null,
      })
      .select("*")
      .single();
    if (error) throw error;

    return NextResponse.json({ prize }, { status: 201 });
  } catch (error) {
    console.error("Error al crear el premio:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "No se pudo crear el premio.",
      },
      { status: 500 },
    );
  }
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
    if (
      !isJsonObject(body) ||
      typeof body.prize_id !== "string" ||
      !uuidPattern.test(body.prize_id) ||
      typeof body.title !== "string" ||
      !body.title.trim() ||
      body.title.trim().length > 120 ||
      (body.description !== null &&
        typeof body.description !== "string") ||
      (typeof body.description === "string" &&
        body.description.length > 2000) ||
      typeof body.rank_position !== "number" ||
      !Number.isInteger(body.rank_position) ||
      body.rank_position < 1
    ) {
      return NextResponse.json(
        { error: "Revisá los datos del premio." },
        { status: 400 },
      );
    }

    const { data: prize, error } = await authorization.supabase
      .from("prizes")
      .update({
        title: body.title.trim(),
        description:
          typeof body.description === "string"
            ? body.description.trim() || null
            : null,
        rank_position: body.rank_position,
      })
      .eq("id", body.prize_id)
      .eq("tournament_id", id)
      .select("*")
      .maybeSingle();
    if (error) throw error;
    if (!prize) {
      return NextResponse.json(
        { error: "No se encontró el premio de este torneo." },
        { status: 404 },
      );
    }

    return NextResponse.json({ prize });
  } catch (error) {
    console.error("Error al actualizar el premio:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "No se pudo actualizar el premio.",
      },
      { status: 500 },
    );
  }
}

export async function DELETE(request: Request, context: RouteContext) {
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
      typeof body.prize_id !== "string" ||
      !uuidPattern.test(body.prize_id)
    ) {
      return NextResponse.json(
        { error: "Revisá el premio que querés quitar." },
        { status: 400 },
      );
    }

    const { data: prize, error } = await authorization.supabase
      .from("prizes")
      .delete()
      .eq("id", body.prize_id)
      .eq("tournament_id", id)
      .select("id")
      .maybeSingle();
    if (error) throw error;
    if (!prize) {
      return NextResponse.json(
        { error: "No se encontró el premio de este torneo." },
        { status: 404 },
      );
    }

    return NextResponse.json({ deleted: true });
  } catch (error) {
    console.error("Error al quitar el premio:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "No se pudo quitar el premio.",
      },
      { status: 500 },
    );
  }
}
