"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowLeft, MapPin } from "lucide-react";
import StatusBadge from "@/components/StatusBadge";
import TeamDisplay from "@/components/TeamDisplay";
import { useI18n } from "@/lib/i18n";
import { fetchMatches } from "@/lib/tournament-data";
import type { MatchWithTeams } from "@/types/database";

export default function MatchDetailPage() {
  const params = useParams<{ id: string; matchId: string }>();
  const { t } = useI18n();
  const [match, setMatch] = useState<MatchWithTeams | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    void fetchMatches(params.id).then((matches) => setMatch(matches.find((item) => item.id === params.matchId) ?? null))
      .catch((reason) => setError(String(reason)));
  }, [params.id, params.matchId]);
  return <main className="page-shell narrow-page">
    <Link href={`/t/${params.id}`} className="back-link"><ArrowLeft size={16} />{t("back")}</Link>
    {!match ? <p className={error ? "notice notice-error" : "empty-state"}>{error || t("loading")}</p> :
      <section className="match-detail panel"><div className="match-card-top"><span className="eyebrow">{match.round_name}</span><StatusBadge status={match.status} /></div>
        <h1>Detalle del partido</h1>{match.court_label && <p className="match-meta"><MapPin size={15} />{match.court_label}</p>}
        <div className="scoreboard"><div><TeamDisplay team={match.team_a} /><strong>{match.periods_won_a}</strong></div><span className="versus">VS</span><div><TeamDisplay team={match.team_b} /><strong>{match.periods_won_b}</strong></div></div>
        <div className="period-results">{match.periods?.map((period) => <div key={period.id}><span>{period.period_type === "PENALTIES" ? "Penales" : `Período ${period.period_number}`}</span><b>{period.score_a} — {period.score_b}</b></div>)}</div>
        {match.penalty_score_a !== null && <p className="penalty-summary">Penales: {match.penalty_score_a} — {match.penalty_score_b}</p>}
      </section>}
  </main>;
}
