import "server-only";

import { getSupabaseAdmin } from "@/lib/supabase-admin";

export const duplicateUserEmailMessage =
  "Ya existe una cuenta registrada con ese email.";

type UserEmailUpdateResult =
  | { email: string | undefined }
  | { error: string; status: 400 | 409 };

export async function prepareUserEmailUpdate(
  supabase: ReturnType<typeof getSupabaseAdmin>,
  value: unknown,
  userId: string,
): Promise<UserEmailUpdateResult> {
  if (value === undefined) return { email: undefined };
  if (typeof value !== "string") {
    return { error: "Ingresá un email válido.", status: 400 };
  }

  const email = value.trim().toLowerCase();
  if (
    !email ||
    email.length > 320 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
  ) {
    return { error: "Ingresá un email válido.", status: 400 };
  }

  const { data: existingUser, error } = await supabase
    .from("users")
    .select("id")
    .eq("email", email)
    .neq("id", userId)
    .maybeSingle();
  if (error) throw error;
  if (existingUser) {
    return { error: duplicateUserEmailMessage, status: 409 };
  }

  return { email };
}

export function isDuplicateUserEmailError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "23505"
  );
}
