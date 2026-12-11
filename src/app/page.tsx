"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  ArrowUpRight,
  Menu,
  Search,
  Grid3x3,
} from "lucide-react";
import StatusBadge from "@/components/StatusBadge";
import { useI18n } from "@/lib/i18n";
import { getSupabase, isSupabaseConfigured } from "@/lib/supabase";
import { getTournamentStatus } from "@/lib/tournament-lifecycle";
import type { Sport, Tournament } from "@/types/database";

type CatalogItem = Pick<
  Tournament,
  | "id"
  | "sport_id"
  | "name"
  | "teams_count"
  | "has_group_stage"
  | "groups_count"
  | "tournament_date"
  | "status"
  | "created_at"
> & { sport: Sport };
type Filter = "active" | "finished" | "draft";

export default function HomePage() {
  const { t } = useI18n();
  const [items, setItems] = useState<CatalogItem[]>([]);
  const [filter, setFilter] = useState<Filter>("active");
  const [view, setView] = useState<"grid" | "list">("grid");
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!isSupabaseConfigured()) {
      setLoading(false);
      return;
    }
    async function load() {
      try {
        const supabase = getSupabase();
        const { data, error: queryError } = await supabase
          .from("tournaments")
          .select(
            "id,sport_id,name,teams_count,has_group_stage,groups_count,tournament_date,status,created_at,sport:sports(*)",
          )
          .order("created_at", { ascending: false });
        if (queryError) throw queryError;
        setItems(
          (data ?? []).map(
            (row) =>
              ({
                ...row,
                status: getTournamentStatus(row.tournament_date),
                sport: (Array.isArray(row.sport)
                  ? row.sport[0]
                  : row.sport) as Sport,
              }) as CatalogItem,
          ),
        );
      } catch (reason) {
        console.error("Error loading tournaments:", reason);
        setError(
          reason instanceof Error
            ? reason.message
            : "No se pudieron cargar los torneos.",
        );
      } finally {
        setLoading(false);
      }
    }
    void load();
  }, []);

  const filtered = useMemo(
    () =>
      items.filter(
        (item) =>
          item.status === filter &&
          item.name.toLowerCase().includes(search.toLowerCase()),
      ),
    [items, filter, search],
  );

  const filterOptions: { key: Filter; label: string }[] = [
    { key: "active", label: t("current") },
    { key: "finished", label: t("finished") },
    { key: "draft", label: t("upcoming") },
  ];

  return (
    <main className="page-shell home-page">
      <section className="catalog-section">
        <div className="section-heading">
          <div id="catalog-title">
            <span className="eyebrow">{t("catalogHeading")}</span>
            <h2>{t("catalogHeadingTitle")}</h2>
          </div>
          <div className="catalog-tools">
            <label className="search-field">
              <Search size={17} />
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder={t("search")}
              />
            </label>
            <div className="view-switch" aria-label="Vista">
              <button
                className={view === "grid" ? "selected" : ""}
                onClick={() => setView("grid")}
              >
                <Grid3x3 size={17} /> <span>{t("grid")}</span>
              </button>
              <button
                className={view === "list" ? "selected" : ""}
                onClick={() => setView("list")}
              >
                <Menu size={17} />
                <span>{t("list")}</span>
              </button>
            </div>
          </div>
        </div>

        <div className="catalog-filters">
          {filterOptions.map((option) => (
            <button
              key={option.key}
              className={
                filter === option.key ? "filter-chip selected" : "filter-chip"
              }
              onClick={() => setFilter(option.key)}
            >
              {option.label}
              <span>
                {items.filter((item) => item.status === option.key).length}
              </span>
            </button>
          ))}
        </div>

        {loading ? (
          <p className="empty-state">{t("loading")}</p>
        ) : filtered.length === 0 ? (
          <p className="empty-state">{t("noTournaments")}</p>
        ) : (
          <div
            className={view === "grid" ? "tournament-grid" : "tournament-list"}
          >
            {filtered.map((item, index) => (
              <Link
                className="tournament-card"
                key={item.id}
                href={`/t/${item.id}`}
              >
                <div className={`sport-art sport-art-${index % 3}`}>
                  <span className="sport-icon">
                    {item.sport?.code === "FOOTBALL" ? "⚽" : "🏐"}
                  </span>
                  <StatusBadge status={item.status} />
                  <span className="sport-art-label">
                    {item.sport?.name ?? t("sport")}
                  </span>
                </div>
                <div className="tournament-card-body">
                  {" "}
                  <div className="card-overline">
                    {item.sport?.name ?? t("sport")} <span>·</span>{" "}
                    {item.teams_count} {t("teamUnit")}
                  </div>
                  <h3>{item.name}</h3>
                  <div className="card-footer">
                    <span>
                      {item.has_group_stage
                        ? `${item.groups_count} ${t("groupCount")}`
                        : t("directElimination")}
                    </span>
                    <span className="arrow-round">
                      <ArrowUpRight size={16} />
                    </span>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}

        {error && <div className="notice notice-error">{error}</div>}
      </section>
      <footer className="site-footer">
        <span>
          {t("footer")}
          <a
            href="https://www.linkedin.com/in/fabiolajsm"
            target="_blank"
            rel="noopener noreferrer"
          >
            @fabiolajsm
          </a>
        </span>
      </footer>
    </main>
  );
}
