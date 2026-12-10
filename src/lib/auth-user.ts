import "server-only";

import { getAuthSession } from "@/lib/auth-session";
import { getSupabaseAdmin } from "@/lib/supabase-admin";

export interface ActiveAuthUser {
  id: string;
  email: string;
  names: string;
  academy_name: string | null;
  role: string;
  is_active: boolean;
  can_create_tournaments: boolean;
}

export async function getActiveAuthUser(): Promise<ActiveAuthUser | null> {
  const session = await getAuthSession();
  if (!session) return null;

  const supabase = getSupabaseAdmin();
  const { data: user, error } = await supabase
    .from("users")
    .select(
      "id, email, names, academy_name, role, is_active, can_create_tournaments",
    )
    .eq("id", session.id)
    .maybeSingle();
  if (error) throw error;
  if (!user || !user.is_active) return null;

  return {
    ...user,
    role: typeof user.role === "string" ? user.role.toUpperCase() : "",
    can_create_tournaments: user.can_create_tournaments === true,
  };
}
