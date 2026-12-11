"use client";

import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { getSupabase } from "@/lib/supabase";
import { useI18n } from "@/lib/i18n";
import type { Sport, SportDetail } from "@/types/database";

export default function NewTournamentPage() {
  const { t } = useI18n();
  const router = useRouter();
  const [sports, setSports] = useState<(Sport & { details?: SportDetail })[]>(
    [],
  );
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState("");
  const [sportId, setSportId] = useState("");
  const [teamCount, setTeamCount] = useState(8);
  const [groups, setGroups] = useState(false);
  const [groupsCount, setGroupsCount] = useState(2);
  const [qualifiersPerGroup, setQualifiersPerGroup] = useState(2);
  const [tournamentDate, setTournamentDate] = useState("");

  useEffect(() => {
    void (async () => {
      try {
        const supabase = getSupabase();
        const { data, error: queryError } = await supabase
          .from("sports")
          .select("*, details:sport_details(*)")
          .order("name");
        if (queryError) throw queryError;
        const rows = (data ?? []) as (Sport & { details: SportDetail[] })[];
        setSports(rows.map((row) => ({ ...row, details: row.details[0] })));
        if (rows[0]) setSportId(rows[0].id);
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : String(reason));
      }
    })();
  }, []);

  useEffect(() => {
    let active = true;
    async function checkPermission() {
      try {
        const response = await fetch("/api/auth/me", { cache: "no-store" });
        if (response.status === 401) {
          router.replace("/login");
          return;
        }
        const result = (await response.json()) as {
          error?: string;
          user?: { role: string; can_create_tournaments: boolean };
        };
        if (!response.ok || !result.user) {
          throw new Error(result.error || "No se pudo validar la sesión.");
        }
        if (
          result.user.role !== "SUPERADMIN" &&
          !result.user.can_create_tournaments
        ) {
          router.replace("/profile");
        }
      } catch (reason) {
        console.error("Error al validar el permiso de creación:", reason);
        if (active) {
          setError(reason instanceof Error ? reason.message : String(reason));
        }
      }
    }
    void checkPermission();
    return () => {
      active = false;
    };
  }, [router]);

  const selectedSport = sports.find((sport) => sport.id === sportId);
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      if (!selectedSport?.details)
        throw new Error("No hay reglas configuradas para este deporte.");
      const response = await fetch("/api/tournaments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          sport_id: sportId,
          teams_count: teamCount,
          has_group_stage: groups,
          groups_count: groups ? groupsCount : 0,
          qualifiers_per_group: groups ? qualifiersPerGroup : 0,
          tournament_date: tournamentDate,
        }),
      });
      const result = (await response.json()) as {
        error?: string;
        tournament?: { id: string };
      };
      if (response.status === 401) {
        router.replace("/login");
        return;
      }
      if (response.status === 403) {
        router.replace("/profile");
        return;
      }
      if (!response.ok || !result.tournament) {
        throw new Error(result.error || "No se pudo crear el torneo.");
      }
      router.push(`/myTournaments/tournaments/${result.tournament.id}`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="page-shell narrow-page">
      <Link href="/myTournaments" className="back-link">
        <ArrowLeft size={16} />
        {t("back")}
      </Link>
      <section className="panel form-panel">
        <span className="eyebrow">{t("startOrganizing")}</span>
        <h1>{t("newTournament")}</h1>
        <p>{t("newTournamentHelp")}</p>
        <form className="stack-form" onSubmit={submit}>
          <label>
            {t("tournamentName")}
            <input
              required
              minLength={2}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </label>
          <label>
            {t("sport")}
            <select
              required
              value={sportId}
              onChange={(event) => setSportId(event.target.value)}
            >
              {sports.map((sport) => (
                <option key={sport.id} value={sport.id}>
                  {sport.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t("tournamentDate")}
            <input
              type="date"
              required
              value={tournamentDate}
              onChange={(event) => setTournamentDate(event.target.value)}
            />
          </label>
          <label>
            {t("teamQuantity")}
            <input
              type="number"
              min="2"
              max="128"
              required
              value={teamCount}
              onChange={(event) => setTeamCount(Number(event.target.value))}
            />
          </label>
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={groups}
              onChange={(event) => setGroups(event.target.checked)}
            />
            {t("includeGroupPhase")}
          </label>
          {groups && (
            <>
              <label>
                {t("groupCountLabel")}
                <input
                  name="groups_count"
                  type="number"
                  min="2"
                  max={teamCount}
                  required
                  value={groupsCount}
                  onChange={(event) =>
                    setGroupsCount(Number(event.target.value))
                  }
                />
              </label>
              <label>
                {t("qualifiersPerGroup")}
                <input
                  name="qualifiers_per_group"
                  type="number"
                  min="1"
                  max={teamCount}
                  required
                  value={qualifiersPerGroup}
                  onChange={(event) =>
                    setQualifiersPerGroup(Number(event.target.value))
                  }
                />
              </label>
            </>
          )}
          {error && <p className="form-error">{error}</p>}
          <button
            disabled={busy || !sports.length}
            className="button full-width"
            type="submit"
          >
            {busy ? t("loading") : t("createTournament")}
          </button>
        </form>
      </section>
    </main>
  );
}
