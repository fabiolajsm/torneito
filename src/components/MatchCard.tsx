"use client";

import Link from "next/link";
import { Clock3, MapPin } from "lucide-react";
import StatusBadge from "@/components/StatusBadge";
import TeamDisplay from "@/components/TeamDisplay";
import { useI18n } from "@/lib/i18n";
import type { MatchWithTeams } from "@/types/database";

export default function MatchCard({ match, tournamentId }: { match: MatchWithTeams; tournamentId: string }) {
  const { t } = useI18n();
  return <Link className="match-card" href={`/t/${tournamentId}/matches/${match.id}`}>
    <div className="match-card-top"><span className="eyebrow">{match.round_name}</span><StatusBadge status={match.status} /></div>
    <div className="match-sides">
      <div><TeamDisplay team={match.team_a} /><strong>{match.periods_won_a}</strong></div>
      <div><TeamDisplay team={match.team_b} /><strong>{match.periods_won_b}</strong></div>
    </div>
    <div className="match-meta">
      {match.court_label && <span><MapPin size={14} />{match.court_label}</span>}
      <span><Clock3 size={14} />{match.status === "SCHEDULED" ? t("scheduled") : match.round_name}</span>
    </div>
  </Link>;
}
