"use client";

import { translateStatus, useI18n } from "@/lib/i18n";
import type { MatchStatus, TournamentStatus } from "@/types/database";

export default function StatusBadge({ status }: { status: TournamentStatus | MatchStatus }) {
  const { t } = useI18n();
  return <span className={`status-badge status-${status.toLowerCase()}`}>{translateStatus(status, t)}</span>;
}
