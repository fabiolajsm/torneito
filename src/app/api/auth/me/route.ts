import { NextResponse } from "next/server";
import { getAuthSession } from "@/lib/auth-session";
import { getSupabaseAdmin } from "@/lib/supabase-admin";

export async function GET() {
  const session = await getAuthSession();
  if (!session) {
    return NextResponse.json(
      { error: "No autenticado." },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const supabase = getSupabaseAdmin();
    const { data: user, error } = await supabase
      .from("users")
      .select("id, email, names, role, is_active")
      .eq("id", session.id)
      .maybeSingle();
    if (error) throw error;
    const role = typeof user?.role === "string" ? user.role.toUpperCase() : "";
    if (!user || !user.is_active || (role !== "ADMIN" && role !== "SUPERADMIN")) {
      return NextResponse.json(
        { error: "No autenticado." },
        { status: 401, headers: { "Cache-Control": "no-store" } },
      );
    }

    return NextResponse.json(
      { user: { id: user.id, email: user.email, names: user.names, role } },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "No se pudo validar la sesión.",
      },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}
