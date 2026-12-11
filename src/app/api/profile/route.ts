import { NextResponse } from "next/server";
import { getActiveAuthUser } from "@/lib/auth-user";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import {
  duplicateUserEmailMessage,
  isDuplicateUserEmailError,
  prepareUserEmailUpdate,
} from "@/lib/user-email";

export async function PATCH(request: Request) {
  try {
    const currentUser = await getActiveAuthUser();
    if (!currentUser) {
      return NextResponse.json({ error: "No autenticado." }, { status: 401 });
    }

    let body: { names?: unknown; email?: unknown; academy_name?: unknown } | null;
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
      typeof body.names !== "string" ||
      typeof body.academy_name !== "string"
    ) {
      return NextResponse.json(
        { error: "Ingresá un nombre y una academia válidos." },
        { status: 400 },
      );
    }

    const names = body.names.trim();
    const academyName = body.academy_name.trim();
    if (!names || names.length > 120 || academyName.length > 120) {
      return NextResponse.json(
        { error: "Revisá el nombre, el email y la academia ingresados." },
        { status: 400 },
      );
    }

    const supabase = getSupabaseAdmin();
    const emailUpdate = await prepareUserEmailUpdate(
      supabase,
      body.email,
      currentUser.id,
    );
    if ("error" in emailUpdate) {
      return NextResponse.json(
        { error: emailUpdate.error },
        { status: emailUpdate.status },
      );
    }

    const updates: {
      names: string;
      email?: string;
      academy_name: string | null;
      updated_at: string;
    } = {
      names,
      academy_name: academyName || null,
      updated_at: new Date().toISOString(),
    };
    if (emailUpdate.email !== undefined) updates.email = emailUpdate.email;

    const { data: user, error } = await supabase
      .from("users")
      .update(updates)
      .eq("id", currentUser.id)
      .eq("is_active", true)
      .select(
        "id, email, names, academy_name, role, is_active, can_create_tournaments",
      )
      .maybeSingle();
    if (isDuplicateUserEmailError(error)) {
      return NextResponse.json(
        { error: duplicateUserEmailMessage },
        { status: 409 },
      );
    }
    if (error) throw error;
    if (!user) {
      return NextResponse.json({ error: "No autenticado." }, { status: 401 });
    }

    return NextResponse.json({
      user: {
        ...user,
        role: typeof user.role === "string" ? user.role.toUpperCase() : "",
      },
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "No se pudo actualizar el perfil.",
      },
      { status: 500 },
    );
  }
}
