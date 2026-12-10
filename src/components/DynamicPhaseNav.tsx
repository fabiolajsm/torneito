"use client";

import Link from "next/link";
import { useI18n } from "@/lib/i18n";
import type { TournamentBracket } from "@/types/database";

export default function DynamicPhaseNav({ tournamentId, hasGroupStage, brackets, active }: {
  tournamentId: string; hasGroupStage: boolean; brackets: TournamentBracket[]; active: string;
}) {
  const { t } = useI18n();
  return <nav className="phase-nav" aria-label="Fases del torneo">
    {hasGroupStage && <Link className={active === "groups" ? "selected" : ""} href={`/t/${tournamentId}?phase=groups`}>{t("groups")}</Link>}
    {brackets.map((bracket) => <Link key={bracket.id} className={active === bracket.id ? "selected" : ""}
      href={`/t/${tournamentId}?phase=${encodeURIComponent(bracket.id)}`}>{bracket.name}</Link>)}
  </nav>;
}
