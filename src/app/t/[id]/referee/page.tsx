"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { FormEvent, useEffect, useState } from "react";
import { ArrowLeft, LockKeyhole } from "lucide-react";
import { fetchMatches } from "@/lib/tournament-data";
import { useI18n } from "@/lib/i18n";
import type { MatchWithTeams } from "@/types/database";

export default function RefereePage() {
  const params = useParams<{ id: string }>();
  const { t } = useI18n();
  const [pin, setPin] = useState("");
  const [authorized, setAuthorized] = useState(false);
  const [matches, setMatches] = useState<MatchWithTeams[]>([]);
  const [selected, setSelected] = useState("");
  const [scoreA, setScoreA] = useState("0");
  const [scoreB, setScoreB] = useState("0");
  const [period, setPeriod] = useState("1");
  const [periodType, setPeriodType] = useState<"REGULAR" | "PENALTIES">("REGULAR");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!authorized) return;
    void fetchMatches(params.id).then(setMatches).catch((reason) => setStatus(String(reason)));
  }, [authorized, params.id]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true); setStatus("");
    try {
      const response = await fetch(`/api/referee/${selected}`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tournamentId: params.id, pin, periodNumber: Number(period), scoreA: Number(scoreA), scoreB: Number(scoreB), periodType }),
      });
      const result = await response.json() as { error?: string; success?: boolean };
      if (!response.ok) throw new Error(result.error ?? "No se pudo guardar el resultado.");
      setStatus("Resultado guardado.");
      const refreshed = await fetchMatches(params.id);
      setMatches(refreshed);
    } catch (reason) { setStatus(reason instanceof Error ? reason.message : String(reason)); }
    finally { setBusy(false); }
  }

  async function authorize(event: FormEvent) {
    event.preventDefault();
    const response = await fetch(`/api/referee/${matches[0]?.id ?? "verify"}`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tournamentId: params.id, pin, verifyOnly: true }),
    });
    const result = await response.json() as { error?: string; success?: boolean };
    if (!response.ok) { setStatus(result.error ?? "PIN incorrecto."); return; }
    setAuthorized(true); setStatus("");
  }

  return <main className="page-shell narrow-page referee-page">
    <Link href={`/t/${params.id}`} className="back-link"><ArrowLeft size={16} />{t("back")}</Link>
    <section className="panel referee-panel"><div className="referee-icon"><LockKeyhole size={21} /></div><span className="eyebrow">{t("referee")}</span><h1>{t("scorekeeperSheet")}</h1>
      {!authorized ? <form onSubmit={authorize} className="stack-form"><label>{t("pinLabel")}<input required value={pin} onChange={(event) => setPin(event.target.value)} inputMode="numeric" autoComplete="one-time-code" /></label><button className="button" type="submit">{t("enter")}</button></form> :
      <form onSubmit={submit} className="stack-form"><label>{t("match")}<select required value={selected} onChange={(event) => setSelected(event.target.value)}><option value="">{t("selectMatch")}</option>{matches.filter((match) => match.status === "SCHEDULED" || match.status === "LIVE").map((match) => <option key={match.id} value={match.id}>{match.round_name}: {match.team_a?.name ?? "Equipo A"} vs {match.team_b?.name ?? "Equipo B"}</option>)}</select></label>
        <label>{t("periodType")}<select value={periodType} onChange={(event) => setPeriodType(event.target.value as "REGULAR" | "PENALTIES")}><option value="REGULAR">{t("regularPeriod")}</option><option value="PENALTIES">{t("penaltyPeriod")}</option></select></label>
        <label>{t("periodNumber")}<input required type="number" min="1" value={period} onChange={(event) => setPeriod(event.target.value)} /></label>
        <div className="score-inputs"><label>{t("scoreTeamA")}<input type="number" min="0" required value={scoreA} onChange={(event) => setScoreA(event.target.value)} /></label><label>{t("scoreTeamB")}<input type="number" min="0" required value={scoreB} onChange={(event) => setScoreB(event.target.value)} /></label></div>
        <button className="button" disabled={busy || !selected} type="submit">{busy ? t("loading") : t("submit")}</button>
        <button className="button button-outline" disabled={busy || !selected} type="button" onClick={async () => {
          setBusy(true); setStatus("");
          try {
            const response = await fetch(`/api/referee/${selected}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tournamentId: params.id, pin, complete: true }) });
            const result = await response.json() as { error?: string };
            if (!response.ok) throw new Error(result.error ?? "No se pudo cerrar el partido.");
            setStatus("Partido completado; comenzó el período de revisión.");
            setMatches(await fetchMatches(params.id));
          } catch (reason) { setStatus(reason instanceof Error ? reason.message : String(reason)); }
          finally { setBusy(false); }
        }}>{t("completeMatch")}</button>
      </form>}
      {status && <p className={status.includes("guardado") ? "notice" : "notice notice-error"}>{status}</p>}
    </section>
  </main>;
}
