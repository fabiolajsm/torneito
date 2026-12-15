"use client";

import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  Users,
  Trophy,
  CalendarDays,
  ChevronDown,
} from "lucide-react";
import DynamicPhaseNav from "@/components/DynamicPhaseNav";
import GroupStandingsTable from "@/components/GroupStandingsTable";
import MatchCard from "@/components/MatchCard";
import StatusBadge from "@/components/StatusBadge";
import TeamDisplay from "@/components/TeamDisplay";
import { useI18n } from "@/lib/i18n";
import { formatTournamentDate } from "@/lib/tournament-lifecycle";
import {
  fetchMatches,
  fetchStandings,
  fetchTournamentBundle,
} from "@/lib/tournament-data";
import { isSupabaseConfigured } from "@/lib/supabase";
import type {
  MatchWithTeams,
  StandingRow,
  TournamentOverview,
} from "@/types/database";

export default function TournamentPage() {
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const tournamentId = params.id;
  const requestedPhase = searchParams.get("phase") ?? "groups";
  const { t } = useI18n();
  const [tournament, setTournament] = useState<TournamentOverview | null>(null);
  const [matches, setMatches] = useState<MatchWithTeams[]>([]);
  const [standingsByGroup, setStandingsByGroup] = useState<
    Record<string, StandingRow[]>
  >({});
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});
  const [error, setError] = useState("");

  useEffect(() => {
    if (!isSupabaseConfigured()) {
      setError(t("configure"));
      return;
    }
    let active = true;
    async function load() {
      try {
        const bundle = await fetchTournamentBundle(tournamentId);
        const matchRows =
          bundle.status === "draft" ? [] : await fetchMatches(tournamentId);
        if (active) {
          setTournament(bundle);
          setMatches(matchRows);
          setOpenGroups((prev) => {
            if (Object.keys(prev).length > 0) return prev;
            const initial: Record<string, boolean> = {};
            for (const group of bundle.groups ?? []) {
              initial[group.id] = true;
            }
            return initial;
          });
        }
      } catch (reason) {
        if (active)
          setError(
            reason instanceof Error && reason.message === "NOT_FOUND"
              ? t("tournamentNotFound")
              : String(reason),
          );
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [tournamentId, t]);

  const phase =
    tournament && requestedPhase === "groups" && !tournament.has_group_stage
      ? (tournament.brackets[0]?.id ?? "groups")
      : requestedPhase;
  const selectedBracket = tournament?.brackets.find(
    (bracket) => bracket.id === phase,
  );
  const visibleGroups = useMemo(() => {
    const allGroups = tournament?.groups ?? [];
    if (selectedBracket) return [];
    if (phase === "groups") return allGroups;
    const specificGroup = allGroups.find((group) => group.id === phase);
    return specificGroup ? [specificGroup] : allGroups;
  }, [tournament, phase, selectedBracket]);

  const bracketMatches = useMemo(
    () =>
      selectedBracket
        ? matches.filter((match) => match.bracket_id === selectedBracket.id)
        : [],
    [matches, selectedBracket],
  );

  useEffect(() => {
    if (!tournament || tournament.status === "draft" || !visibleGroups.length) {
      setStandingsByGroup({});
      return;
    }
    let active = true;
    void Promise.all(
      visibleGroups.map(async (group) => ({
        groupId: group.id,
        rows: await fetchStandings(group.id),
      })),
    )
      .then((results) => {
        if (!active) return;
        const map: Record<string, StandingRow[]> = {};
        for (const item of results) {
          map[item.groupId] = item.rows;
        }
        setStandingsByGroup(map);
      })
      .catch((reason) => {
        if (active) setError(String(reason));
      });
    return () => {
      active = false;
    };
  }, [visibleGroups, tournament]);

  function toggleGroup(groupId: string) {
    setOpenGroups((current) => ({
      ...current,
      [groupId]: !current[groupId],
    }));
  }

  if (!tournament)
    return (
      <main className="page-shell narrow-page">
        <Link href="/" className="back-link">
          <ArrowLeft size={16} />
          {t("back")}
        </Link>
        <p className={error ? "notice notice-error" : "empty-state"}>
          {error || t("loading")}
        </p>
      </main>
    );
  const draft = tournament.status === "draft";
  const phaseKey = selectedBracket?.id ?? "groups";
  const prizeGroups = tournament.brackets.map((bracket) => ({
    ...bracket,
    prizes: tournament.prizes
      .filter((prize) => prize.bracket_id === bracket.id)
      .sort((first, second) => first.rank_position - second.rank_position),
  }));
  const unassignedPrizes = tournament.prizes
    .filter(
      (prize) =>
        !tournament.brackets.some((bracket) => bracket.id === prize.bracket_id),
    )
    .sort((first, second) => first.rank_position - second.rank_position);

  return (
    <main className="page-shell detail-page">
      <Link href="/" className="back-link">
        <ArrowLeft size={16} />
        {t("back")}
      </Link>
      <section className="tournament-cover">
        <div className="cover-top">
          <span className="eyebrow">{tournament.sport.name}</span>
          <StatusBadge status={tournament.status} />
        </div>
        <h1>{tournament.name}</h1>
        <div className="cover-facts">
          <span>
            <Users size={16} />
            {tournament.teams_count} {t("teamUnit")}
          </span>
          <span>
            <CalendarDays size={16} />
            {formatTournamentDate(tournament.tournament_date)}
          </span>
        </div>
        <div className="referee-link">
          <Link
            className="button button-outline"
            href={`/t/${tournament.id}/referee`}
          >
            Entrá como árbitro
          </Link>
        </div>
      </section>
      {draft ? (
        <div className="draft-callout">
          <span className="draft-sparkle">✳</span>
          <div>
            <strong>{t("upcomingHeadline")}</strong>
            <p>{t("upcomingBody")}</p>
          </div>
        </div>
      ) : (
        <DynamicPhaseNav
          tournamentId={tournament.id}
          hasGroupStage={tournament.has_group_stage}
          brackets={tournament.brackets}
          active={phaseKey}
        />
      )}
      {!draft && (
        <section className="phase-content">
          {selectedBracket ? (
            <div className="content-block">
              <div className="content-heading">
                <div>
                  <span className="eyebrow">{selectedBracket.name}</span>
                  <h2>{t("matches")}</h2>
                </div>
                <span className="quiet-count">
                  {bracketMatches.length} {t("matchCount")}
                </span>
              </div>
              {bracketMatches.length ? (
                <div className="match-grid">
                  {bracketMatches.map((match) => (
                    <MatchCard
                      key={match.id}
                      match={match}
                      tournamentId={tournament.id}
                    />
                  ))}
                </div>
              ) : (
                <p className="empty-inline">{t("noMatches")}</p>
              )}
            </div>
          ) : (
            visibleGroups.map((group) => {
              const isOpen = openGroups[group.id] ?? true;
              const groupStandings = standingsByGroup[group.id] ?? [];
              const groupMatches = matches.filter(
                (match) => match.group_id === group.id,
              );

              return (
                <div className="content-block" key={group.id}>
                  <button
                    type="button"
                    className="content-heading"
                    onClick={() => toggleGroup(group.id)}
                    aria-expanded={isOpen}
                    style={{
                      width: "100%",
                      background: "none",
                      border: "none",
                      padding: 0,
                      textAlign: "left",
                      cursor: "pointer",
                    }}
                  >
                    <div>
                      <span className="eyebrow">{t("groups")}</span>
                      <h2>{group.name || `Grupo ${group.code}`}</h2>
                    </div>
                    <span
                      className="quiet-count"
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "0.35rem",
                      }}
                    >
                      {groupMatches.length} {t("matchCount")}
                      <ChevronDown
                        size={18}
                        style={{
                          transform: isOpen ? "rotate(180deg)" : "rotate(0deg)",
                          transition: "transform 0.2s ease",
                        }}
                      />
                    </span>
                  </button>

                  {isOpen && (
                    <>
                      <GroupStandingsTable rows={groupStandings} />
                      <div style={{ marginTop: "1rem" }}>
                        <div className="content-heading">
                          <span className="eyebrow">{t("matches")}</span>
                        </div>
                        {groupMatches.length ? (
                          <div className="match-grid">
                            {groupMatches.map((match) => (
                              <MatchCard
                                key={match.id}
                                match={match}
                                tournamentId={tournament.id}
                              />
                            ))}
                          </div>
                        ) : (
                          <p className="empty-inline">{t("noMatches")}</p>
                        )}
                      </div>
                    </>
                  )}
                </div>
              );
            })
          )}
        </section>
      )}
      {draft && (
        <section className="draft-content">
          <div className="content-block">
            <div className="content-heading">
              <div>
                <span className="eyebrow">{t("teams")}</span>
                <h2>{t("registrations")}</h2>
              </div>
              <span className="quiet-count">
                {tournament.teams.length} / {tournament.teams_count}
              </span>
            </div>
            {tournament.teams.length ? (
              <div className="registered-teams">
                {tournament.teams.map((team, index) => (
                  <div className="registered-team" key={team.id}>
                    <span className="team-number">
                      {String(index + 1).padStart(2, "0")}
                    </span>
                    <TeamDisplay team={team} />
                  </div>
                ))}
              </div>
            ) : (
              <p className="empty-inline">{t("noRegistrations")}</p>
            )}
          </div>
        </section>
      )}
      <section className="info-columns">
        <div className="content-block">
          <span className="eyebrow">{t("rules")}</span>
          <h2>{t("rulesFormat")}</h2>
          <dl className="rules-list">
            <div>
              <dt>{t("formatLabel")}</dt>
              <dd>
                {tournament.has_group_stage
                  ? `${tournament.groups_count} ${t("groupCount")} · ${tournament.qualifiers_per_group} ${t("qualifiers")}`
                  : t("directElimination")}
              </dd>
            </div>
            <div>
              <dt>{t("playersPerTeam")}</dt>
              <dd>
                {tournament.min_players_per_team}
                {tournament.max_players_per_team !==
                tournament.min_players_per_team
                  ? `–${tournament.max_players_per_team}`
                  : ""}
              </dd>
            </div>
            <div>
              <dt>{t("periodsPerMatch")}</dt>
              <dd>{tournament.periods_count}</dd>
            </div>
            {tournament.target_points && (
              <div>
                <dt>{t("targetPoints")}</dt>
                <dd>
                  {tournament.target_points} ({t("minDifference")}{" "}
                  {tournament.min_point_diff})
                </dd>
              </div>
            )}
            {tournament.period_duration_minutes && (
              <div>
                <dt>{t("duration")}</dt>
                <dd>{tournament.period_duration_minutes} min</dd>
              </div>
            )}
          </dl>
        </div>
        <div className="content-block">
          <span className="eyebrow">{t("prizes")}</span>
          <h2>Premios</h2>
          {tournament.prizes.length ? (
            <div className="prize-phase-list">
              {prizeGroups.map((group) => (
                <section className="prize-phase-group" key={group.id}>
                  <h3>{group.name}:</h3>
                  {group.prizes.length ? (
                    <div className="prize-list">
                      {group.prizes.map((prize) => (
                        <div className="prize-item" key={prize.id}>
                          <span className="prize-medal">
                            <Trophy size={17} />
                          </span>
                          <div>
                            <strong>
                              Puesto {prize.rank_position}: {prize.title}
                            </strong>
                            {prize.description && <p>{prize.description}</p>}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="empty-inline">Sin premios definidos.</p>
                  )}
                </section>
              ))}
              {unassignedPrizes.length > 0 && (
                <section className="prize-phase-group">
                  <h3>Sin fase:</h3>
                  <div className="prize-list">
                    {unassignedPrizes.map((prize) => (
                      <div className="prize-item" key={prize.id}>
                        <span className="prize-medal">
                          <Trophy size={17} />
                        </span>
                        <div>
                          <strong>
                            Puesto {prize.rank_position}: {prize.title}
                          </strong>
                          {prize.description && <p>{prize.description}</p>}
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </div>
          ) : (
            <p className="empty-inline">{t("prizesSoon")}</p>
          )}
        </div>
      </section>
    </main>
  );
}
