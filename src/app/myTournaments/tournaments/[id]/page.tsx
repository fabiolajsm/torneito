"use client";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { ArrowLeft, Dices, Plus, Save, Users } from "lucide-react";
import TournamentRegistrations from "@/app/myTournaments/sectionForms/TournamentRegistrations";
import TournamentPhasePrizeManager from "@/app/myTournaments/sectionForms/TournamentPhasePrizeManager";
import TeamDisplay from "@/components/TeamDisplay";
import { fetchMatches, fetchTournamentBundle } from "@/lib/tournament-data";
import { getSupabase } from "@/lib/supabase";
import { useRouter } from "next/navigation";
import type { MatchWithTeams, TournamentOverview } from "@/types/database";
import { useI18n } from "@/lib/i18n";
import { requestTournamentApi } from "../../api";
import { TournamentSaveDialog } from "../../types";
import SaveConfirmationDialog from "@/components/SaveConfirmationDialog";

function groupCode(index: number) {
  let value = index + 1;
  let code = "";
  while (value > 0) {
    value--;
    code = String.fromCharCode(65 + (value % 26)) + code;
    value = Math.floor(value / 26);
  }
  return code;
}

function groupNamesForCount(count: number, names: string[] = []) {
  const safeCount = Number.isFinite(count) ? Math.max(0, Math.floor(count)) : 0;
  return Array.from(
    { length: safeCount },
    (_, index) => names[index] ?? `Grupo ${groupCode(index)}`,
  );
}

function normalizedGroupNames(count: number, names: string[]) {
  return groupNamesForCount(
    count,
    names.map((name, index) => name.trim() || `Grupo ${groupCode(index)}`),
  );
}

export default function TournamentAdminDetailPage() {
  const { t } = useI18n();
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [tournament, setTournament] = useState<TournamentOverview | null>(null);
  const [matches, setMatches] = useState<MatchWithTeams[]>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [refereePin, setRefereePin] = useState("");
  const [includeGroupStage, setIncludeGroupStage] = useState(false);
  const [groupsCount, setGroupsCount] = useState(2);
  const [groupNames, setGroupNames] = useState<string[]>([]);
  const [qualifiersPerGroup, setQualifiersPerGroup] = useState(2);
  const [hasDetailsChanges, setHasDetailsChanges] = useState(false);
  const [hasGameRuleChanges, setHasGameRuleChanges] = useState(false);
  const [detailsFormRevision, setDetailsFormRevision] = useState(0);
  const [gameRulesFormRevision, setGameRulesFormRevision] = useState(0);
  const [saveDialog, setSaveDialog] = useState<TournamentSaveDialog | null>(
    null,
  );
  const [prizeBracket, setPrizeBracket] = useState("");
  const detailsFormRef = useRef<HTMLFormElement>(null);
  const gameRulesFormRef = useRef<HTMLFormElement>(null);

  const reload = useCallback(async () => {
    const supabase = getSupabase();
    const sessionResponse = await fetch("/api/auth/me", { cache: "no-store" });
    if (!sessionResponse.ok) {
      router.replace("/login");
      throw new Error("Iniciá sesión para administrar este torneo.");
    }
    const { user } = (await sessionResponse.json()) as {
      user: { id: string; role: "ADMIN" | "SUPERADMIN" };
    };
    const [bundle, matchRows] = await Promise.all([
      fetchTournamentBundle(id),
      fetchMatches(id),
    ]);
    if (bundle.user_id !== user.id && user.role !== "SUPERADMIN")
      throw new Error("No tienes permiso para administrar este torneo.");
    const { data: pinData, error: pinError } = await supabase
      .from("tournaments")
      .select("referee_pin")
      .eq("id", id)
      .single();
    if (pinError) throw pinError;
    setRefereePin(pinData.referee_pin);
    setTournament(bundle);
    setIncludeGroupStage(bundle.has_group_stage);
    const nextGroupsCount =
      bundle.groups_count || Math.max(2, Math.ceil(bundle.teams_count / 4));
    setGroupsCount(nextGroupsCount);
    const savedGroupNames = (bundle.groups ?? []).map((group) => group.name);
    setGroupNames((current) =>
      groupNamesForCount(
        nextGroupsCount,
        savedGroupNames.length ? savedGroupNames : current,
      ),
    );
    setQualifiersPerGroup(bundle.qualifiers_per_group || 2);
    setMatches(matchRows);
    setPrizeBracket((current) => current || bundle.brackets[0]?.id || "");
  }, [id, router]);

  useEffect(() => {
    void reload().catch((reason) =>
      setError(reason instanceof Error ? reason.message : String(reason)),
    );
  }, [reload]);

  useEffect(() => {
    const form = detailsFormRef.current;
    if (!tournament || !form) return;
    const values = new FormData(form);
    const hasGroupStage = values.get("has_group_stage") === "on";
    const savedGroupNames = normalizedGroupNames(
      tournament.groups_count,
      tournament.groups?.length
        ? tournament.groups.map((group) => group.name)
        : groupNamesForCount(tournament.groups_count),
    );
    const detailsGroupNames = normalizedGroupNames(
      Number(values.get("groups_count")),
      groupNames,
    );
    setHasDetailsChanges(
      String(values.get("name") ?? "").trim() !== tournament.name ||
        String(values.get("tournament_date") ?? "") !==
          tournament.tournament_date ||
        Number(values.get("teams_count")) !== tournament.teams_count ||
        hasGroupStage !== tournament.has_group_stage ||
        (hasGroupStage &&
          (Number(values.get("groups_count")) !== tournament.groups_count ||
            Number(values.get("qualifiers_per_group")) !==
              tournament.qualifiers_per_group ||
            detailsGroupNames.some(
              (name, index) => name !== savedGroupNames[index],
            ) ||
            detailsGroupNames.length !== savedGroupNames.length)),
    );
  }, [
    detailsFormRevision,
    groupNames,
    groupsCount,
    includeGroupStage,
    qualifiersPerGroup,
    tournament,
  ]);

  useEffect(() => {
    const form = gameRulesFormRef.current;
    if (!tournament || !form) return;
    const values = new FormData(form);
    const optionalNumber = (name: string) => {
      const value = values.get(name);
      return value === null || value === "" ? null : Number(value);
    };
    setHasGameRuleChanges(
      Number(values.get("grace_period_hours")) !==
        tournament.grace_period_hours ||
        Number(values.get("min_players_per_team")) !==
          tournament.min_players_per_team ||
        Number(values.get("max_players_per_team")) !==
          tournament.max_players_per_team ||
        Number(values.get("periods_count")) !== tournament.periods_count ||
        optionalNumber("target_points") !== tournament.target_points ||
        optionalNumber("min_point_diff") !== tournament.min_point_diff ||
        optionalNumber("period_duration_minutes") !==
          tournament.period_duration_minutes,
    );
  }, [gameRulesFormRevision, tournament]);

  if (!tournament)
    return (
      <main className="page-shell narrow-page">
        <Link href="/myTournaments" className="back-link">
          <ArrowLeft size={16} />
          {t("back")}
        </Link>
        <p className={error ? "notice notice-error" : "empty-state"}>
          {error || t("loading")}
        </p>
      </main>
    );
  return (
    <main className="page-shell admin-page">
      <Link href="/myTournaments" className="back-link">
        <ArrowLeft size={16} />
        {t("back")}
      </Link>
      <div className="section-heading admin-heading">
        <div>
          <span className="eyebrow">ADMINISTRACIÓN</span>
          <h1>{tournament.name}</h1>
        </div>
        <Link className="button button-outline" href={`/t/${id}`}>
          Ver página pública
        </Link>
      </div>
      <div className="admin-layout">
        <div className="admin-main-column">
          <section className="panel admin-panel">
            <span className="eyebrow">CONFIGURACIÓN</span>
            <h2>Datos del torneo</h2>
            <form
              ref={detailsFormRef}
              className="admin-form"
              onSubmit={requestDetailsSave}
              onChange={() =>
                setDetailsFormRevision((revision) => revision + 1)
              }
            >
              <label className="wide-field">
                Nombre de torneo
                <input name="name" required defaultValue={tournament.name} />
              </label>
              <label>
                Fecha del torneo
                <input
                  name="tournament_date"
                  type="date"
                  required
                  defaultValue={tournament.tournament_date}
                />
              </label>
              <label>
                Cantidad de equipos/duplas
                <input
                  name="teams_count"
                  type="number"
                  min="2"
                  defaultValue={tournament.teams_count}
                />
              </label>
              <label className="checkbox-row wide-field">
                <input
                  name="has_group_stage"
                  type="checkbox"
                  checked={includeGroupStage}
                  onChange={(event) =>
                    setIncludeGroupStage(event.target.checked)
                  }
                />
                Incluir fase de grupos
              </label>
              {includeGroupStage && (
                <>
                  <label>
                    Grupos
                    <input
                      name="groups_count"
                      type="number"
                      min="2"
                      max={tournament.teams_count}
                      required
                      value={groupsCount}
                      onChange={(event) => {
                        const nextCount = event.currentTarget.valueAsNumber;
                        if (Number.isFinite(nextCount)) {
                          setGroupsCount(nextCount);
                          setGroupNames((current) =>
                            groupNamesForCount(nextCount, current),
                          );
                        }
                      }}
                    />
                  </label>
                  <label>
                    Clasifican por grupo
                    <input
                      name="qualifiers_per_group"
                      type="number"
                      min="1"
                      max={tournament.teams_count}
                      required
                      value={qualifiersPerGroup}
                      onChange={(event) =>
                        setQualifiersPerGroup(Number(event.target.value))
                      }
                    />
                  </label>
                  {groupNames.map((name, index) => (
                    <label key={index}>
                      Nombre del grupo {groupCode(index)}
                      <input
                        name="group_names"
                        type="text"
                        value={name}
                        onChange={(event) =>
                          setGroupNames((current) =>
                            current.map((groupName, currentIndex) =>
                              currentIndex === index
                                ? event.target.value
                                : groupName,
                            ),
                          )
                        }
                      />
                    </label>
                  ))}
                </>
              )}
              <button
                className="button wide-field"
                disabled={busy || !hasDetailsChanges}
              >
                <Save size={16} />
                Guardar cambios
              </button>
            </form>
          </section>

          <TournamentRegistrations
            tournamentId={id}
            teams={tournament.teams}
            teamsCount={tournament.teams_count}
            minPlayersPerTeam={tournament.min_players_per_team}
            maxPlayersPerTeam={tournament.max_players_per_team}
            onSaved={reload}
          />

          <TournamentPhasePrizeManager
            tournamentId={id}
            teamsCount={tournament.teams_count}
            brackets={tournament.brackets}
            prizes={tournament.prizes}
            onSaved={reload}
          />

          <section className="panel admin-panel">
            <span className="eyebrow">FIXTURE</span>
            <h2>Fases y cruces</h2>
            {tournament.has_group_stage && (
              <div className="fixture-actions">
                <button
                  className="button button-outline"
                  onClick={createGroupsAndAssign}
                  disabled={busy || Boolean(tournament.groups?.length)}
                >
                  <Users size={16} />
                  Crear grupos y asignar equipos
                </button>
              </div>
            )}
            <div className="fixture-actions">
              <button
                className="button button-outline"
                onClick={() => generateMatches(false)}
                disabled={busy}
              >
                <Plus size={16} />
                Generar partidos
              </button>
              <button
                className="button"
                onClick={() => generateMatches(true)}
                disabled={busy}
              >
                <Dices size={16} />
                Sortear cruces
              </button>
            </div>
            <div className="admin-match-list">
              {matches.map((match) => (
                <div className="admin-match-row" key={match.id}>
                  <span className="eyebrow">{match.round_name}</span>
                  {match.status === "SCHEDULED" ? (
                    <div className="match-edit-selects">
                      <select
                        aria-label="Equipo A"
                        value={match.team_a_id ?? ""}
                        onChange={(event) =>
                          void changeMatch(
                            match.id,
                            "team_a_id",
                            event.target.value,
                          )
                        }
                      >
                        <option value="">Equipo A</option>
                        {tournament.teams.map((team) => (
                          <option key={team.id} value={team.id}>
                            {team.name ||
                              team.participants
                                .map((p) => p.full_name)
                                .join(" / ")}
                          </option>
                        ))}
                      </select>
                      <span>vs</span>
                      <select
                        aria-label="Equipo B"
                        value={match.team_b_id ?? ""}
                        onChange={(event) =>
                          void changeMatch(
                            match.id,
                            "team_b_id",
                            event.target.value,
                          )
                        }
                      >
                        <option value="">Equipo B</option>
                        {tournament.teams.map((team) => (
                          <option key={team.id} value={team.id}>
                            {team.name ||
                              team.participants
                                .map((p) => p.full_name)
                                .join(" / ")}
                          </option>
                        ))}
                      </select>
                    </div>
                  ) : (
                    <div className="match-edit-selects">
                      <TeamDisplay team={match.team_a} />
                      <span>vs</span>
                      <TeamDisplay team={match.team_b} />
                    </div>
                  )}
                </div>
              ))}
            </div>
          </section>
        </div>
        <aside className="admin-side-column">
          <section className="panel admin-panel">
            <span className="eyebrow">{t("referee")}</span>
            <h2>{t("refereePin")}</h2>
            <p className="pin-code">{refereePin || "------"}</p>
            <p className="empty-inline">{t("refereePinDescription")}</p>
          </section>

          <section className="panel admin-panel">
            <span className="eyebrow">CONFIGURACIÓN</span>
            <h2>Reglas del juego</h2>
            <form
              ref={gameRulesFormRef}
              className="admin-form"
              onSubmit={requestGameRulesSave}
              onChange={() =>
                setGameRulesFormRevision((revision) => revision + 1)
              }
            >
              <label>
                Horas máximas para que el árbitro modifique un partido jugado (0
                = sin límite)
                <input
                  name="grace_period_hours"
                  type="number"
                  min="0"
                  defaultValue={tournament.grace_period_hours}
                />
              </label>
              <label>
                Jugadores mín.
                <input
                  name="min_players_per_team"
                  type="number"
                  min="1"
                  defaultValue={tournament.min_players_per_team}
                />
              </label>
              <label>
                Jugadores máx.
                <input
                  name="max_players_per_team"
                  type="number"
                  min="1"
                  defaultValue={tournament.max_players_per_team}
                />
              </label>
              <label>
                Sets / períodos
                <input
                  name="periods_count"
                  type="number"
                  min="1"
                  defaultValue={tournament.periods_count}
                />
              </label>
              <label>
                Puntos objetivo
                <input
                  name="target_points"
                  type="number"
                  min="1"
                  defaultValue={tournament.target_points ?? ""}
                />
              </label>
              <label>
                Diferencia mínima de puntos
                <input
                  name="min_point_diff"
                  type="number"
                  min="1"
                  defaultValue={tournament.min_point_diff ?? ""}
                />
              </label>
              {tournament.sport?.name === "Fútbol" && (
                <label>
                  Minutos por período
                  <input
                    name="period_duration_minutes"
                    type="number"
                    min="1"
                    defaultValue={tournament.period_duration_minutes ?? ""}
                  />
                </label>
              )}
              <button
                className="button wide-field"
                disabled={busy || !hasGameRuleChanges}
              >
                <Save size={16} />
                Guardar cambios de reglas de juego
              </button>
            </form>
          </section>
        </aside>
      </div>
      {saveDialog && (
        <SaveConfirmationDialog
          open
          stage={saveDialog.stage}
          title={
            saveDialog.stage === "confirm"
              ? t("confirmSaveTitle")
              : t(
                  saveDialog.stage === "success"
                    ? "saveSuccessTitle"
                    : "saveErrorTitle",
                )
          }
          description={
            saveDialog.stage === "error"
              ? saveDialog.errorMessage || t("saveErrorMessage")
              : t(
                  saveDialog.target === "details"
                    ? saveDialog.stage === "success"
                      ? "tournamentDetailsSaved"
                      : "confirmTournamentDetails"
                    : saveDialog.stage === "success"
                      ? "gameRulesSaved"
                      : "confirmGameRules",
                )
          }
          saving={busy}
          confirmLabel={t("confirm")}
          cancelLabel={t("cancel")}
          closeLabel={t("ok")}
          savingLabel={t("loading")}
          onCancel={closeSaveDialog}
          onClose={closeSaveDialog}
          onConfirm={() => {
            if (saveDialog.target === "details") {
              void saveTournamentDetails();
            } else {
              void saveGameRules();
            }
          }}
        />
      )}
      {!saveDialog && (error || notice) && (
        <SaveConfirmationDialog
          open
          stage={error ? "error" : "success"}
          title={t(error ? "saveErrorTitle" : "saveSuccessTitle")}
          description={error || notice}
          saving={false}
          confirmLabel={t("confirm")}
          cancelLabel={t("cancel")}
          closeLabel={t("ok")}
          savingLabel={t("loading")}
          onCancel={closeMessageDialog}
          onClose={closeMessageDialog}
          onConfirm={closeMessageDialog}
        />
      )}
    </main>
  );

  function closeSaveDialog() {
    setSaveDialog(null);
  }

  function closeMessageDialog() {
    setError("");
    setNotice("");
  }

  function requestDetailsSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!hasDetailsChanges || busy) return;
    setError("");
    setNotice("");
    setSaveDialog({ stage: "confirm", target: "details" });
  }

  function requestGameRulesSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!hasGameRuleChanges || busy) return;
    setError("");
    setNotice("");
    setSaveDialog({ stage: "confirm", target: "gameRules" });
  }

  async function saveTournamentDetails() {
    const form = detailsFormRef.current;
    if (
      !hasDetailsChanges ||
      busy ||
      saveDialog?.stage !== "confirm" ||
      saveDialog.target !== "details" ||
      !form
    ) {
      return;
    }
    setBusy(true);
    const values = new FormData(form);
    const hasGroupStage = values.get("has_group_stage") === "on";
    try {
      await requestTournamentApi(id, "", "PATCH", {
        section: "details",
        name: String(values.get("name")).trim(),
        tournament_date: String(values.get("tournament_date")),
        teams_count: Number(values.get("teams_count")),
        has_group_stage: hasGroupStage,
        groups_count: hasGroupStage ? Number(values.get("groups_count")) : 0,
        qualifiers_per_group: hasGroupStage
          ? Number(values.get("qualifiers_per_group"))
          : 0,
        group_names: hasGroupStage
          ? normalizedGroupNames(
              Number(values.get("groups_count")),
              groupNames,
            )
          : [],
      });
      await reload();
      setSaveDialog({ stage: "success", target: "details" });
    } catch (reason) {
      setSaveDialog({
        stage: "error",
        target: "details",
        errorMessage: reason instanceof Error ? reason.message : String(reason),
      });
    } finally {
      setBusy(false);
    }
  }

  async function saveGameRules() {
    const form = gameRulesFormRef.current;
    if (
      !hasGameRuleChanges ||
      busy ||
      saveDialog?.stage !== "confirm" ||
      saveDialog.target !== "gameRules" ||
      !form
    ) {
      return;
    }
    setBusy(true);
    const values = new FormData(form);
    try {
      await requestTournamentApi(id, "", "PATCH", {
        section: "gameRules",
        min_players_per_team: Number(values.get("min_players_per_team")),
        max_players_per_team: Number(values.get("max_players_per_team")),
        periods_count: Number(values.get("periods_count")),
        target_points: values.get("target_points")
          ? Number(values.get("target_points"))
          : null,
        min_point_diff: values.get("min_point_diff")
          ? Number(values.get("min_point_diff"))
          : null,
        period_duration_minutes: values.get("period_duration_minutes")
          ? Number(values.get("period_duration_minutes"))
          : null,
        grace_period_hours: Number(values.get("grace_period_hours")),
      });
      await reload();
      setSaveDialog({ stage: "success", target: "gameRules" });
    } catch (reason) {
      setSaveDialog({
        stage: "error",
        target: "gameRules",
        errorMessage: reason instanceof Error ? reason.message : String(reason),
      });
    } finally {
      setBusy(false);
    }
  }

  async function createGroupsAndAssign() {
    if (!tournament || !tournament.has_group_stage) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (tournament.groups_count < 1)
        throw new Error(
          "Configura al menos un grupo antes de asignar equipos.",
        );
      if (tournament.groups?.length)
        throw new Error(
          "Ya existen grupos. Para evitar perder resultados no se reemplazan automáticamente.",
        );
      await requestTournamentApi(id, "groups", "POST", {
        group_names: normalizedGroupNames(
          tournament.groups_count,
          groupNames,
        ),
      });
      await reload();
      setNotice("Grupos y asignaciones creados.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
    }
  }

  async function generateMatches(randomize: boolean) {
    if (!tournament) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await requestTournamentApi(id, "matches", "POST", { randomize });
      await reload();
      setNotice(randomize ? "Cruces sorteados." : "Partidos generados.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
    }
  }

  async function changeMatch(
    matchId: string,
    side: "team_a_id" | "team_b_id",
    teamId: string,
  ) {
    try {
      await requestTournamentApi(
        id,
        `matches/${encodeURIComponent(matchId)}`,
        "PATCH",
        { side, team_id: teamId || null },
      );
      await reload();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    }
  }
}
