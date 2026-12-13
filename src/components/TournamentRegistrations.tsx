"use client";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { Pencil, Plus, Save, Trash2, Users } from "lucide-react";
import SaveConfirmationDialog, {
  type SaveDialogStage,
} from "@/components/SaveConfirmationDialog";
import TeamDisplay from "@/components/TeamDisplay";
import type { TeamWithParticipants } from "@/types/database";
import { useI18n } from "@/lib/i18n";

type PersonDraft = {
  id: string;
  full_name: string;
  age: string;
  contact: string;
};

type TeamDraft = {
  id: string;
  name: string;
  participantIds: string[];
};

type TeamEditDraft = {
  teamId: string;
  name: string;
  participants: PersonDraft[];
};

type TeamAction =
  | { kind: "edit" | "delete"; teamId: string }
  | { kind: "edit-person"; personId: string }
  | null;

type TournamentRegistrationsProps = {
  tournamentId: string;
  teams: TeamWithParticipants[];
  teamsCount: number;
  minPlayersPerTeam: number;
  maxPlayersPerTeam: number;
  onSaved: () => Promise<void>;
};

function normalizePersonName(name: string): string {
  return name
    .trim()
    .replace(/\s+/g, " ")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("es");
}

async function fetchUnassignedPeople(
  tournamentId: string,
): Promise<PersonDraft[]> {
  const response = await fetch(
    `/api/tournaments/${encodeURIComponent(tournamentId)}/registrations`,
    { cache: "no-store" },
  );
  const result = (await response.json()) as {
    error?: string;
    participants?: Array<{
      id: string;
      full_name: string;
      age: number | null;
      contact: string | null;
    }>;
  };
  if (!response.ok) {
    throw new Error(result.error || "No se pudieron cargar las personas.");
  }
  return (result.participants ?? []).map((person) => ({
    id: person.id,
    full_name: person.full_name,
    age: person.age === null ? "" : String(person.age),
    contact: person.contact ?? "",
  }));
}

export default function TournamentRegistrations({
  tournamentId,
  teams,
  teamsCount,
  minPlayersPerTeam,
  maxPlayersPerTeam,
  onSaved,
}: TournamentRegistrationsProps) {
  const { t } = useI18n();
  const [people, setPeople] = useState<PersonDraft[]>([]);
  const [pendingPeople, setPendingPeople] = useState<PersonDraft[]>([]);
  const [draftTeams, setDraftTeams] = useState<TeamDraft[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [personName, setPersonName] = useState("");
  const [personAge, setPersonAge] = useState("");
  const [personContact, setPersonContact] = useState("");
  const [teamName, setTeamName] = useState("");
  const [error, setError] = useState("");
  const [savingPerson, setSavingPerson] = useState(false);
  const [loadingPeople, setLoadingPeople] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dialog, setDialog] = useState<SaveDialogStage | null>(null);
  const [dialogMessage, setDialogMessage] = useState("");
  const [personEditDraft, setPersonEditDraft] = useState<PersonDraft | null>(
    null,
  );
  const [teamEditDraft, setTeamEditDraft] = useState<TeamEditDraft | null>(
    null,
  );
  const [loadingTeamId, setLoadingTeamId] = useState<string | null>(null);
  const [teamAction, setTeamAction] = useState<TeamAction>(null);
  const nextId = useRef(0);

  useEffect(() => {
    let active = true;
    setLoadingPeople(true);
    setPeople([]);
    setPendingPeople([]);
    fetchUnassignedPeople(tournamentId)
      .then((participants) => {
        if (!active) return;
        setPeople(participants);
      })
      .catch((reason: unknown) => {
        if (active) {
          setError(reason instanceof Error ? reason.message : String(reason));
        }
      })
      .finally(() => {
        if (active) setLoadingPeople(false);
      });

    return () => {
      active = false;
    };
  }, [tournamentId]);

  const assignedIds = useMemo(
    () => new Set(draftTeams.flatMap((team) => team.participantIds)),
    [draftTeams],
  );
  const availablePeople = people.filter(
    (person) => !assignedIds.has(person.id),
  );
  const teamSlotsRemaining = teamsCount - teams.length - draftTeams.length;
  const selectedPeople = selectedIds
    .map((id) => availablePeople.find((person) => person.id === id))
    .filter((person): person is PersonDraft => Boolean(person));
  const canCreateTeam =
    selectedPeople.length >= minPlayersPerTeam &&
    selectedPeople.length <= maxPlayersPerTeam &&
    teamSlotsRemaining > 0;

  function addPerson(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fullName = personName.trim();
    const age = personAge.trim();
    if (!fullName || fullName.length > 120) {
      setError("Ingresá un nombre de hasta 120 caracteres.");
      return;
    }
    const normalizedName = normalizePersonName(fullName);
    const existingNames = [
      ...people.map((person) => person.full_name),
      ...pendingPeople.map((person) => person.full_name),
      ...teams.flatMap((team) =>
        team.participants.map((person) => person.full_name),
      ),
    ];
    if (
      existingNames.some(
        (name) => normalizePersonName(name) === normalizedName,
      )
    ) {
      setError("Ya existe una persona con ese nombre en el torneo.");
      return;
    }
    if (
      age &&
      (!Number.isInteger(Number(age)) || Number(age) < 1 || Number(age) > 150)
    ) {
      setError("La edad debe ser un número entre 1 y 150.");
      return;
    }
    if (personContact.length > 500) {
      setError("El contacto no puede superar los 500 caracteres.");
      return;
    }

    setError("");
    setPendingPeople((current) => [
      ...current,
      {
        id: `draft-person-${++nextId.current}`,
        full_name: fullName,
        age,
        contact: personContact.trim(),
      },
    ]);
    setPersonName("");
    setPersonAge("");
    setPersonContact("");
  }

  async function savePendingPeople() {
    if (!pendingPeople.length || savingPerson || saving) return;
    setSavingPerson(true);
    setError("");
    const savedPeople: PersonDraft[] = [];
    try {
      for (const person of pendingPeople) {
        const response = await fetch(
          `/api/tournaments/${encodeURIComponent(tournamentId)}/registrations/participants`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              full_name: person.full_name,
              age: person.age ? Number(person.age) : null,
              contact: person.contact || null,
            }),
          },
        );
        const result = (await response.json()) as {
          participant?: {
            id: string;
            full_name: string;
            age: number | null;
            contact: string | null;
          };
          error?: string;
        };
        if (!response.ok || !result.participant) {
          throw new Error(
            result.error || "No se pudieron guardar las personas.",
          );
        }

        const participant = result.participant;
        savedPeople.push({
          id: participant.id,
          full_name: participant.full_name,
          age: participant.age === null ? "" : String(participant.age),
          contact: participant.contact ?? "",
        });
      }

      setPeople((current) => [...current, ...savedPeople]);
      setPendingPeople([]);
      setDialogMessage(
        savedPeople.length === 1
          ? "Persona guardada en el torneo, todavía sin equipo."
          : `${savedPeople.length} personas guardadas en el torneo, todavía sin equipo.`,
      );
      setDialog("success");
    } catch (reason) {
      const savedDraftIds = new Set(
        pendingPeople
          .slice(0, savedPeople.length)
          .map((person) => person.id),
      );
      if (savedPeople.length) {
        setPeople((current) => [...current, ...savedPeople]);
        setPendingPeople((current) =>
          current.filter((person) => !savedDraftIds.has(person.id)),
        );
        setError(
          `${reason instanceof Error ? reason.message : String(reason)} Se guardaron ${savedPeople.length} persona(s); el resto sigue pendiente.`,
        );
        setDialog("error");
      } else {
        setError(reason instanceof Error ? reason.message : String(reason));
      }
    } finally {
      setSavingPerson(false);
    }
  }

  async function removePerson(personId: string) {
    setSavingPerson(true);
    setError("");
    try {
      const response = await fetch(
        `/api/tournaments/${encodeURIComponent(tournamentId)}/registrations/participants`,
        {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ participant_id: personId }),
        },
      );
      const result = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(result.error || "No se pudo quitar la persona.");
      }
      setPeople((current) =>
        current.filter((person) => person.id !== personId),
      );
      setSelectedIds((current) => current.filter((id) => id !== personId));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setSavingPerson(false);
    }
  }

  function requestPersonUpdate() {
    if (!personEditDraft || savingPerson || saving) return;
    const fullName = personEditDraft.full_name.trim();
    const age = personEditDraft.age.trim();
    const contact = personEditDraft.contact.trim();
    if (!fullName || fullName.length > 120) {
      setError("Ingresá un nombre de hasta 120 caracteres.");
      return;
    }
    if (
      age &&
      (!Number.isInteger(Number(age)) || Number(age) < 1 || Number(age) > 150)
    ) {
      setError("La edad debe ser un número entre 1 y 150.");
      return;
    }
    if (contact.length > 500) {
      setError("El contacto no puede superar los 500 caracteres.");
      return;
    }
    const normalizedName = normalizePersonName(fullName);
    const hasDuplicateName = [
      ...people
        .filter((person) => person.id !== personEditDraft.id)
        .map((person) => person.full_name),
      ...pendingPeople.map((person) => person.full_name),
      ...teams.flatMap((team) =>
        team.participants.map((person) => person.full_name),
      ),
    ].some((name) => normalizePersonName(name) === normalizedName);
    if (hasDuplicateName) {
      setError("Ya existe una persona con ese nombre en el torneo.");
      return;
    }

    setError("");
    setTeamAction({ kind: "edit-person", personId: personEditDraft.id });
    setDialogMessage("");
    setDialog("confirm");
  }

  async function savePersonUpdate() {
    if (
      dialog !== "confirm" ||
      teamAction?.kind !== "edit-person" ||
      !personEditDraft ||
      savingPerson
    ) {
      return;
    }
    setSavingPerson(true);
    setError("");
    try {
      const response = await fetch(
        `/api/tournaments/${encodeURIComponent(tournamentId)}/registrations/participants`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            participant_id: personEditDraft.id,
            full_name: personEditDraft.full_name.trim(),
            age: personEditDraft.age.trim()
              ? Number(personEditDraft.age)
              : null,
            contact: personEditDraft.contact.trim() || null,
          }),
        },
      );
      const result = (await response.json()) as {
        participant?: {
          id: string;
          full_name: string;
          age: number | null;
          contact: string | null;
        };
        error?: string;
      };
      if (!response.ok || !result.participant) {
        throw new Error(result.error || "No se pudo actualizar la persona.");
      }

      const updatedPerson: PersonDraft = {
        id: result.participant.id,
        full_name: result.participant.full_name,
        age:
          result.participant.age === null
            ? ""
            : String(result.participant.age),
        contact: result.participant.contact ?? "",
      };
      setPeople((current) =>
        current.map((person) =>
          person.id === updatedPerson.id ? updatedPerson : person,
        ),
      );
      setPersonEditDraft(null);
      setTeamAction(null);
      setDialogMessage("Los datos de la persona se actualizaron.");
      setDialog("success");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
      setDialog("error");
    } finally {
      setSavingPerson(false);
    }
  }

  function createTeam() {
    if (!canCreateTeam) return;
    setDraftTeams((current) => [
      ...current,
      {
        id: `team-${++nextId.current}`,
        name: teamName.trim(),
        participantIds: selectedPeople.map((person) => person.id),
      },
    ]);
    setSelectedIds([]);
    setTeamName("");
    setError("");
  }

  function togglePerson(personId: string) {
    setSelectedIds((current) =>
      current.includes(personId)
        ? current.filter((id) => id !== personId)
        : [...current, personId],
    );
  }

  function removeDraftTeam(teamId: string) {
    setDraftTeams((current) => current.filter((team) => team.id !== teamId));
  }

  async function beginEditTeam(teamId: string) {
    setLoadingTeamId(teamId);
    setError("");
    try {
      const response = await fetch(
        `/api/tournaments/${encodeURIComponent(tournamentId)}/teams/${encodeURIComponent(teamId)}`,
        { cache: "no-store" },
      );
      const result = (await response.json()) as {
        error?: string;
        team?: {
          name: string | null;
          participants: Array<{
            id: string;
            full_name: string;
            age: number | null;
            contact: string | null;
          }>;
        };
      };
      if (!response.ok || !result.team) {
        throw new Error(result.error || "No se pudo cargar el equipo.");
      }

      setTeamEditDraft({
        teamId,
        name: result.team.name ?? "",
        participants: result.team.participants.map((person) => ({
          id: person.id,
          full_name: person.full_name,
          age: person.age === null ? "" : String(person.age),
          contact: person.contact ?? "",
        })),
      });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setLoadingTeamId(null);
    }
  }

  function updateTeamParticipant(index: number, updates: Partial<PersonDraft>) {
    setTeamEditDraft((current) =>
      current
        ? {
            ...current,
            participants: current.participants.map((person, personIndex) =>
              personIndex === index ? { ...person, ...updates } : person,
            ),
          }
        : current,
    );
  }

  function requestTeamUpdate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!teamEditDraft || saving) return;
    setTeamAction({ kind: "edit", teamId: teamEditDraft.teamId });
    setDialogMessage("");
    setDialog("confirm");
  }

  function requestTeamDelete(teamId: string) {
    if (saving) return;
    setTeamAction({ kind: "delete", teamId });
    setDialogMessage("");
    setDialog("confirm");
  }

  async function saveTeamUpdate() {
    if (
      dialog !== "confirm" ||
      teamAction?.kind !== "edit" ||
      !teamEditDraft ||
      saving
    ) {
      return;
    }
    setSaving(true);
    try {
      const response = await fetch(
        `/api/tournaments/${encodeURIComponent(tournamentId)}/teams/${encodeURIComponent(teamEditDraft.teamId)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: teamEditDraft.name.trim() || null,
            participants: teamEditDraft.participants.map((person) => ({
              id: person.id,
              full_name: person.full_name.trim(),
              age: person.age ? Number(person.age) : null,
              contact: person.contact.trim() || null,
            })),
          }),
        },
      );
      const result = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(result.error || "No se pudo actualizar el equipo.");
      }

      setTeamEditDraft(null);
      setTeamAction(null);
      setDialogMessage("El equipo y sus participantes se actualizaron.");
      setDialog("success");
      try {
        await onSaved();
      } catch {
        setDialogMessage(
          "El equipo se actualizó, pero no se pudo actualizar la vista.",
        );
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
      setDialog("error");
    } finally {
      setSaving(false);
    }
  }

  async function deleteTeam() {
    if (dialog !== "confirm" || teamAction?.kind !== "delete" || saving) return;
    setSaving(true);
    try {
      const response = await fetch(
        `/api/tournaments/${encodeURIComponent(tournamentId)}/teams/${encodeURIComponent(teamAction.teamId)}`,
        { method: "DELETE" },
      );
      const result = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(result.error || "No se pudo eliminar el equipo.");
      }

      setTeamAction(null);
      setTeamEditDraft(null);
      setDialogMessage(
        "El equipo se eliminó y sus personas quedaron sin equipo.",
      );
      setDialog("success");
      try {
        await onSaved();
      } catch {
        setDialogMessage(
          "El equipo se eliminó, pero no se pudo actualizar la vista.",
        );
      }
      try {
        setPeople(await fetchUnassignedPeople(tournamentId));
      } catch {
        setDialogMessage(
          "El equipo se eliminó, pero no se pudo actualizar la lista de personas.",
        );
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
      setDialog("error");
    } finally {
      setSaving(false);
    }
  }

  function requestSave() {
    if (!draftTeams.length || saving) return;
    setError("");
    setTeamAction(null);
    setDialogMessage("");
    setDialog("confirm");
  }

  async function saveRegistrations() {
    if (dialog !== "confirm" || teamAction || saving || !draftTeams.length)
      return;
    setSaving(true);
    try {
      const response = await fetch(
        `/api/tournaments/${encodeURIComponent(tournamentId)}/registrations`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            teams: draftTeams.map((team) => ({
              name: team.name.trim() || null,
              participant_ids: team.participantIds,
            })),
          }),
        },
      );
      const result = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(
          result.error || "No se pudieron guardar las inscripciones.",
        );
      }

      const savedIds = new Set(
        draftTeams.flatMap((team) => team.participantIds),
      );
      setPeople((current) =>
        current.filter((person) => !savedIds.has(person.id)),
      );
      setDraftTeams([]);
      setSelectedIds([]);
      setDialogMessage("Inscripciones guardadas correctamente.");
      setDialog("success");
      try {
        await onSaved();
      } catch {
        setDialogMessage(
          "Las inscripciones se guardaron, pero no se pudo actualizar la vista.",
        );
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
      setDialog("error");
    } finally {
      setSaving(false);
    }
  }

  function closeDialog() {
    setDialog(null);
    setTeamAction(null);
  }

  return (
    <section className="panel admin-panel">
      <div className="content-heading">
        <div>
          <span className="eyebrow">INSCRIPCIONES</span>
          <h2>Equipos y duplas</h2>
        </div>
        <span className="quiet-count">
          {teams.length + draftTeams.length}/{teamsCount}
        </span>
      </div>
      <p className="empty-inline">
        Agregá varias personas y guardalas juntas. Quedarán sin equipo hasta que
        las agrupes y confirmes el guardado de las inscripciones.
      </p>
      {error && <p className="notice notice-error">{error}</p>}

      <form
        className="stack-form registration-person-form"
        onSubmit={addPerson}
      >
        <div className="participant-fields">
          <label>
            Nombre de la persona
            <input
              required
              maxLength={120}
              value={personName}
              onChange={(event) => setPersonName(event.target.value)}
            />
          </label>
          <label>
            Edad
            <input
              type="number"
              min="1"
              max="150"
              value={personAge}
              onChange={(event) => setPersonAge(event.target.value)}
            />
          </label>
          <label>
            Contacto
            <input
              maxLength={500}
              value={personContact}
              onChange={(event) => setPersonContact(event.target.value)}
            />
          </label>
        </div>
        <button
          className="button button-outline"
          type="submit"
          disabled={savingPerson || loadingPeople}
        >
          <Plus size={16} />
          Agregar persona
        </button>
      </form>

      {pendingPeople.length > 0 && (
        <div className="registration-draft-list">
          <h3>Personas pendientes de guardar</h3>
          {pendingPeople.map((person) => (
            <div className="registration-draft-team" key={person.id}>
              <div>
                <strong>{person.full_name}</strong>
                {(person.age || person.contact) && (
                  <span>
                    {[person.age ? `${person.age} años` : "", person.contact]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                )}
              </div>
              <button
                className="text-button"
                type="button"
                disabled={savingPerson}
                onClick={() =>
                  setPendingPeople((current) =>
                    current.filter((item) => item.id !== person.id),
                  )
                }
              >
                Quitar
              </button>
            </div>
          ))}
          <button
            className="button registration-save-button"
            type="button"
            onClick={() => void savePendingPeople()}
            disabled={savingPerson || saving || loadingPeople}
          >
            <Save size={16} />
            {savingPerson ? "Guardando..." : "Guardar personas"}
          </button>
        </div>
      )}

      {loadingPeople ? (
        <p className="empty-inline">Cargando personas inscriptas...</p>
      ) : availablePeople.length > 0 ? (
        <div className="registration-group-form">
          <div className="content-heading">
            <h3>Personas sin equipo</h3>
            <span className="quiet-count">{availablePeople.length}</span>
          </div>
          <div className="registration-people-list">
            {availablePeople.map((person) =>
              personEditDraft?.id === person.id ? (
                <div
                  className="registration-team-editor stack-form"
                  key={person.id}
                >
                  <h3>Editar persona sin equipo</h3>
                  <div className="participant-fields">
                    <label>
                      Nombre
                      <input
                        required
                        maxLength={120}
                        value={personEditDraft.full_name}
                        onChange={(event) =>
                          setPersonEditDraft((current) =>
                            current
                              ? { ...current, full_name: event.target.value }
                              : current,
                          )
                        }
                      />
                    </label>
                    <label>
                      Edad
                      <input
                        type="number"
                        min="1"
                        max="150"
                        value={personEditDraft.age}
                        onChange={(event) =>
                          setPersonEditDraft((current) =>
                            current
                              ? { ...current, age: event.target.value }
                              : current,
                          )
                        }
                      />
                    </label>
                    <label>
                      Contacto
                      <input
                        maxLength={500}
                        value={personEditDraft.contact}
                        onChange={(event) =>
                          setPersonEditDraft((current) =>
                            current
                              ? { ...current, contact: event.target.value }
                              : current,
                          )
                        }
                      />
                    </label>
                  </div>
                  <div className="registration-team-actions">
                    <button
                      className="button"
                      type="button"
                      disabled={savingPerson || saving}
                      onClick={requestPersonUpdate}
                    >
                      <Save size={16} />
                      Guardar cambios
                    </button>
                    <button
                      className="button button-outline"
                      type="button"
                      disabled={savingPerson || saving}
                      onClick={() => setPersonEditDraft(null)}
                    >
                      Cancelar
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
                  />
                  <label htmlFor={person.id}>
                    <strong>{person.full_name}</strong>
                    {(person.age || person.contact) && (
                      <small>
                        {[person.age ? `${person.age} años` : "", person.contact]
                          .filter(Boolean)
                          .join(" · ")}
                      </small>
                    )}
                  </label>
                  <div className="registered-team-actions">
                    <button
                      className="text-button"
                      type="button"
                      disabled={savingPerson || saving}
                      onClick={() => {
                        setError("");
                        setPersonEditDraft({ ...person });
                      }}
                    >
                      <Pencil size={15} />
                      Modificar
                    </button>
                    <button
                      className="text-button registration-delete-person"
                      type="button"
                      disabled={savingPerson || saving}
                      onClick={() => void removePerson(person.id)}
                    >
                      <Trash2 size={15} />
                      Eliminar
                    </button>
                  </div>
                </div>
              ),
            )}
          </div>
          <label className="registration-team-name">
            <span className="quiet-count">
              Nombre del equipo/dupla (opcional)
            </span>
            <input
              maxLength={120}
              value={teamName}
              onChange={(event) => setTeamName(event.target.value)}
            />
          </label>
          <p className="quiet-count">
            Mínimo de jugadores por equipo: {minPlayersPerTeam}. Máximo de
            jugadores por equipo: {maxPlayersPerTeam}.
          </p>
          <button
            className="button button-outline"
            type="button"
            onClick={createTeam}
            disabled={!canCreateTeam || savingPerson || saving}
          >
            <Users size={16} />
            Agrupar personas seleccionadas
          </button>
          {teamSlotsRemaining <= 0 && (
            <p className="notice notice-error">
              Se alcanzó el límite de equipos del torneo.
            </p>
          )}
        </div>
      ) : (
        <p className="empty-inline">No hay personas sin equipo.</p>
      )}

      {draftTeams.length > 0 && (
        <div className="registration-draft-list">
          <h3>Equipos listos para guardar</h3>
          {draftTeams.map((team, index) => {
            const participants = team.participantIds
              .map((id) => people.find((person) => person.id === id))
              .filter((person): person is PersonDraft => Boolean(person));
            return (
              <div className="registration-draft-team" key={team.id}>
                <div>
                  <strong>
                    {team.name || `Equipo/dupla ${teams.length + index + 1}`}
                  </strong>
                  <span>
                    {participants.map((person) => person.full_name).join(" / ")}
                  </span>
                </div>
                <button
                  className="text-button"
                  type="button"
                  onClick={() => removeDraftTeam(team.id)}
                >
                  Desarmar
                </button>
              </div>
            );
          })}
          <button
            className="button registration-save-button"
            type="button"
            onClick={requestSave}
            disabled={saving || savingPerson}
          >
            <Save size={16} />
            Guardar inscripciones
          </button>
        </div>
      )}

      {teams.length > 0 && (
        <div className="registered-teams admin-team-list">
          {teams.map((team, index) =>
            teamEditDraft?.teamId === team.id ? (
              <form
                className="registration-team-editor stack-form"
                key={team.id}
                onSubmit={requestTeamUpdate}
              >
                <h3>Modificar equipo {index + 1}</h3>
                <label>
                  Nombre del equipo/dupla (opcional)
                  <input
                    maxLength={120}
                    value={teamEditDraft.name}
                    onChange={(event) =>
                      setTeamEditDraft((current) =>
                        current
                          ? { ...current, name: event.target.value }
                          : current,
                      )
                    }
                  />
                </label>
                {teamEditDraft.participants.map((person, personIndex) => (
                  <div className="participant-fields" key={person.id}>
                    <label>
                      Participante {personIndex + 1}
                      <input
                        required
                        maxLength={120}
                        value={person.full_name}
                        onChange={(event) =>
                          updateTeamParticipant(personIndex, {
                            full_name: event.target.value,
                          })
                        }
                      />
                    </label>
                    <label>
                      Edad
                      <input
                        type="number"
                        min="0"
                        max="150"
                        value={person.age}
                        onChange={(event) =>
                          updateTeamParticipant(personIndex, {
                            age: event.target.value,
                          })
                        }
                      />
                    </label>
                    <label>
                      Contacto
                      <input
                        maxLength={500}
                        value={person.contact}
                        onChange={(event) =>
                          updateTeamParticipant(personIndex, {
                            contact: event.target.value,
                          })
                        }
                      />
                    </label>
                  </div>
                ))}
                <div className="registration-team-actions">
                  <button className="button" type="submit" disabled={saving}>
                    <Save size={16} />
                    Guardar cambios
                  </button>
                  <button
                    className="button button-outline"
                    type="button"
                    onClick={() => setTeamEditDraft(null)}
                    disabled={saving}
                  >
                    Cancelar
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
                    disabled={saving || loadingTeamId === team.id}
                    onClick={() => void beginEditTeam(team.id)}
                  >
                    {loadingTeamId === team.id ? "Cargando..." : "Modificar"}
                  </button>
                  <button
                    className="text-button"
                    type="button"
                    disabled={saving || loadingTeamId === team.id}
                    onClick={() => requestTeamDelete(team.id)}
                  >
                    Eliminar
                  </button>
                </div>
              </div>
            ),
          )}
        </div>
      )}

      {dialog && (
        <SaveConfirmationDialog
          open
          stage={dialog}
          title={
            dialog === "confirm"
              ? t("confirmSaveTitle")
              : t(dialog === "success" ? "saveSuccessTitle" : "saveErrorTitle")
          }
          description={
            dialog === "confirm"
              ? teamAction?.kind === "delete"
                ? "¿Querés eliminar este equipo? Sus datos de grupos y partidos pueden verse afectados."
                : teamAction?.kind === "edit"
                  ? "¿Querés guardar los cambios del equipo y sus participantes?"
                  : teamAction?.kind === "edit-person"
                    ? "¿Querés guardar los cambios de esta persona?"
                    : `¿Querés guardar ${draftTeams.length} equipo(s) y sus participantes en este torneo?`
              : dialog === "success"
                ? dialogMessage
                : error || t("saveErrorMessage")
          }
          saving={saving || savingPerson}
          confirmLabel={t("confirm")}
          cancelLabel={t("cancel")}
          closeLabel={t("ok")}
          savingLabel={t("loading")}
          onCancel={closeDialog}
          onConfirm={() => {
            if (teamAction?.kind === "edit") {
              void saveTeamUpdate();
            } else if (teamAction?.kind === "delete") {
              void deleteTeam();
            } else if (teamAction?.kind === "edit-person") {
              void savePersonUpdate();
            } else {
              void saveRegistrations();
            }
          }}
          onClose={closeDialog}
        />
      )}
    </section>
  );
}
