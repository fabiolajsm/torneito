import { NextResponse } from "next/server";
import { getActiveAuthUser } from "@/lib/auth-user";

export async function GET() {
  try {
    const user = await getActiveAuthUser();
    if (!user) {
      return NextResponse.json(
        { error: "No autenticado." },
        { status: 401, headers: { "Cache-Control": "no-store" } },
      );
    }

    return NextResponse.json(
      {
        user: {
          id: user.id,
          email: user.email,
          names: user.names,
          academy_name: user.academy_name,
          role: user.role,
          is_active: user.is_active,
          can_create_tournaments: user.can_create_tournaments,
        },
      },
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
