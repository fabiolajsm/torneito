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
      typeof body.full_name !== "string" ||
      !body.full_name.trim() ||
      body.full_name.trim().length > 120 ||
      (body.age !== null &&
        (typeof body.age !== "number" ||
          !Number.isInteger(body.age) ||
          body.age < 1 ||
          body.age > 150)) ||
      (body.contact !== null &&
        (typeof body.contact !== "string" || body.contact.length > 500))
    ) {
      return NextResponse.json(
        { error: "Revisá los datos de la persona." },
        { status: 400 },
      );
    }

    const { data: participant, error: participantError } =
      await authorization.supabase
        .from("participants")
        .insert({
          full_name: body.full_name.trim(),
          age: body.age,
          contact: body.contact?.trim() || null,
        })
        .select("id, full_name, age, contact")
        .single();
    if (participantError) throw participantError;

    const { error: registrationError } = await authorization.supabase
      .from("tournament_participants")
      .insert({ tournament_id: id, participant_id: participant.id });
    if (registrationError) {
      const { error: cleanupError } = await authorization.supabase
        .from("participants")
        .delete()
        .eq("id", participant.id);
      if (cleanupError) {
        throw new Error(
          `${registrationError.message} Además, no se pudo limpiar la persona: ${cleanupError.message}`,
        );
      }
      throw registrationError;
    }

    return NextResponse.json({ participant }, { status: 201 });
  } catch (error) {
    console.error("Error al guardar la persona inscripta:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "No se pudo guardar la persona.",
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
      typeof body.participant_id !== "string" ||
      !uuidPattern.test(body.participant_id) ||
      typeof body.full_name !== "string" ||
      !body.full_name.trim() ||
      body.full_name.trim().length > 120 ||
      (body.age !== null &&
        (typeof body.age !== "number" ||
          !Number.isInteger(body.age) ||
          body.age < 1 ||
          body.age > 150)) ||
      (body.contact !== null &&
        (typeof body.contact !== "string" || body.contact.length > 500))
    ) {
      return NextResponse.json(
        { error: "Revisá los datos de la persona." },
        { status: 400 },
      );
    }

    const participantId = body.participant_id.toLowerCase();
    const { data: registration, error: registrationError } =
      await authorization.supabase
        .from("tournament_participants")
        .select("participant_id")
        .eq("tournament_id", id)
        .eq("participant_id", participantId)
        .maybeSingle();
    if (registrationError) throw registrationError;
    if (!registration) {
      return NextResponse.json(
        { error: "La persona no está inscripta en este torneo." },
        { status: 404 },
      );
    }

    const { data: teams, error: teamsError } = await authorization.supabase
      .from("teams")
      .select("participant_ids")
      .eq("tournament_id", id);
    if (teamsError) throw teamsError;
    const isAssigned = (teams ?? []).some(
      (team) =>
        Array.isArray(team.participant_ids) &&
        team.participant_ids.includes(participantId),
    );
    if (isAssigned) {
      return NextResponse.json(
        {
          error:
            "Solo se pueden editar individualmente personas que no tengan equipo.",
        },
        { status: 409 },
      );
    }

    const { data: participant, error: participantError } =
      await authorization.supabase
        .from("participants")
        .update({
          full_name: body.full_name.trim(),
          age: body.age,
          contact: body.contact?.trim() || null,
        })
        .eq("id", participantId)
        .select("id, full_name, age, contact")
        .maybeSingle();
    if (participantError) throw participantError;
    if (!participant) {
      return NextResponse.json(
        { error: "No se encontró la persona." },
        { status: 404 },
      );
    }

    return NextResponse.json({ participant });
  } catch (error) {
    console.error("Error al actualizar la persona inscripta:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "No se pudo actualizar la persona.",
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

    let body: unknown = null;
    const bodyText = await request.text();
    if (bodyText.trim()) {
      try {
        body = JSON.parse(bodyText);
      } catch {
        return NextResponse.json(
          { error: "Solicitud inválida." },
          { status: 400 },
        );
      }
    }

    const bodyParticipantId =
      isJsonObject(body) && typeof body.participant_id === "string"
        ? body.participant_id
        : "";
    const participantId = (
      bodyParticipantId ||
      new URL(request.url).searchParams.get("participant_id") ||
      ""
    ).trim();
    if (!participantId) {
      return NextResponse.json(
        { error: "Revisá la persona que querés quitar." },
        { status: 400 },
      );
    }
    if (!uuidPattern.test(participantId)) {
      return NextResponse.json(
        { error: "Revisá la persona que querés quitar." },
        { status: 400 },
      );
    }

    const normalizedParticipantId = participantId.toLowerCase();
    const { data: teams, error: teamsError } = await authorization.supabase
      .from("teams")
      .select("participant_ids")
      .eq("tournament_id", id);
    if (teamsError) throw teamsError;
    const isAssigned = (teams ?? []).some((team) => {
      if (!Array.isArray(team.participant_ids)) return false;
      return team.participant_ids.includes(normalizedParticipantId);
    });
    if (isAssigned) {
      return NextResponse.json(
        {
          error: "No se puede quitar una persona que ya pertenece a un equipo.",
        },
        { status: 409 },
      );
    }

    const { data: registration, error } = await authorization.supabase
      .from("tournament_participants")
      .delete()
      .eq("tournament_id", id)
      .eq("participant_id", normalizedParticipantId)
      .select("participant_id")
      .maybeSingle();
    if (error) throw error;
    if (!registration) {
      return NextResponse.json(
        { error: "La persona no está inscripta en este torneo." },
        { status: 404 },
      );
    }

    const [remainingTeamsResult, otherRegistrationsResult] = await Promise.all([
      authorization.supabase.from("teams").select("participant_ids"),
      authorization.supabase
        .from("tournament_participants")
        .select("participant_id")
        .eq("participant_id", normalizedParticipantId)
        .limit(1),
    ]);
    if (remainingTeamsResult.error) throw remainingTeamsResult.error;
    if (otherRegistrationsResult.error) throw otherRegistrationsResult.error;

    const hasOtherReferences =
      (remainingTeamsResult.data ?? []).some(
        (team) =>
          Array.isArray(team.participant_ids) &&
          team.participant_ids.includes(normalizedParticipantId),
      ) || (otherRegistrationsResult.data ?? []).length > 0;
    if (!hasOtherReferences) {
      const { error: participantDeleteError } = await authorization.supabase
        .from("participants")
        .delete()
        .eq("id", normalizedParticipantId);
      if (participantDeleteError) throw participantDeleteError;
    }

    return NextResponse.json({
      deleted: true,
      participantDeleted: !hasOtherReferences,
    });
  } catch (error) {
    console.error("Error al quitar la persona inscripta:", error);
    const errorCode =
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      typeof error.code === "string"
        ? error.code
        : undefined;
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "No se pudo quitar la persona.",
        ...(errorCode ? { code: errorCode } : {}),
      },
      { status: 500 },
    );
  }
}
