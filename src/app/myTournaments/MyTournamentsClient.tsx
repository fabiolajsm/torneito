"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowUpRight, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import StatusBadge from "@/components/StatusBadge";
import { getSupabase, isSupabaseConfigured } from "@/lib/supabase";
import { useI18n } from "@/lib/i18n";
import {
  formatTournamentDate,
  getTournamentStatus,
} from "@/lib/tournament-lifecycle";
import type { Tournament } from "@/types/database";

type AdminProfile = {
  id: string;
  names: string;
  email: string;
  academy_name: string | null;
  role: string;
  can_create_tournaments: boolean;
};

export default function MyTournamentsClient({
  initialUser,
}: {
  initialUser: AdminProfile;
}) {
  const { t } = useI18n();
  const router = useRouter();
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [adminProfile, setAdminProfile] = useState<AdminProfile | null>(
    initialUser,
  );
  const [error, setError] = useState("");

  useEffect(() => {
    async function load() {
      const sessionResponse = await fetch("/api/auth/me", {
        cache: "no-store",
      });
      if (!sessionResponse.ok) {
        router.replace("/login");
        return;
      }
      const { user } = (await sessionResponse.json()) as {
        user: {
          id: string;
          names: string;
          email: string;
          academy_name: string | null;
          role: string;
          can_create_tournaments: boolean;
        };
      };
      setAdminProfile(user);
      if (user.role !== "SUPERADMIN" && !user.can_create_tournaments) return;
      if (!isSupabaseConfigured()) {
        setError(t("configure"));
        return;
      }
      const supabase = getSupabase();
      let query = supabase.from("tournaments").select("*");
      if (user.role !== "SUPERADMIN") query = query.eq("user_id", user.id);
      const { data, error: queryError } = await query.order("created_at", {
        ascending: false,
      });
      if (queryError) setError(queryError.message);
      else
        setTournaments(
          ((data ?? []) as Tournament[]).map((tournament) => ({
            ...tournament,
            status: getTournamentStatus(tournament.tournament_date),
          })),
        );
    }
    void load();
  }, [router, t]);

  return (
    <main className="page-shell admin-page">
      <div className="section-heading admin-heading">
        <div>
          <span className="eyebrow">{t("yourSpace")}</span>
          <h1>{t("myTournaments")}</h1>
        </div>
        {adminProfile &&
          (adminProfile.role === "SUPERADMIN" ||
            adminProfile.can_create_tournaments) && (
            <Link href="/myTournaments/tournaments/new" className="button">
              <Plus size={17} />
              {t("newTournament")}
            </Link>
          )}
      </div>

      {adminProfile &&
        adminProfile.role !== "SUPERADMIN" &&
        !adminProfile.can_create_tournaments && (
          <p className="notice">{t("permissionRequired")}</p>
        )}

      {error && <p className="notice notice-error">{error}</p>}

      {tournaments.length ? (
        <div className="admin-tournament-list">
          {tournaments.map((tournament) => (
            <Link
              key={tournament.id}
              className="admin-tournament-row"
              href={`/myTournaments/tournaments/${tournament.id}`}
            >
              <div>
                <span className="eyebrow">
                  {formatTournamentDate(tournament.tournament_date)}
                </span>
                <h2>{tournament.name}</h2>
                <p>
                  {tournament.teams_count} equipos · {tournament.periods_count}{" "}
                  períodos
                </p>
              </div>
              <StatusBadge status={tournament.status} />
              <ArrowUpRight size={18} />
            </Link>
          ))}
        </div>
      ) : (
        !error && (
          <div className="empty-panel">
            <p>{t("noCreatedTournaments")}</p>
          </div>
        )
      )}
    </main>
  );
}
