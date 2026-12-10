import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import {
  createSessionToken,
  SESSION_COOKIE,
  sessionCookieOptions,
} from "@/lib/auth-session";
import { getSupabaseAdmin } from "@/lib/supabase-admin";

function passwordsMatch(stored: string, provided: string): boolean {
  const storedBuffer = Buffer.from(stored);
  const providedBuffer = Buffer.from(provided);
  return (
    storedBuffer.length === providedBuffer.length &&
    timingSafeEqual(storedBuffer, providedBuffer)
  );
}

export async function POST(request: Request) {
  let body: { email?: unknown; password?: unknown } | null;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 });
  }

  if (
    !body ||
    typeof body !== "object" ||
    typeof body.email !== "string" ||
    typeof body.password !== "string" ||
    !body.email.trim() ||
    !body.password ||
    body.email.length > 320 ||
    body.password.length > 1024
  ) {
    return NextResponse.json(
      { error: "Ingresá un email y una contraseña." },
      { status: 400 },
    );
  }

  try {
    const supabase = getSupabaseAdmin();
    const { data: user, error } = await supabase
      .from("users")
      .select(
        "id, email, password, names, academy_name, role, is_active, can_create_tournaments",
      )
      .eq("email", body.email.trim().toLowerCase())
      .maybeSingle();
    if (error) throw error;
    const role =
      typeof user?.role === "string" ? user.role.toUpperCase() : "";
    if (
      !user ||
      !user.is_active ||
      !passwordsMatch(user.password, body.password)
    ) {
      return NextResponse.json(
        { error: "Email o contraseña incorrectos." },
        { status: 401 },
      );
    }

    const token = createSessionToken({
      id: user.id,
      email: user.email,
      names: user.names,
      role,
      can_create_tournaments: user.can_create_tournaments === true,
    });
    const response = NextResponse.json({
      user: {
        id: user.id,
        email: user.email,
        names: user.names,
        academy_name: user.academy_name,
        role,
        can_create_tournaments: user.can_create_tournaments === true,
      },
    });
    response.cookies.set(SESSION_COOKIE, token, sessionCookieOptions());
    response.headers.set("Cache-Control", "no-store");
    return response;
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "No se pudo iniciar sesión.",
      },
      { status: 500 },
    );
  }
}
