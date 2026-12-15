"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Dices,
  Plus,
  Save,
  Trash2,
  Users,
} from "lucide-react";
import SaveConfirmationDialog, {
  type SaveDialogStage,
} from "@/components/SaveConfirmationDialog";
import TeamDisplay, { teamLabel } from "@/components/TeamDisplay";
import type {
  MatchWithTeams,
  TeamWithParticipants,
  TournamentGroup,
} from "@/types/database";

type GroupEntryView = {
  group_id: string;
  team_id: string;
};

type GroupData = {
  group: TournamentGroup;
  entries: GroupEntryView[];
};

type PendingAction = "save" | "clear" | null;

type Props = {
  tournamentId: string;
  groups: TournamentGroup[];
  teams: TeamWithParticipants[];
  teamsCount: number;
  matches: MatchWithTeams[];
  busy: boolean;
  started: boolean;
  onGenerateMatches: (randomize: boolean) => Promise<void>;
  onSaved?: () => Promise<void>;
};

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  const data = (await response.json()) as T & { error?: string };
  if (!response.ok) {
    throw new Error(data.error || "No se pudo completar la operación.");
  }
  return data;
}

function groupLabel(group: TournamentGroup) {
  return group.name || `Grupo ${group.code}`;
}

function buildAssignmentsKey(items: GroupData[]) {
  return items
    .map(
      (item) =>
        `${item.group.id}:${item.entries.map((entry) => entry.team_id).join(",")}`,
    )
    .join("|");
}

function shuffled<T>(items: T[]) {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index--) {
    const other = Math.floor(Math.random() * (index + 1));
    [result[index], result[other]] = [result[other], result[index]];
  }
  return result;
}

export default function GroupMatchesSection({
  tournamentId,
  groups,
  teams,
  teamsCount,
  matches,
  busy,
  started,
  onGenerateMatches,
  onSaved,
}: Props) {
  const [groupData, setGroupData] = useState<GroupData[]>([]);
  const [savedAssignmentsKey, setSavedAssignmentsKey] = useState("");
  const [selectedTeams, setSelectedTeams] = useState<Record<string, string>>(
    {},
  );
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [pendingAction, setPendingAction] = useState<PendingAction>(null);
  const [dialog, setDialog] = useState<SaveDialogStage | null>(null);
  const [dialogMessage, setDialogMessage] = useState("");
  const [collapsedFixtures, setCollapsedFixtures] = useState<
    Record<string, boolean>
  >({});

  const loadGroups = useCallback(async () => {
    setLoading(true);
    try {
      const result = await requestJson<{ groups: GroupData[] }>(
        `/api/tournaments/${encodeURIComponent(tournamentId)}/groups`,
        { cache: "no-store" },
      );
      setGroupData(result.groups);
      setSavedAssignmentsKey(buildAssignmentsKey(result.groups));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setLoading(false);
    }
  }, [tournamentId]);

  useEffect(() => {
    void loadGroups();
  }, [loadGroups]);

  const assignedTeamIds = useMemo(
    () =>
      new Set(
        groupData.flatMap((item) => item.entries.map((entry) => entry.team_id)),
      ),
    [groupData],
  );
  const maxTeamsPerGroup = Math.ceil(teamsCount / Math.max(1, groups.length));
  const expectedAssignedTeamCount = Math.min(
    teams.length,
    groups.length * maxTeamsPerGroup,
  );
  const isAssignmentComplete =
    groupData.length === groups.length &&
    groups.length > 0 &&
    groupData.every(
      (item) =>
        item.entries.length > 0 && item.entries.length <= maxTeamsPerGroup,
    ) &&
    assignedTeamIds.size === expectedAssignedTeamCount &&
    [...assignedTeamIds].every((teamId) =>
      teams.some((team) => team.id === teamId),
    );
  const hasAnyAssignments = useMemo(
    () => groupData.some((item) => item.entries.length > 0),
    [groupData],
  );
  const currentAssignmentsKey = useMemo(
    () => buildAssignmentsKey(groupData),
    [groupData],
  );
  const hasGeneratedGroupMatches = useMemo(
    () => matches.some((match) => Boolean(match.group_id)),
    [matches],
  );
  const isRandomizeDisabled =
    started ||
    saving ||
    busy ||
    teams.length === 0 ||
    (hasAnyAssignments &&
      hasGeneratedGroupMatches &&
      currentAssignmentsKey === savedAssignmentsKey);

  function setGroupTeams(groupId: string, teamIds: string[]) {
    if (started) return;
    setGroupData((current) =>
      current.map((item) =>
        item.group.id === groupId
          ? {
              ...item,
              entries: teamIds.map((teamId) => ({
                group_id: groupId,
                team_id: teamId,
              })),
            }
          : item,
      ),
    );
  }

  function addSelectedTeam(groupId: string) {
    if (started) return;
    const teamId = selectedTeams[groupId];
    const item = groupData.find((group) => group.group.id === groupId);
    if (!teamId || !item || item.entries.length >= maxTeamsPerGroup) return;
    setGroupTeams(groupId, [
      ...item.entries.map((entry) => entry.team_id),
      teamId,
    ]);
    setSelectedTeams((current) => ({ ...current, [groupId]: "" }));
  }

  function distributeBalanced() {
    if (started) return;
    const remaining = shuffled(teams);
    const counts = groupData.map(() => 0);
    const assignments = groupData.map((item) => ({
      groupId: item.group.id,
      teamIds: [] as string[],
    }));
    for (const team of remaining) {
      const target = counts.findIndex((count) => count < maxTeamsPerGroup);
      if (target < 0) break;
      assignments[target].teamIds.push(team.id);
      counts[target]++;
    }
    for (const assignment of assignments) {
      setGroupTeams(assignment.groupId, assignment.teamIds);
    }
    setError("");
  }

  function openConfirm(action: Exclude<PendingAction, null>) {
    if (started) return;
    setError("");
    setNotice("");
    setDialogMessage("");
    setPendingAction(action);
    setDialog("confirm");
  }

  function closeDialog() {
    setDialog(null);
    setPendingAction(null);
  }

  async function executeSaveAssignments() {
    if (started) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      await requestJson(
        `/api/tournaments/${encodeURIComponent(tournamentId)}/groups`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            assignments: groupData.map((item) => ({
              group_id: item.group.id,
              team_ids: item.entries.map((entry) => entry.team_id),
            })),
          }),
        },
      );
      await loadGroups();
      await onGenerateMatches(false);
      await onSaved?.();
      setDialog("success");
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : String(reason);
      setDialogMessage(message);
      setDialog("error");
    } finally {
      setSaving(false);
    }
  }

  async function executeClearAssignments() {
    if (started) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      await requestJson(
        `/api/tournaments/${encodeURIComponent(tournamentId)}/groups`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            assignments: groupData.map((item) => ({
              group_id: item.group.id,
              team_ids: [],
            })),
          }),
        },
      );
      setSelectedTeams({});
      await loadGroups();
      await onSaved?.();
      const message =
        "Se eliminaron las asignaciones y se reiniciaron los grupos. Ya podés volver a asignar equipos.";
      setNotice(message);
      setDialogMessage(message);
      setDialog("success");
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : String(reason);
      setError(message);
      setDialogMessage(message);
      setDialog("error");
    } finally {
      setSaving(false);
    }
  }

  function handleConfirm() {
    if (pendingAction === "save") {
      void executeSaveAssignments();
    } else if (pendingAction === "clear") {
      void executeClearAssignments();
    }
  }

  async function createGroups() {
    if (started) return;
    setSaving(true);
    setError("");
    try {
      await requestJson(
        `/api/tournaments/${encodeURIComponent(tournamentId)}/groups`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({}),
        },
      );
      await loadGroups();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setSaving(false);
    }
  }

  const dialogTitle =
    dialog === "confirm"
      ? pendingAction === "clear"
        ? "¿Eliminar asignaciones?"
        : "¿Guardar asignaciones?"
      : dialog === "success"
        ? "Listo"
        : "Error";

  const dialogDescription =
    dialogMessage ||
    (dialog === "confirm"
      ? pendingAction === "clear"
        ? "Se quitarán todos los equipos de los grupos y tendrás que asignarlos nuevamente."
        : "Se guardarán las asignaciones de equipos y se generarán los partidos de cada grupo."
      : error || "Ocurrió un problema al procesar la solicitud.");

  return (
    <section className="panel admin-panel">
      <span className="eyebrow">ASIGNACIÓN DE GRUPOS</span>
      <h2>Asigna equipos a grupos</h2>
      <p>
        Cuando guardes las asignaciones, se generarán los partidos para cada
        grupo.
      </p>
      {error && <p className="notice notice-error">{error}</p>}
      {notice && <p className="notice">{notice}</p>}
      {loading ? (
        <p className="empty-inline">Cargando grupos…</p>
      ) : groupData.length === 0 ? (
        <div className="fixture-actions">
          <p className="empty-inline">Todavía no hay grupos configurados.</p>
          <button
            className="button"
            onClick={() => void createGroups()}
            disabled={started || saving || busy}
          >
            <Plus size={16} />
            Crear grupos
          </button>
        </div>
      ) : (
        <>
          <div className="fixture-actions">
            {!started && !hasGeneratedGroupMatches && (
              <>
                <button
                  className="button button-outline"
                  onClick={distributeBalanced}
                  disabled={isRandomizeDisabled}
                >
                  <Dices size={16} />
                  Distribuir en grupos al azar
                </button>
                <button
                  className="button button-outline"
                  onClick={() => openConfirm("save")}
                  disabled={saving || busy || !isAssignmentComplete}
                >
                  <Save size={16} />
                  Guardar asignaciones
                </button>
              </>
            )}
            <button
              className="button button-outline"
              onClick={() => openConfirm("clear")}
              disabled={
                saving ||
                busy ||
                started ||
                !hasAnyAssignments ||
                currentAssignmentsKey !== savedAssignmentsKey
              }
            >
              <Trash2 size={16} />
              Eliminar asignaciones
            </button>
          </div>
          <div className="group-overview-grid">
            {groupData.map(({ group, entries }) => {
            const groupMatches =
              entries.length > 0
                ? matches.filter((match) => match.group_id === group.id)
                : [];
            const isGroupLocked =
              started ||
              (entries.length > 0 &&
                currentAssignmentsKey === savedAssignmentsKey &&
                groupMatches.length > 0);
            const fixturesAreCollapsed = Boolean(
              collapsedFixtures[group.id],
            );
            const availableTeams = teams.filter(
              (team) => !assignedTeamIds.has(team.id),
            );

            return (
              <article
                className={`group-overview-card${isGroupLocked ? " is-locked" : ""}`}
                key={group.id}
              >
                <header className="group-overview-header">
                  <div className="group-overview-identity">
                    <span className="group-overview-code">{group.code}</span>
                    <div className="group-overview-title">
                      <span className="eyebrow">FASE DE GRUPOS</span>
                      <h3>{groupLabel(group)}</h3>
                    </div>
                  </div>
                  {isGroupLocked && (
                    <span className="group-complete">
                      <Check size={11} />
                      Completo
                    </span>
                  )}
                </header>

                <div className="group-overview-assigned">
                  <div className="group-assigned-heading">
                    <div>
                      <Users size={13} />
                      <span>Duplas asignadas</span>
                    </div>
                    <span className="group-assigned-count">
                      {entries.length}/{maxTeamsPerGroup}
                    </span>
                  </div>
                  {!isGroupLocked && (
                    <div className="group-add-team">
                      <select
                        aria-label={`Agregar equipo a ${groupLabel(group)}`}
                        value={selectedTeams[group.id] ?? ""}
                        onChange={(event) =>
                          setSelectedTeams((current) => ({
                            ...current,
                            [group.id]: event.target.value,
                          }))
                        }
                        disabled={started || entries.length >= maxTeamsPerGroup}
                      >
                        <option value="">Seleccionar equipo</option>
                        {availableTeams.map((team) => (
                          <option key={team.id} value={team.id}>
                            {teamLabel(team)}
                          </option>
                        ))}
                      </select>
                      <button
                        className="button button-outline"
                        onClick={() => addSelectedTeam(group.id)}
                        disabled={
                          started || !selectedTeams[group.id] || busy || saving
                        }
                        aria-label={`Agregar equipo a ${groupLabel(group)}`}
                      >
                        <Plus size={16} />
                      </button>
                    </div>
                  )}
                  <div className="group-team-list">
                    {entries.map((entry) => {
                      const team = teams.find(
                        (item) => item.id === entry.team_id,
                      );
                      return (
                        <div
                          className="group-team-row"
                          key={entry.team_id}
                        >
                          <TeamDisplay team={team ?? null} compact />
                          {!isGroupLocked && (
                            <button
                              className="group-remove-team"
                              onClick={() =>
                                setGroupTeams(
                                  group.id,
                                  entries
                                    .filter(
                                      (item) => item.team_id !== entry.team_id,
                                    )
                                    .map((item) => item.team_id),
                                )
                              }
                              disabled={busy || saving}
                              aria-label={`Quitar ${team ? teamLabel(team) : "equipo"} de ${groupLabel(group)}`}
                            >
                              Quitar
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {groupMatches.length > 0 && (
                  <section className="group-fixtures">
                    <div className="group-fixtures-heading">
                      <div>
                        <Dices size={14} />
                        <span>Partidos generados</span>
                        <span className="group-fixtures-count">
                          {groupMatches.length}
                        </span>
                      </div>
                      <button
                        type="button"
                        className="group-fixtures-toggle"
                        aria-label={`${fixturesAreCollapsed ? "Mostrar" : "Ocultar"} partidos de ${groupLabel(group)}`}
                        aria-expanded={!fixturesAreCollapsed}
                        aria-controls={`group-fixtures-${group.id}`}
                        onClick={() =>
                          setCollapsedFixtures((current) => ({
                            ...current,
                            [group.id]: !current[group.id],
                          }))
                        }
                      >
                        {fixturesAreCollapsed ? (
                          <ChevronDown size={14} aria-hidden="true" />
                        ) : (
                          <ChevronUp size={14} aria-hidden="true" />
                        )}
                      </button>
                    </div>
                    <div
                      id={`group-fixtures-${group.id}`}
                      className="group-fixtures-body"
                      hidden={fixturesAreCollapsed}
                    >
                      <div className="group-fixtures-columns">
                        <span>ENCUENTRO</span>
                        <span>TODOS CONTRA TODOS</span>
                      </div>
                      <div className="group-fixture-list">
                        {groupMatches.map((match) => (
                          <div className="group-fixture-row" key={match.id}>
                            <span className="group-fixture-team group-fixture-team-a">
                              <TeamDisplay team={match.team_a} compact />
                            </span>
                            <span className="group-fixture-vs">vs</span>
                            <span className="group-fixture-team group-fixture-team-b">
                              <TeamDisplay team={match.team_b} compact />
                            </span>
                          </div>
                        ))}
                      </div>
                      <footer className="group-fixtures-footer">
                        <span />
                        {groupMatches.every(
                          (match) => match.status === "SCHEDULED",
                        )
                          ? "Todos los partidos están por jugar"
                          : "Partidos del grupo"}
                      </footer>
                    </div>
                  </section>
                )}
              </article>
            );
          })}
          </div>
        </>
      )}

      {dialog && (
        <SaveConfirmationDialog
          open={Boolean(dialog)}
          stage={dialog}
          title={dialogTitle}
          description={dialogDescription}
          saving={saving}
          confirmLabel="Confirmar"
          cancelLabel="Cancelar"
          closeLabel="Cerrar"
          savingLabel="Guardando..."
          onCancel={closeDialog}
          onConfirm={handleConfirm}
          onClose={closeDialog}
        />
      )}
    </section>
  );
}
