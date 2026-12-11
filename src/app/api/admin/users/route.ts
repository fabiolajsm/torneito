import { NextResponse } from "next/server";
import type { ActiveAuthUser } from "@/lib/auth-user";
import { getActiveAuthUser } from "@/lib/auth-user";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import {
  duplicateUserEmailMessage,
  isDuplicateUserEmailError,
  prepareUserEmailUpdate,
} from "@/lib/user-email";

const userFields =
  "id, email, names, academy_name, role, is_active, can_create_tournaments";

async function getSuperadmin(): Promise<
  { user: ActiveAuthUser } | { response: NextResponse }
> {
  const user = await getActiveAuthUser();
  if (!user) {
    return {
      response: NextResponse.json(
        { error: "No autenticado." },
        { status: 401 },
      ),
    };
  }
  if (user.role !== "SUPERADMIN") {
    return {
      response: NextResponse.json(
        { error: "No autorizado." },
        { status: 403 },
      ),
    };
  }
  return { user };
}

export async function GET() {
  try {
    const authorization = await getSuperadmin();
    if ("response" in authorization) return authorization.response;

    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("users")
      .select(userFields)
      .order("names", { ascending: true });
    if (error) throw error;

    return NextResponse.json(
      {
        users: (data ?? []).map((user) => ({
          ...user,
          role: typeof user.role === "string" ? user.role.toUpperCase() : "",
        })),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "No se pudieron cargar los usuarios.",
      },
      { status: 500 },
    );
  }
}

export async function PATCH(request: Request) {
  try {
    const authorization = await getSuperadmin();
    if ("response" in authorization) return authorization.response;

    let body: {
      id?: unknown;
      email?: unknown;
      can_create_tournaments?: unknown;
      is_active?: unknown;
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
      typeof body.id !== "string" ||
      !body.id.trim() ||
      (body.can_create_tournaments !== undefined &&
        typeof body.can_create_tournaments !== "boolean") ||
      (body.is_active !== undefined && typeof body.is_active !== "boolean") ||
      (body.email === undefined &&
        body.can_create_tournaments === undefined &&
        body.is_active === undefined)
    ) {
      return NextResponse.json(
        { error: "Datos de usuario inválidos." },
        { status: 400 },
      );
    }

    const userId = body.id.trim();
    const supabase = getSupabaseAdmin();
    const emailUpdate = await prepareUserEmailUpdate(
      supabase,
      body.email,
      userId,
    );
    if ("error" in emailUpdate) {
      return NextResponse.json(
        { error: emailUpdate.error },
        { status: emailUpdate.status },
      );
    }

    const updates: {
      email?: string;
      can_create_tournaments?: boolean;
      is_active?: boolean;
      updated_at: string;
    } = { updated_at: new Date().toISOString() };
    if (emailUpdate.email !== undefined) {
      updates.email = emailUpdate.email;
    }
    if (typeof body.can_create_tournaments === "boolean") {
      updates.can_create_tournaments = body.can_create_tournaments;
    }
    if (typeof body.is_active === "boolean") {
      updates.is_active = body.is_active;
    }
    if (
      userId === authorization.user.id &&
      updates.is_active === false
    ) {
      return NextResponse.json(
        { error: "No podés desactivar tu propia cuenta." },
        { status: 400 },
      );
    }

    const { data: user, error } = await supabase
      .from("users")
      .update(updates)
      .eq("id", userId)
      .select(userFields)
      .maybeSingle();
    if (isDuplicateUserEmailError(error)) {
      return NextResponse.json(
        { error: duplicateUserEmailMessage },
        { status: 409 },
      );
    }
    if (error) throw error;
    if (!user) {
      return NextResponse.json(
        { error: "Usuario no encontrado." },
        { status: 404 },
      );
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
            : "No se pudo actualizar el usuario.",
      },
      { status: 500 },
    );
  }
}
