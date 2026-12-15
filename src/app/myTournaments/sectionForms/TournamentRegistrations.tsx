"use client";

import {
  FormEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Pencil, Plus, Save, Trash2, Users } from "lucide-react";
import SaveConfirmationDialog, {
  type SaveDialogStage,
} from "@/components/SaveConfirmationDialog";
import TeamDisplay from "@/components/TeamDisplay";
import { useI18n } from "@/lib/i18n";
import {
  formatPersonMeta,
  validatePersonFields,
  hasDuplicatePersonName,
} from "../utils";
import {
  createParticipant,
  createTeamsBatch,
  deleteParticipant,
  deleteTeam,
  fetchTeamForEdit,
  fetchUnassignedPeople,
  updateParticipant,
  updateTeam,
} from "../api";
import type {
  PersonDraft,
  TeamAction,
  TeamDraft,
  TeamEditDraft,
  TournamentRegistrationsProps,
} from "../types";

const emptyPerson = (id = ""): PersonDraft => ({
  id,
  full_name: "",
  age: "",
  contact: "",
});

export default function TournamentRegistrations({
  tournamentId,
  teams,
  teamsCount,
  minPlayersPerTeam,
  maxPlayersPerTeam,
  groupAssignmentsExist,
  started,
  onSaved,
}: TournamentRegistrationsProps) {
  const { t } = useI18n();
  const [people, setPeople] = useState<PersonDraft[]>([]);
  const [pendingPeople, setPendingPeople] = useState<PersonDraft[]>([]);
  const [draftTeams, setDraftTeams] = useState<TeamDraft[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [newPerson, setNewPerson] = useState<PersonDraft>(emptyPerson());
  const [teamName, setTeamName] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [loadingPeople, setLoadingPeople] = useState(true);
  const [dialog, setDialog] = useState<SaveDialogStage | null>(null);
  const [dialogMessage, setDialogMessage] = useState("");
  const [personEdit, setPersonEdit] = useState<PersonDraft | null>(null);
  const [teamEdit, setTeamEdit] = useState<TeamEditDraft | null>(null);
  const [loadingTeamId, setLoadingTeamId] = useState<string | null>(null);
  const [teamAction, setTeamAction] = useState<TeamAction>(null);
  const nextId = useRef(0);
  const teamStructureLocked = groupAssignmentsExist || started;

  const refreshPeople = useCallback(async () => {
    setPeople(await fetchUnassignedPeople(tournamentId));
  }, [tournamentId]);

  useEffect(() => {
    let active = true;
    setLoadingPeople(true);
    setPeople([]);
    setPendingPeople([]);
    fetchUnassignedPeople(tournamentId)
      .then((list) => active && setPeople(list))
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : String(err));
      })
      .finally(() => {
        if (active) setLoadingPeople(false);
      });
    return () => {
      active = false;
    };
  }, [tournamentId]);

  useEffect(() => {
    if (!teamStructureLocked) return;
    setSelectedIds([]);
    setTeamEdit(null);
    if (started) {
      setPersonEdit(null);
      setPendingPeople([]);
      setDraftTeams([]);
      setNewPerson(emptyPerson());
      setTeamAction(null);
      setDialog(null);
    }
    if (teamAction?.kind === "edit" || teamAction?.kind === "delete") {
      setTeamAction(null);
      setDialog(null);
    }
  }, [groupAssignmentsExist, started, teamAction, teamStructureLocked]);

  const assignedIds = useMemo(
    () => new Set(draftTeams.flatMap((team) => team.participantIds)),
    [draftTeams],
  );
  const availablePeople = useMemo(
    () => people.filter((person) => !assignedIds.has(person.id)),
    [people, assignedIds],
  );
  const teamSlotsRemaining = teamsCount - teams.length - draftTeams.length;
  const selectedPeople = useMemo(
    () =>
      selectedIds
        .map((id) => availablePeople.find((person) => person.id === id))
        .filter((person): person is PersonDraft => Boolean(person)),
    [selectedIds, availablePeople],
  );
  const canCreateTeam =
    !teamStructureLocked &&
    selectedPeople.length >= minPlayersPerTeam &&
    selectedPeople.length <= maxPlayersPerTeam &&
    teamSlotsRemaining > 0;
  const getPersonMeta = (person: PersonDraft) =>
    formatPersonMeta(
      person.age,
      person.contact,
      person.age.trim() === "1"
        ? t("registrationYear")
        : t("registrationYears"),
    );

  const dialogTitle =
    dialog === "confirm"
      ? teamAction?.kind === "delete"
        ? t("registrationDeleteTeamTitle")
        : teamAction?.kind === "dissolve-draft"
          ? t("registrationDissolveDraftTitle")
          : teamAction?.kind === "delete-person"
            ? t("registrationDeletePersonTitle")
            : teamAction?.kind === "edit"
              ? t("registrationUpdateTeamTitle")
              : teamAction?.kind === "edit-person"
                ? t("registrationUpdatePersonTitle")
                : t("registrationSaveTeamsTitle")
      : dialog === "success"
        ? t("registrationDone")
        : t("registrationError");

  const dialogDescription =
    dialogMessage ||
    (dialog === "confirm"
      ? teamAction?.kind === "delete"
        ? t("registrationDeleteTeamDescription")
        : teamAction?.kind === "dissolve-draft"
          ? t("registrationDissolveDraftDescription")
          : teamAction?.kind === "delete-person"
            ? t("registrationDeletePersonDescription")
            : teamAction?.kind === "edit"
              ? t("registrationUpdateTeamDescription")
              : teamAction?.kind === "edit-person"
                ? t("registrationUpdatePersonDescription")
                : t("registrationSaveTeamsDescription")
      : error || t("registrationUnexpectedError"));

  const handleConfirm =
    teamAction?.kind === "edit-person"
      ? savePersonUpdate
      : teamAction?.kind === "edit"
        ? saveTeamUpdate
        : teamAction?.kind === "delete"
          ? deleteTeamAction
          : teamAction?.kind === "dissolve-draft"
            ? dissolveDraftTeamAction
            : teamAction?.kind === "delete-person"
              ? deletePersonAction
              : saveRegistrations;

  return (
    <section className="panel admin-panel">
      <div className="content-heading">
        <div>
          <span className="eyebrow">{t("registrationSection")}</span>
          <h2>{t("registrationTeamsAndPairs")}</h2>
        </div>
        <span className="quiet-count">
          {teams.length + draftTeams.length}/{teamsCount}
        </span>
      </div>
      <p className="empty-inline">{t("registrationIntro")}</p>
      {error && <p className="notice notice-error">{error}</p>}

      <form
        className="stack-form registration-person-form"
        onSubmit={addPerson}
      >
        <PersonFields
          value={newPerson}
          onChange={setNewPerson}
          disabled={started}
        />
        <button
          className="button button-outline"
          type="submit"
          disabled={started || busy || loadingPeople}
        >
          <Plus size={16} />
          {t("registrationAddPerson")}
        </button>
      </form>

      {pendingPeople.length > 0 && (
        <div className="registration-draft-list">
          <h3>{t("registrationPendingPeople")}</h3>
          {pendingPeople.map((person) => (
            <div className="registration-draft-team" key={person.id}>
              <div>
                <strong>{person.full_name}</strong>
                {getPersonMeta(person) && <span>{getPersonMeta(person)}</span>}
              </div>
              <button
                className="text-button"
                type="button"
                disabled={started || busy}
                onClick={() =>
                  setPendingPeople((current) =>
                    current.filter((item) => item.id !== person.id),
                  )
                }
              >
                {t("registrationRemovePerson")}
              </button>
            </div>
          ))}
          <button
            className="button registration-save-button"
            type="button"
            onClick={() => void savePendingPeople()}
            disabled={started || busy || loadingPeople}
          >
            <Save size={16} />
            {busy ? t("saving") : t("registrationSavePeople")}
          </button>
        </div>
      )}

      {loadingPeople ? (
        <p className="empty-inline">{t("registrationLoadingPeople")}</p>
      ) : availablePeople.length > 0 ? (
        <div className="registration-group-form">
          <div className="content-heading">
            <h3>{t("registrationPeopleWithoutTeam")}</h3>
            <span className="quiet-count">{availablePeople.length}</span>
          </div>
          <div className="registration-people-list">
            {availablePeople.map((person) =>
              personEdit?.id === person.id ? (
                <div
                  className="registration-team-editor stack-form"
                  key={person.id}
                >
                  <h3>{t("registrationEditPerson")}</h3>
                  <PersonFields
                    value={personEdit}
                    onChange={setPersonEdit}
                    nameLabel={t("name")}
                    disabled={started}
                  />
                  <div className="registration-team-actions">
                    <button
                      className="button"
                      type="button"
                      disabled={started || busy}
                      onClick={requestPersonUpdate}
                    >
                      <Save size={16} />
                      {t("saveChanges")}
                    </button>
                    <button
                      className="button button-outline"
                      type="button"
                      disabled={started || busy}
                      onClick={() => setPersonEdit(null)}
                    >
                      {t("cancel")}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="registration-person" key={person.id}>
                  <input
                    id={person.id}
                    type="checkbox"
                    checked={selectedIds.includes(person.id)}
                    onChange={() => togglePerson(person.id)}
                    disabled={teamStructureLocked}
                  />
                  <label htmlFor={person.id}>
                    <strong>{person.full_name}</strong>
                    {getPersonMeta(person) && (
                      <small>{getPersonMeta(person)}</small>
                    )}
                  </label>
                  <div className="registered-team-actions">
                    <button
                      className="text-button"
                      type="button"
                      disabled={started || busy}
                      onClick={() => {
                        setError("");
                        setPersonEdit({ ...person });
                      }}
                    >
                      <Pencil size={15} />
                      {t("registrationModify")}
                    </button>
                    <button
                      className="text-button registration-delete-person"
                      type="button"
                      disabled={started || busy}
                      onClick={() =>
                        openConfirm({
                          kind: "delete-person",
                          personId: person.id,
                        })
                      }
                    >
                      <Trash2 size={15} />
                      {t("registrationDelete")}
                    </button>
                  </div>
                </div>
              ),
            )}
          </div>

          <label className="registration-team-name">
            <span className="quiet-count">
              {t("registrationTeamNameOptional")}
            </span>
            <input
              maxLength={120}
              value={teamName}
              onChange={(e) => setTeamName(e.target.value)}
              disabled={teamStructureLocked}
            />
          </label>
          <p className="quiet-count">
            {t("registrationMinMaxPlayers")
              .replace("{min}", String(minPlayersPerTeam))
              .replace("{max}", String(maxPlayersPerTeam))}
          </p>
          <button
            className="button button-outline"
            type="button"
            onClick={createTeam}
            disabled={!canCreateTeam || busy || started}
          >
            <Users size={16} />
            {t("registrationGroupSelectedPeople")}
          </button>
          {teamSlotsRemaining <= 0 && (
            <p className="notice">
              {t("registrationTeamLimitReached")}
            </p>
          )}
        </div>
      ) : (
        <p className="empty-inline">{t("registrationNoPeopleWithoutTeam")}</p>
      )}

      {draftTeams.length > 0 && (
        <div className="registration-draft-list">
          <h3>{t("registrationDraftTeamsReady")}</h3>
          {draftTeams.map((team, index) => {
            const members = team.participantIds
              .map((id) => people.find((p) => p.id === id))
              .filter((p): p is PersonDraft => Boolean(p));
            return (
              <div className="registration-draft-team" key={team.id}>
                <div>
                  <strong>
                    {team.name ||
                      t("registrationTeamPlaceholder").replace(
                        "{number}",
                        String(teams.length + index + 1),
                      )}
                  </strong>
                  <span>{members.map((p) => p.full_name).join(" / ")}</span>
                </div>
                <button
                  className="text-button"
                  type="button"
                  onClick={() =>
                    openConfirm({ kind: "dissolve-draft", teamId: team.id })
                  }
                >
                  {t("registrationDissolve")}
                </button>
              </div>
            );
          })}
          <button
            className="button registration-save-button"
            type="button"
            onClick={() => openConfirm(null)}
            disabled={busy || teamStructureLocked}
          >
            <Save size={16} />
            {t("registrationSave")}
          </button>
        </div>
      )}

      {teams.length > 0 && (
        <div className="registered-teams admin-team-list">
          {teams.map((team, index) =>
            teamEdit?.teamId === team.id && !teamStructureLocked ? (
              <form
                className="registration-team-editor stack-form"
                key={team.id}
                onSubmit={(e) => {
                  e.preventDefault();
                  openConfirm({ kind: "edit", teamId: teamEdit.teamId });
                }}
              >
                <h3>
                  {t("registrationEditTeamNumber").replace(
                    "{number}",
                    String(index + 1),
                  )}
                </h3>
                <label>
                  {t("registrationTeamNameOptional")}
                  <input
                    maxLength={120}
                    value={teamEdit.name}
                    onChange={(e) =>
                      setTeamEdit((curr) =>
                        curr ? { ...curr, name: e.target.value } : curr,
                      )
                    }
                  />
                </label>
                {teamEdit.participants.map((person, pIndex) => (
                  <PersonFields
                    key={person.id}
                    nameLabel={t("registrationParticipantNumber").replace(
                      "{number}",
                      String(pIndex + 1),
                    )}
                    value={person}
                    onChange={(nextPerson) =>
                      setTeamEdit((curr) =>
                        curr
                          ? {
                              ...curr,
                              participants: curr.participants.map(
                                (item, idx) =>
                                  idx === pIndex ? nextPerson : item,
                              ),
                            }
                          : curr,
                      )
                    }
                  />
                ))}
                <div className="registration-team-actions">
                  <button className="button" type="submit" disabled={busy}>
                    <Save size={16} />
                    {t("saveChanges")}
                  </button>
                  <button
                    className="button button-outline"
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      openConfirm({ kind: "delete", teamId: teamEdit.teamId })
                    }
                  >
                    <Trash2 size={16} />
                    {t("registrationDissolvePair")}
                  </button>
                  <button
                    className="button button-outline"
                    type="button"
                    disabled={busy}
                    onClick={() => setTeamEdit(null)}
                  >
                    {t("cancel")}
                  </button>
                </div>
              </form>
            ) : (
              <div className="registered-team" key={team.id}>
                <span className="team-number">{index + 1}</span>
                <TeamDisplay team={team} />
                <div className="registered-team-actions">
                  <button
                    className="text-button"
                    type="button"
                    disabled={
                      teamStructureLocked ||
                      busy ||
                      loadingTeamId === team.id
                    }
                    onClick={() => void beginEditTeam(team.id)}
                  >
                    <Pencil size={15} />
                    {loadingTeamId === team.id
                      ? t("loading")
                      : t("registrationModify")}
                  </button>
                  <button
                    className="text-button registration-delete-person"
                    type="button"
                    disabled={teamStructureLocked || busy}
                    onClick={() =>
                      openConfirm({ kind: "delete", teamId: team.id })
                    }
                  >
                    <Trash2 size={15} />
                    {t("registrationDelete")}
                  </button>
                </div>
              </div>
            ),
          )}
        </div>
      )}

      {dialog && (
        <SaveConfirmationDialog
          open={Boolean(dialog)}
          stage={dialog ?? "confirm"}
          title={dialogTitle}
          description={dialogDescription}
          saving={busy}
          confirmLabel={t("confirm")}
          cancelLabel={t("cancel")}
          closeLabel={t("close")}
          savingLabel={t("saving")}
          onCancel={closeDialog}
          onConfirm={handleConfirm}
          onClose={closeDialog}
        />
      )}
    </section>
  );
  function validatePerson(
    draft: PersonDraft,
    ignoreId?: string,
  ): string | null {
    const fieldError = validatePersonFields(draft, {
      invalidName: t("registrationInvalidName"),
      invalidAge: t("registrationInvalidAge"),
      contactTooLong: t("registrationContactTooLong"),
    });
    if (fieldError) return fieldError;

    const existingNames = [
      ...people.filter((p) => p.id !== ignoreId).map((p) => p.full_name),
      ...pendingPeople.map((p) => p.full_name),
      ...teams.flatMap((t) => t.participants.map((p) => p.full_name)),
    ];

    if (hasDuplicatePersonName(draft.full_name, existingNames)) {
      return t("registrationDuplicatePerson");
    }

    return null;
  }

  async function runAction(
    action: () => Promise<string>,
    { withDialog = false }: { withDialog?: boolean } = {},
  ) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const message = await action();
      if (withDialog) {
        setDialogMessage(message);
        setDialog("success");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      if (withDialog) setDialog("error");
    } finally {
      setBusy(false);
    }
  }

  function addPerson(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (started) return;
    const validationError = validatePerson(newPerson);
    if (validationError) {
      setError(validationError);
      return;
    }
    setError("");
    setPendingPeople((current) => [
      ...current,
      {
        id: `draft-person-${++nextId.current}`,
        full_name: newPerson.full_name.trim(),
        age: newPerson.age.trim(),
        contact: newPerson.contact.trim(),
      },
    ]);
    setNewPerson(emptyPerson());
  }

  async function savePendingPeople() {
    if (started || !pendingPeople.length || busy) return;
    setBusy(true);
    setError("");
    const saved: PersonDraft[] = [];
    try {
      for (const person of pendingPeople) {
        saved.push(await createParticipant(tournamentId, person));
      }
      setPeople((current) => [...current, ...saved]);
      setPendingPeople([]);
      setDialogMessage(
        saved.length === 1
          ? t("registrationPersonSavedOne")
          : t("registrationPeopleSavedCount").replace(
              "{count}",
              String(saved.length),
            ),
      );
      setDialog("success");
    } catch (err) {
      const savedIds = new Set(
        pendingPeople.slice(0, saved.length).map((p) => p.id),
      );
      if (saved.length) {
        setPeople((current) => [...current, ...saved]);
        setPendingPeople((current) =>
          current.filter((p) => !savedIds.has(p.id)),
        );
        setError(
          (saved.length === 1
            ? t("registrationPartialPeopleSaveOne")
            : t("registrationPartialPeopleSaveCount").replace(
                "{count}",
                String(saved.length),
              )
          ).replace(
            "{error}",
            err instanceof Error ? err.message : String(err),
          ),
        );
        setDialog("error");
      } else {
        setError(err instanceof Error ? err.message : String(err));
      }
    } finally {
      setBusy(false);
    }
  }

  function deletePersonAction() {
    if (
      started ||
      dialog !== "confirm" ||
      teamAction?.kind !== "delete-person"
    )
      return;
    const targetPersonId = teamAction.personId;
    void runAction(
      async () => {
        await deleteParticipant(tournamentId, targetPersonId);
        setPeople((current) =>
          current.filter((person) => person.id !== targetPersonId),
        );
        setSelectedIds((current) =>
          current.filter((id) => id !== targetPersonId),
        );
        setTeamAction(null);
        return t("registrationPersonRemoved");
      },
      { withDialog: true },
    );
  }

  function requestPersonUpdate() {
    if (started || !personEdit || busy) return;
    const validationError = validatePerson(personEdit, personEdit.id);
    if (validationError) {
      setError(validationError);
      return;
    }
    openConfirm({ kind: "edit-person", personId: personEdit.id });
  }

  function savePersonUpdate() {
    if (
      dialog !== "confirm" ||
      teamAction?.kind !== "edit-person" ||
      started ||
      !personEdit
    ) {
      return;
    }
    const targetPerson = personEdit;
    void runAction(
      async () => {
        const updated = await updateParticipant(tournamentId, targetPerson);
        setPeople((current) =>
          current.map((p) => (p.id === updated.id ? updated : p)),
        );
        setPersonEdit(null);
        setTeamAction(null);
        return t("registrationPersonUpdated");
      },
      { withDialog: true },
    );
  }

  function togglePerson(personId: string) {
    if (teamStructureLocked) return;
    setSelectedIds((current) =>
      current.includes(personId)
        ? current.filter((id) => id !== personId)
        : [...current, personId],
    );
  }

  function createTeam() {
    if (!canCreateTeam || teamStructureLocked) return;
    setDraftTeams((current) => [
      ...current,
      {
        id: `team-${++nextId.current}`,
        name: teamName.trim(),
        participantIds: selectedPeople.map((p) => p.id),
      },
    ]);
    setSelectedIds([]);
    setTeamName("");
    setError("");
  }

  async function beginEditTeam(teamId: string) {
    if (teamStructureLocked) return;
    setLoadingTeamId(teamId);
    setError("");
    try {
      const draft = await fetchTeamForEdit(tournamentId, teamId);
      setTeamEdit({ teamId, ...draft });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoadingTeamId(null);
    }
  }

  function saveTeamUpdate() {
    if (
      teamStructureLocked ||
      dialog !== "confirm" ||
      teamAction?.kind !== "edit" ||
      !teamEdit
    )
      return;
    const targetTeam = teamEdit;
    void runAction(
      async () => {
        await updateTeam(tournamentId, targetTeam.teamId, {
          name: targetTeam.name.trim() || null,
          participants: targetTeam.participants,
        });
        setTeamEdit(null);
        setTeamAction(null);
        await onSaved();
        return t("registrationTeamUpdated");
      },
      { withDialog: true },
    );
  }

  function deleteTeamAction() {
    if (
      teamStructureLocked ||
      dialog !== "confirm" ||
      teamAction?.kind !== "delete"
    )
      return;
    const targetTeamId = teamAction.teamId;
    void runAction(
      async () => {
        await deleteTeam(tournamentId, targetTeamId);
        await Promise.all([onSaved(), refreshPeople()]);
        setTeamAction(null);
        setTeamEdit(null);
        return t("registrationTeamRemoved");
      },
      { withDialog: true },
    );
  }

  function dissolveDraftTeamAction() {
    if (dialog !== "confirm" || teamAction?.kind !== "dissolve-draft") {
      return;
    }
    const targetTeamId = teamAction.teamId;
    void runAction(
      async () => {
        setDraftTeams((current) =>
          current.filter((team) => team.id !== targetTeamId),
        );
        setTeamAction(null);
        return t("registrationDraftTeamRemoved");
      },
      { withDialog: true },
    );
  }

  function saveRegistrations() {
    if (
      teamStructureLocked ||
      dialog !== "confirm" ||
      teamAction ||
      !draftTeams.length
    )
      return;
    void runAction(
      async () => {
        await createTeamsBatch(
          tournamentId,
          draftTeams.map((team) => ({
            name: team.name.trim() || null,
            participant_ids: team.participantIds,
          })),
        );
        const savedIds = new Set(draftTeams.flatMap((t) => t.participantIds));
        setPeople((current) => current.filter((p) => !savedIds.has(p.id)));
        setDraftTeams([]);
        setSelectedIds([]);
        await onSaved();
        return t("registrationSaved");
      },
      { withDialog: true },
    );
  }

  function openConfirm(action: TeamAction) {
    setError("");
    setTeamAction(action);
    setDialogMessage("");
    setDialog("confirm");
  }

  function closeDialog() {
    setDialog(null);
    setTeamAction(null);
  }
}

function PersonFields({
  value,
  onChange,
  nameLabel,
  required = true,
  disabled = false,
}: {
  value: PersonDraft;
  onChange: (next: PersonDraft) => void;
  nameLabel?: string;
  required?: boolean;
  disabled?: boolean;
}) {
  const { t } = useI18n();

  return (
    <div className="participant-fields">
      <label>
        {nameLabel ?? t("registrationPersonName")}
        <input
          required={required}
          maxLength={120}
          disabled={disabled}
          value={value.full_name}
          onChange={(e) => onChange({ ...value, full_name: e.target.value })}
        />
      </label>
      <label>
        {t("registrationAgeOptional")}
        <input
          type="number"
          min="1"
          max="150"
          disabled={disabled}
          value={value.age}
          onChange={(e) => onChange({ ...value, age: e.target.value })}
        />
      </label>
      <label>
        {t("registrationContactOptional")}
        <input
          maxLength={500}
          disabled={disabled}
          value={value.contact}
          onChange={(e) => onChange({ ...value, contact: e.target.value })}
        />
      </label>
    </div>
  );
}
