import { NextResponse } from "next/server";
import {
  createSessionToken,
  SESSION_COOKIE,
  sessionCookieOptions,
} from "@/lib/auth-session";
import { getSupabaseAdmin } from "@/lib/supabase-admin";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(request: Request) {
  let body: {
    names?: unknown;
    email?: unknown;
    password?: unknown;
    academy_name?: unknown;
  } | null;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 });
  }

  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 });
  }

  const names = typeof body.names === "string" ? body.names.trim() : "";
  const email =
    typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body.password === "string" ? body.password : "";
  const academyName =
    typeof body.academy_name === "string" ? body.academy_name.trim() : "";

  if (
    !names ||
    names.length > 120 ||
    !email ||
    email.length > 320 ||
    !EMAIL_PATTERN.test(email) ||
    !password.trim() ||
    password.length > 1024 ||
    (typeof body.academy_name !== "undefined" &&
      typeof body.academy_name !== "string") ||
    academyName.length > 120
  ) {
    return NextResponse.json(
      { error: "Revisá los nombres, el email y la contraseña ingresados." },
      { status: 400 },
    );
  }

  try {
    const supabase = getSupabaseAdmin();
    const { data: existingUser, error: lookupError } = await supabase
      .from("users")
      .select("id")
      .eq("email", email)
      .maybeSingle();
    if (lookupError) throw lookupError;
    if (existingUser) {
      return NextResponse.json(
        { error: "Ya existe una cuenta registrada con ese email." },
        { status: 409 },
      );
    }

    const { data: user, error: insertError } = await supabase
      .from("users")
      .insert({
        email,
        password,
        names,
        academy_name: academyName || null,
        role: "USER",
        is_active: true,
        can_create_tournaments: false,
      })
      .select(
        "id, email, names, academy_name, role, is_active, can_create_tournaments",
      )
      .single();

    if (insertError) {
      if (insertError.code === "23505") {
        return NextResponse.json(
          { error: "Ya existe una cuenta registrada con ese email." },
          { status: 409 },
        );
      }
      throw insertError;
    }
    if (!user) throw new Error("No se pudo crear el usuario.");

    const role = typeof user.role === "string" ? user.role.toUpperCase() : "";
    const token = createSessionToken({
      id: user.id,
      email: user.email,
      names: user.names,
      role,
      can_create_tournaments: false,
    });
    const response = NextResponse.json({
      user: {
        id: user.id,
        email: user.email,
        names: user.names,
        academy_name: user.academy_name,
        role,
        is_active: user.is_active,
        can_create_tournaments: false,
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
            : "No se pudo crear la cuenta.",
      },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}
