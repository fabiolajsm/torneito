import { NextResponse } from "next/server";
import {
  authorizeTournamentManagement,
  isJsonObject,
} from "@/lib/tournament-admin-auth";

type RouteContext = { params: Promise<{ id: string }> };
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(request: Request, context: RouteContext) {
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
    if (
      !isJsonObject(body) ||
      typeof body.name !== "string" ||
      !body.name.trim() ||
      body.name.trim().length > 120
    ) {
      return NextResponse.json(
        { error: "Ingresá un nombre válido para la llave." },
        { status: 400 },
      );
    }

    const { data: lastBracket, error: bracketListError } =
      await authorization.supabase
        .from("tournament_brackets")
        .select("order_index")
        .eq("tournament_id", id)
        .order("order_index", { ascending: false })
        .limit(1)
        .maybeSingle();
    if (bracketListError) throw bracketListError;

    const { data: bracket, error } = await authorization.supabase
      .from("tournament_brackets")
      .insert({
        tournament_id: id,
        name: body.name.trim(),
        qualifiers_count: authorization.tournament.teams_count,
        source_ranks: [],
        order_index: lastBracket ? lastBracket.order_index + 1 : 0,
      })
      .select("*")
      .single();
    if (error) throw error;

    return NextResponse.json({ bracket }, { status: 201 });
  } catch (error) {
    console.error("Error al crear la llave:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "No se pudo crear la llave.",
      },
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
      typeof body.name !== "string" ||
      !body.name.trim() ||
      body.name.trim().length > 120 ||
      typeof body.qualifiers_count !== "number" ||
      !Number.isInteger(body.qualifiers_count) ||
      body.qualifiers_count < 1 ||
      body.qualifiers_count > authorization.tournament.teams_count ||
      (body.order_index !== undefined &&
        (typeof body.order_index !== "number" ||
          !Number.isInteger(body.order_index) ||
          body.order_index < 0 ||
          body.order_index > 2147483647))
    ) {
      return NextResponse.json(
        { error: "Revisá los datos de la llave." },
        { status: 400 },
      );
    }

    const { data: bracket, error } = await authorization.supabase
      .from("tournament_brackets")
      .update({
        name: body.name.trim(),
        qualifiers_count: body.qualifiers_count,
        ...(typeof body.order_index === "number"
          ? { order_index: body.order_index }
          : {}),
      })
      .eq("id", body.bracket_id)
      .eq("tournament_id", id)
      .select("*")
      .maybeSingle();
    if (error) throw error;
    if (!bracket) {
      return NextResponse.json(
        { error: "No se encontró la llave de este torneo." },
        { status: 404 },
      );
    }

    return NextResponse.json({ bracket });
  } catch (error) {
    console.error("Error al actualizar la llave:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "No se pudo actualizar la llave.",
      },
      { status: 500 },
    );
  }
}

export async function DELETE(request: Request, context: RouteContext) {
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
    if (
      !isJsonObject(body) ||
      typeof body.bracket_id !== "string" ||
      !uuidPattern.test(body.bracket_id)
    ) {
      return NextResponse.json(
        { error: "Revisá la fase que querés eliminar." },
        { status: 400 },
      );
    }

    const { data: bracket, error } = await authorization.supabase
      .from("tournament_brackets")
      .delete()
      .eq("id", body.bracket_id)
      .eq("tournament_id", id)
      .select("id")
      .maybeSingle();
    if (error) throw error;
    if (!bracket) {
      return NextResponse.json(
        { error: "No se encontró la fase de este torneo." },
        { status: 404 },
      );
    }

    return NextResponse.json({ deleted: true });
  } catch (error) {
    console.error("Error al eliminar la fase:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "No se pudo eliminar la fase.",
      },
      { status: 500 },
    );
  }
}
