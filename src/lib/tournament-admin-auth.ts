import "server-only";

import { NextResponse } from "next/server";
import { getAuthSession } from "@/lib/auth-session";
import { getActiveAuthUser } from "@/lib/auth-user";
import { getSupabaseAdmin } from "@/lib/supabase-admin";

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function authorizeTournamentManagement(
  tournamentId: string,
  { draftOnly = false }: { draftOnly?: boolean } = {},
) {
  if (!uuidPattern.test(tournamentId)) {
    return {
      response: NextResponse.json(
        { error: "El identificador del torneo no es válido." },
        { status: 400 },
      ),
    };
  }

  const session = await getAuthSession();
  if (!session) {
    return {
      response: NextResponse.json(
        { error: "No autenticado." },
        { status: 401 },
      ),
    };
  }

  const user = await getActiveAuthUser();
  if (!user || user.id !== session.id) {
    return {
      response: NextResponse.json(
        { error: "No autenticado." },
        { status: 401 },
      ),
    };
  }

  const supabase = getSupabaseAdmin();
  const { data: tournament, error } = await supabase
    .from("tournaments")
    .select(
      "id, user_id, teams_count, min_players_per_team, max_players_per_team, has_group_stage, groups_count, qualifiers_per_group, status",
    )
    .eq("id", tournamentId)
    .maybeSingle();
  if (error) throw error;
  if (!tournament) {
    return {
      response: NextResponse.json(
        { error: "No se encontró el torneo." },
        { status: 404 },
      ),
    };
  }

  const isSuperadmin =
    session.role === "SUPERADMIN" && user.role === "SUPERADMIN";
  const isAuthorizedOwner =
    tournament.user_id === session.id && user.can_create_tournaments;
  if (!isSuperadmin && !isAuthorizedOwner) {
    return {
      response: NextResponse.json(
        { error: "No tenés permiso para administrar este torneo." },
        { status: 403 },
      ),
    };
  }

  if (draftOnly && tournament.status !== "draft") {
    return {
      response: NextResponse.json(
        {
          error:
            "El torneo ya inició. Solo se pueden editar los premios, resetearlo o eliminarlo.",
        },
        { status: 409 },
      ),
    };
  }

  return { supabase, tournament, session, user };
}

export function isJsonObject(
  value: unknown,
): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
