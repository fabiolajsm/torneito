"use client";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { ArrowLeft, Play, RotateCcw, Save, Trash2 } from "lucide-react";
import TournamentRegistrations from "@/app/myTournaments/sectionForms/TournamentRegistrations";
import TournamentPhasePrizeManager from "@/app/myTournaments/sectionForms/TournamentPhasePrizeManager";
import GroupMatchesSection from "@/app/myTournaments/sectionForms/GroupMatchesSection";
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
  const [groupAssignmentsExist, setGroupAssignmentsExist] = useState(false);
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
    const [bundle, matchRows, groupsResponse] = await Promise.all([
      fetchTournamentBundle(id),
      fetchMatches(id),
      fetch(`/api/tournaments/${encodeURIComponent(id)}/groups`, {
        cache: "no-store",
      }),
    ]);
    const groupsResult = (await groupsResponse.json()) as {
      groups?: Array<{ entries?: unknown[] }>;
      error?: string;
    };
    if (!groupsResponse.ok) {
      throw new Error(
        groupsResult.error ||
          "No se pudieron verificar las asignaciones de grupos.",
      );
    }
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
    setGroupAssignmentsExist(
      groupsResult.groups?.some((group) => (group.entries?.length ?? 0) > 0) ??
        false,
    );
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
    const hasGroupStage = groupAssignmentsExist
      ? tournament.has_group_stage
      : values.get("has_group_stage") === "on";
    const valuesGroupsCount = groupAssignmentsExist
      ? tournament.groups_count
      : Number(values.get("groups_count"));
    const savedGroupNames = normalizedGroupNames(
      tournament.groups_count,
      tournament.groups?.length
        ? tournament.groups.map((group) => group.name)
        : groupNamesForCount(tournament.groups_count),
    );
    const detailsGroupNames = normalizedGroupNames(
      valuesGroupsCount,
      groupAssignmentsExist ? savedGroupNames : groupNames,
    );
    const valuesQualifiersPerGroup = groupAssignmentsExist
      ? tournament.qualifiers_per_group
      : Number(values.get("qualifiers_per_group"));
    const valuesTeamsCount = groupAssignmentsExist
      ? tournament.teams_count
      : Number(values.get("teams_count"));
    setHasDetailsChanges(
      String(values.get("name") ?? "").trim() !== tournament.name ||
        String(values.get("tournament_date") ?? "") !==
          tournament.tournament_date ||
        valuesTeamsCount !== tournament.teams_count ||
        hasGroupStage !== tournament.has_group_stage ||
        (hasGroupStage &&
          (valuesGroupsCount !== tournament.groups_count ||
            valuesQualifiersPerGroup !== tournament.qualifiers_per_group ||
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
    groupAssignmentsExist,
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
  const tournamentIsStarted = tournament.status !== "draft";
  const canResetTournament = tournamentIsStarted || matches.length > 0;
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
              key={`${tournament.id}:${tournament.status}:${tournament.updated_at}`}
              ref={detailsFormRef}
              className="admin-form"
              onSubmit={requestDetailsSave}
              onChange={() =>
                setDetailsFormRevision((revision) => revision + 1)
              }
            >
              <label className="wide-field">
                Nombre de torneo
                <input
                  name="name"
                  required
                  defaultValue={tournament.name}
                  disabled={tournamentIsStarted}
                />
              </label>
              <label>
                Fecha del torneo
                <input
                  name="tournament_date"
                  type="date"
                  required
                  defaultValue={tournament.tournament_date}
                  disabled={tournamentIsStarted}
                />
              </label>
              <label>
                Cantidad de equipos/duplas
                <input
                  name="teams_count"
                  type="number"
                  min="2"
                  defaultValue={tournament.teams_count}
                  disabled={tournamentIsStarted || groupAssignmentsExist}
                />
              </label>
              <label className="checkbox-row wide-field">
                <input
                  name="has_group_stage"
                  type="checkbox"
                  checked={includeGroupStage}
                  disabled={tournamentIsStarted || groupAssignmentsExist}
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
                      disabled={tournamentIsStarted || groupAssignmentsExist}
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
                      disabled={tournamentIsStarted || groupAssignmentsExist}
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
                        disabled={tournamentIsStarted || groupAssignmentsExist}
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
                disabled={tournamentIsStarted || busy || !hasDetailsChanges}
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
            groupAssignmentsExist={groupAssignmentsExist}
            started={tournamentIsStarted}
            onSaved={reload}
            key={`${tournament.id}:${tournament.status}:${groupAssignmentsExist}`}
          />

          <TournamentPhasePrizeManager
            tournamentId={id}
            teamsCount={tournament.teams_count}
            brackets={tournament.brackets}
            prizes={tournament.prizes}
            started={tournamentIsStarted}
            onSaved={reload}
            key={`${tournament.id}:${tournament.status}:${tournament.updated_at}`}
          />

          <GroupMatchesSection
            tournamentId={id}
            groups={tournament.groups ?? []}
            teams={tournament.teams}
            teamsCount={tournament.teams_count}
            matches={matches}
            busy={busy}
            started={tournamentIsStarted}
            onGenerateMatches={generateMatches}
            onSaved={reload}
            key={`${tournament.id}:${tournament.status}`}
          />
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
              key={`${tournament.id}:${tournament.status}:${tournament.updated_at}`}
              ref={gameRulesFormRef}
              className="admin-form"
              onSubmit={requestGameRulesSave}
              onChange={() =>
                setGameRulesFormRevision((revision) => revision + 1)
              }
            >
              <label>
                Jugadores mín.
                <input
                  name="min_players_per_team"
                  type="number"
                  min="1"
                  defaultValue={tournament.min_players_per_team}
                  disabled={tournamentIsStarted}
                />
              </label>
              <label>
                Jugadores máx.
                <input
                  name="max_players_per_team"
                  type="number"
                  min="1"
                  defaultValue={tournament.max_players_per_team}
                  disabled={tournamentIsStarted}
                />
              </label>
              <label>
                Sets / períodos
                <input
                  name="periods_count"
                  type="number"
                  min="1"
                  defaultValue={tournament.periods_count}
                  disabled={tournamentIsStarted}
                />
              </label>
              <label>
                Puntos objetivo
                <input
                  name="target_points"
                  type="number"
                  min="1"
                  defaultValue={tournament.target_points ?? ""}
                  disabled={tournamentIsStarted}
                />
              </label>
              <label>
                Diferencia mínima de puntos
                <input
                  name="min_point_diff"
                  type="number"
                  min="1"
                  defaultValue={tournament.min_point_diff ?? ""}
                  disabled={tournamentIsStarted}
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
                    disabled={tournamentIsStarted}
                  />
                </label>
              )}
              <label>
                Horas máximas para que el árbitro modifique un partido jugado (0
                = sin límite)
                <input
                  name="grace_period_hours"
                  type="number"
                  min="0"
                  defaultValue={tournament.grace_period_hours}
                  disabled={tournamentIsStarted}
                />
              </label>
              <button
                className="button wide-field"
                disabled={tournamentIsStarted || busy || !hasGameRuleChanges}
              >
                <Save size={16} />
                Guardar cambios de reglas de juego
              </button>
            </form>
          </section>
          {(tournament.status === "draft" || canResetTournament) && (
            <section className="panel admin-panel tournament-lifecycle-panel">
              <span className="eyebrow">CICLO DEL TORNEO</span>
              <h2>Acciones del torneo</h2>
              <p>
                {tournamentIsStarted
                  ? "El torneo está iniciado. Para volver a editar su estructura, primero tendrás que resetearlo."
                  : "Iniciá el torneo cuando la configuración, los equipos y los partidos estén listos."}
              </p>
              <div className="tournament-lifecycle-actions">
                {tournament.status === "draft" && (
                  <button
                    className="button"
                    type="button"
                    disabled={busy}
                    onClick={() => requestLifecycleAction("start")}
                  >
                    <Play size={16} />
                    Iniciar torneo
                  </button>
                )}
                {canResetTournament && (
                  <button
                    className="button button-outline"
                    type="button"
                    disabled={busy}
                    onClick={() => requestLifecycleAction("reset")}
                  >
                    <RotateCcw size={16} />
                    Resetear torneo
                  </button>
                )}
              </div>
            </section>
          )}
          <section className="panel admin-panel tournament-danger-zone">
            <span className="eyebrow">ZONA DE PELIGRO</span>
            <h2>Eliminar torneo</h2>
            <p>
              Esta acción eliminará permanentemente el torneo y todos sus datos
              relacionados. No se puede deshacer.
            </p>
            <button
              className="button button-danger"
              type="button"
              disabled={busy}
              onClick={() => requestLifecycleAction("delete")}
            >
              <Trash2 size={16} />
              Eliminar torneo
            </button>
          </section>
        </aside>
      </div>

      {saveDialog && (
        <SaveConfirmationDialog
          open
          stage={saveDialog.stage}
          title={
            saveDialog.stage === "confirm"
              ? saveDialog.target === "start"
                ? "¿Iniciar el torneo?"
                : saveDialog.target === "reset"
                  ? "¿Resetear el torneo?"
                  : saveDialog.target === "delete"
                    ? "¿Eliminar permanentemente el torneo?"
                    : t("confirmSaveTitle")
              : t(
                  saveDialog.stage === "success"
                    ? "saveSuccessTitle"
                    : "saveErrorTitle",
                )
          }
          description={
            saveDialog.stage === "error"
              ? saveDialog.errorMessage || t("saveErrorMessage")
              : saveDialog.target === "start"
                ? saveDialog.stage === "success"
                  ? "El torneo se inició correctamente. La estructura quedó bloqueada y solo se pueden editar los premios."
                  : "Al iniciar se bloquearán las personas, equipos, grupos, etapas, reglas y partidos. Solo quedarán editables los premios de las etapas."
                : saveDialog.target === "reset"
                  ? saveDialog.stage === "success"
                    ? "El torneo volvió al estado borrador. Se conservaron las inscripciones, equipos, grupos, asignaciones, etapas y configuración."
                    : "Se eliminarán los partidos, sus resultados y las posiciones de los grupos. Se conservarán las personas, equipos, asignaciones, grupos, etapas, premios y configuración."
                  : saveDialog.target === "delete"
                    ? "Se eliminarán permanentemente el torneo y todos sus partidos, resultados, grupos, asignaciones, equipos, personas inscriptas, etapas y premios. Esta acción no se puede deshacer."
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
            } else if (saveDialog.target === "gameRules") {
              void saveGameRules();
            } else {
              void runLifecycleAction(saveDialog.target);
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
    if (tournamentIsStarted || !hasDetailsChanges || busy) return;
    setError("");
    setNotice("");
    setSaveDialog({ stage: "confirm", target: "details" });
  }

  function requestGameRulesSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (tournamentIsStarted || !hasGameRuleChanges || busy) return;
    setError("");
    setNotice("");
    setSaveDialog({ stage: "confirm", target: "gameRules" });
  }

  async function saveTournamentDetails() {
    const form = detailsFormRef.current;
    if (
      !hasDetailsChanges ||
      tournamentIsStarted ||
      busy ||
      !tournament ||
      saveDialog?.stage !== "confirm" ||
      saveDialog.target !== "details" ||
      !form
    ) {
      return;
    }
    setBusy(true);
    const values = new FormData(form);
    const hasGroupStage = groupAssignmentsExist
      ? tournament.has_group_stage
      : values.get("has_group_stage") === "on";
    const teamsCount = groupAssignmentsExist
      ? tournament.teams_count
      : Number(values.get("teams_count"));
    const configuredGroupsCount = groupAssignmentsExist
      ? tournament.groups_count
      : Number(values.get("groups_count"));
    const configuredQualifiersPerGroup = groupAssignmentsExist
      ? tournament.qualifiers_per_group
      : Number(values.get("qualifiers_per_group"));
    const configuredGroupNames = groupAssignmentsExist
      ? normalizedGroupNames(
          tournament.groups_count,
          tournament.groups?.map((group) => group.name) ??
            groupNamesForCount(tournament.groups_count),
        )
      : normalizedGroupNames(configuredGroupsCount, groupNames);
    try {
      await requestTournamentApi(id, "", "PATCH", {
        section: "details",
        name: String(values.get("name")).trim(),
        tournament_date: String(values.get("tournament_date")),
        teams_count: teamsCount,
        has_group_stage: hasGroupStage,
        groups_count: hasGroupStage ? configuredGroupsCount : 0,
        qualifiers_per_group: hasGroupStage ? configuredQualifiersPerGroup : 0,
        group_names: hasGroupStage ? configuredGroupNames : [],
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
      tournamentIsStarted ||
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

  function requestLifecycleAction(action: "start" | "reset" | "delete") {
    if (busy) return;
    setError("");
    setNotice("");
    setSaveDialog({ stage: "confirm", target: action });
  }

  async function runLifecycleAction(action: "start" | "reset" | "delete") {
    if (
      busy ||
      saveDialog?.stage !== "confirm" ||
      saveDialog.target !== action
    ) {
      return;
    }

    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (action === "delete") {
        await requestTournamentApi(id, "", "DELETE", {});
        router.replace("/myTournaments");
        router.refresh();
        return;
      }

      await requestTournamentApi(id, "", "POST", { action });
      await reload();
      setSaveDialog({ stage: "success", target: action });
    } catch (reason) {
      setSaveDialog({
        stage: "error",
        target: action,
        errorMessage: reason instanceof Error ? reason.message : String(reason),
      });
    } finally {
      setBusy(false);
    }
  }

  async function generateMatches(randomize: boolean) {
    if (!tournament || tournament.status !== "draft") return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await requestTournamentApi(id, "matches", "POST", { randomize });
      await reload();
      setNotice("Asignaciones guardadas y partidos generados exitosamente.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
      throw reason instanceof Error ? reason : new Error(String(reason));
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
