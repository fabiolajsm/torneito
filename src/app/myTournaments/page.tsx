import { redirect } from "next/navigation";
import { getAuthSession } from "@/lib/auth-session";
import MyTournamentsClient from "./MyTournamentsClient";

export default async function MyTournamentsPage() {
  const session = await getAuthSession();
  if (!session) redirect("/login");

  return (
    <MyTournamentsClient
      initialUser={{
        id: session.id,
        names: session.names,
        email: session.email,
        academy_name: null,
        role: session.role,
        can_create_tournaments: session.can_create_tournaments,
      }}
    />
  );
}
