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
  const [sports, setSports] = useState<(Sport & { details?: SportDetail })[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState("");
  const [sportId, setSportId] = useState("");
  const [teamCount, setTeamCount] = useState(8);
  const [groups, setGroups] = useState(false);
  useEffect(() => {
    void (async () => {
      try {
        const supabase = getSupabase();
        const { data, error: queryError } = await supabase.from("sports").select("*, details:sport_details(*)").order("name");
        if (queryError) throw queryError;
        const rows = (data ?? []) as (Sport & { details: SportDetail[] })[];
        setSports(rows.map((row) => ({ ...row, details: row.details[0] })));
        if (rows[0]) setSportId(rows[0].id);
      } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
    })();
  }, []);
  const selectedSport = sports.find((sport) => sport.id === sportId);
  async function submit(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError("");
    try {
      const supabase = getSupabase();
      const sessionResponse = await fetch("/api/auth/me", { cache: "no-store" });
      if (!sessionResponse.ok) { router.push("/login"); return; }
      const { user } = await sessionResponse.json() as { user: { id: string } };
      if (!selectedSport?.details) throw new Error("No hay reglas configuradas para este deporte.");
      const detail = selectedSport.details;
      const { data, error: insertError } = await supabase.from("tournaments").insert({
        user_id: user.id, sport_id: sportId, name, teams_count: teamCount,
        min_players_per_team: detail.min_players_per_team, max_players_per_team: detail.max_players_per_team,
        periods_count: detail.periods_count, target_points: detail.target_points, min_point_diff: detail.min_point_diff,
        period_duration_minutes: detail.period_duration_minutes, has_group_stage: groups,
        groups_count: groups ? Math.max(2, Math.ceil(teamCount / 4)) : 0,
        qualifiers_per_group: groups ? 2 : 0, referee_pin: createRefereePin(),
        status: "draft",
      }).select("id").single();
      if (insertError) throw insertError;
      router.push(`/admin/tournaments/${data.id}`);
    } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); }
    finally { setBusy(false); }
  }

  function createRefereePin(): string {
    const value = new Uint32Array(1);
    crypto.getRandomValues(value);
    return String(value[0] % 1000000).padStart(6, "0");
  }
  return <main className="page-shell narrow-page"><Link href="/admin" className="back-link"><ArrowLeft size={16} />{t("back")}</Link>
    <section className="panel form-panel"><span className="eyebrow">{t("startOrganizing")}</span><h1>{t("newTournament")}</h1><p>{t("newTournamentHelp")}</p>
      <form className="stack-form" onSubmit={submit}><label>{t("tournamentName")}<input required minLength={2} value={name} onChange={(event) => setName(event.target.value)} /></label>
        <label>{t("sport")}<select required value={sportId} onChange={(event) => setSportId(event.target.value)}>{sports.map((sport) => <option key={sport.id} value={sport.id}>{sport.name}</option>)}</select></label>
        <label>{t("teamQuantity")}<input type="number" min="2" max="128" required value={teamCount} onChange={(event) => setTeamCount(Number(event.target.value))} /></label>
        <label className="checkbox-row"><input type="checkbox" checked={groups} onChange={(event) => setGroups(event.target.checked)} />{t("includeGroupPhase")}</label>
        {error && <p className="form-error">{error}</p>}<button disabled={busy || !sports.length} className="button full-width" type="submit">{busy ? t("loading") : t("createTournament")}</button>
      </form>
    </section>
  </main>;
}
