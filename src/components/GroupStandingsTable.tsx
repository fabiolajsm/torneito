"use client";

import TeamDisplay from "@/components/TeamDisplay";
import { useI18n } from "@/lib/i18n";
import type { StandingRow } from "@/types/database";

export default function GroupStandingsTable({ rows }: { rows: StandingRow[] }) {
  const { t } = useI18n();
  return <div className="table-scroll"><table className="standings-table">
    <thead><tr><th>#</th><th>{t("teams")}</th><th>PTS</th><th>PF</th><th>PC</th><th>+/-</th></tr></thead>
    <tbody>{rows.map((row) => <tr key={row.id}><td>{row.current_rank ?? "—"}</td>
      <td><TeamDisplay team={row.team} /></td><td>{row.points}</td><td>{row.score_for}</td>
      <td>{row.score_against}</td><td>{row.score_diff}</td></tr>)}</tbody>
  </table></div>;
}
