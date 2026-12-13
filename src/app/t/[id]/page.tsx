"use client";

import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, Users, Trophy, CalendarDays } from "lucide-react";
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
  const [standings, setStandings] = useState<StandingRow[]>([]);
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
  const selectedGroup = useMemo(
    () =>
      tournament?.groups?.find((group) => group.id === phase) ??
      tournament?.groups?.[0],
    [tournament, phase],
  );
  const selectedBracket = tournament?.brackets.find(
    (bracket) => bracket.id === phase,
  );
  const selectedMatches = useMemo(
    () =>
      matches.filter((match) =>
        selectedBracket
          ? match.bracket_id === selectedBracket.id
          : match.group_id === selectedGroup?.id,
      ),
    [matches, selectedBracket, selectedGroup],
  );

  useEffect(() => {
    if (!selectedGroup || !tournament || tournament.status === "draft") {
      setStandings([]);
      return;
    }
    let active = true;
    void fetchStandings(selectedGroup.id)
      .then((rows) => {
        if (active) setStandings(rows);
      })
      .catch((reason) => {
        if (active) setError(String(reason));
      });
    return () => {
      active = false;
    };
  }, [selectedGroup, tournament]);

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
  const phaseKey =
    selectedBracket?.id ??
    (phase === "groups" ? "groups" : (selectedGroup?.id ?? "groups"));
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
          {selectedGroup && !selectedBracket && (
            <div className="content-block">
              <div className="content-heading">
                <div>
                  <span className="eyebrow">{t("groups")}</span>
                  <h2>{selectedGroup.name}</h2>
                </div>
              </div>
              <GroupStandingsTable rows={standings} />
            </div>
          )}
          <div className="content-block">
            <div className="content-heading">
              <div>
                <span className="eyebrow">
                  {selectedBracket?.name ?? selectedGroup?.name ?? t("matches")}
                </span>
                <h2>{t("matches")}</h2>
              </div>
              <span className="quiet-count">
                {selectedMatches.length} {t("matchCount")}
              </span>
            </div>
            {selectedMatches.length ? (
              <div className="match-grid">
                {selectedMatches.map((match) => (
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
