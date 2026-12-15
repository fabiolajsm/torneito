"use client";

import { FormEvent, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Plus, Save, X } from "lucide-react";
import SaveConfirmationDialog, {
  type SaveDialogStage,
} from "@/components/SaveConfirmationDialog";
import { useI18n } from "@/lib/i18n";
import type { Prize, TournamentBracket } from "@/types/database";

type AwardDraft = {
  id: string;
  prizeId: string | null;
  title: string;
  description: string;
  rankPosition: number;
};

type PhaseDraft = {
  id: string;
  bracketId: string | null;
  title: string;
  qualifiersCount: number;
  awards: AwardDraft[];
};

type TournamentPhasePrizeManagerProps = {
  tournamentId: string;
  teamsCount: number;
  brackets: TournamentBracket[];
  prizes: Prize[];
  started: boolean;
  onSaved: () => Promise<void>;
};

type ApiResult = {
  bracket?: TournamentBracket;
  prize?: Prize;
  error?: string;
};

function createPhaseDrafts(
  brackets: TournamentBracket[],
  prizes: Prize[],
): PhaseDraft[] {
  if (brackets.length === 0) {
    return [
      {
        id: "draft-default-semifinales",
        bracketId: null,
        title: "Semifinales",
        qualifiersCount: 4,
        awards: [],
      },
      {
        id: "draft-default-finales",
        bracketId: null,
        title: "Finales",
        qualifiersCount: 2,
        awards: [],
      },
    ];
  }

  return [...brackets]
    .sort(
      (left, right) =>
        left.order_index - right.order_index || left.id.localeCompare(right.id),
    )
    .map((bracket) => {
      const bracketPrizes = prizes.filter(
        (prize) => prize.bracket_id === bracket.id,
      );
      const awards = bracketPrizes.map((prize) => ({
        id: `prize-${prize.id}`,
        prizeId: prize.id,
        title: prize.title,
        description: prize.description ?? "",
        rankPosition: prize.rank_position,
      }));
      return {
        id: `bracket-${bracket.id}`,
        bracketId: bracket.id,
        title: bracket.name,
        qualifiersCount: bracket.qualifiers_count,
        awards,
      };
    });
}

function clonePhaseDrafts(phases: PhaseDraft[]): PhaseDraft[] {
  return phases.map((phase) => ({
    ...phase,
    awards: phase.awards.map((award) => ({ ...award })),
  }));
}

export default function TournamentPhasePrizeManager({
  tournamentId,
  teamsCount,
  brackets,
  prizes,
  started,
  onSaved,
}: TournamentPhasePrizeManagerProps) {
  const { t } = useI18n();
  const [phases, setPhases] = useState(() =>
    createPhaseDrafts(brackets, prizes),
  );
  const savedPhases = useRef(createPhaseDrafts(brackets, prizes));
  const [dirty, setDirty] = useState(brackets.length === 0);
  const [saving, setSaving] = useState(false);
  const [dialog, setDialog] = useState<SaveDialogStage | null>(null);
  const [dialogMessage, setDialogMessage] = useState("");
  const [error, setError] = useState("");
  const nextId = useRef(0);
  const persistedBracketIds = useRef(
    new Set(brackets.map((bracket) => bracket.id)),
  );
  const persistedPrizeIds = useRef(new Set(prizes.map((prize) => prize.id)));

  function updatePhase(phaseId: string, updates: Partial<PhaseDraft>) {
    setPhases((current) =>
      current.map((phase) => {
        if (phase.id !== phaseId) return phase;

        const updatedPhase = { ...phase, ...updates };
        const maxRank = updates.qualifiersCount;
        if (
          typeof maxRank === "number" &&
          Number.isInteger(maxRank) &&
          maxRank >= 1
        ) {
          updatedPhase.awards = updatedPhase.awards.map((award) => ({
            ...award,
            rankPosition: Math.min(award.rankPosition, maxRank),
          }));
        }
        return updatedPhase;
      }),
    );
    setDirty(true);
    setError("");
  }

  function updateAward(
    phaseId: string,
    awardId: string,
    updates: Partial<AwardDraft>,
  ) {
    setPhases((current) =>
      current.map((phase) =>
        phase.id === phaseId
          ? {
              ...phase,
              awards: phase.awards.map((award) =>
                award.id === awardId ? { ...award, ...updates } : award,
              ),
            }
          : phase,
      ),
    );
    setDirty(true);
    setError("");
  }

  function addPhase() {
    const newId = `draft-phase-${++nextId.current}`;
    setPhases((current) => [
      ...current,
      {
        id: newId,
        bracketId: null,
        title: "",
        qualifiersCount:
          current[current.length - 1]?.qualifiersCount ?? teamsCount,
        awards: [],
      },
    ]);
    setDirty(true);
    setError("");
  }

  function movePhase(phaseIndex: number, offset: -1 | 1) {
    const targetIndex = phaseIndex + offset;
    if (targetIndex < 0 || targetIndex >= phases.length) return;

    setPhases((current) => {
      const reordered = [...current];
      [reordered[phaseIndex], reordered[targetIndex]] = [
        reordered[targetIndex],
        reordered[phaseIndex],
      ];
      return reordered;
    });
    setDirty(true);
    setError("");
  }

  function addAward(phase: PhaseDraft) {
    const awardId = `${phase.id}-award-${++nextId.current}`;
    updatePhase(phase.id, {
      awards: [
        ...phase.awards,
        {
          id: awardId,
          prizeId: null,
          title: "",
          description: "",
          rankPosition: 1,
        },
      ],
    });
  }

  function removeDraftPhase(phaseId: string) {
    setPhases((current) => current.filter((phase) => phase.id !== phaseId));
    setDirty(true);
    setError("");
  }

  function removeDraftAward(phase: PhaseDraft, awardId: string) {
    updatePhase(phase.id, {
      awards: phase.awards.filter((award) => award.id !== awardId),
    });
  }

  async function requestApi(
    resource: "brackets" | "prizes",
    method: "POST" | "PATCH" | "DELETE",
    payload: Record<string, unknown>,
  ): Promise<ApiResult> {
    const response = await fetch(
      `/api/tournaments/${encodeURIComponent(tournamentId)}/${resource}`,
      {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      },
    );
    const result = (await response.json()) as ApiResult;
    if (!response.ok) {
      throw new Error(
        result.error || "No se pudieron guardar las etapas y premios.",
      );
    }
    return result;
  }

  function requestSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!dirty || saving) return;
    if (
      phases.some(
        (phase) =>
          !phase.title.trim() ||
          !Number.isInteger(phase.qualifiersCount) ||
          phase.qualifiersCount < 1 ||
          phase.qualifiersCount > teamsCount ||
          phase.awards.some((award) => !award.title.trim()),
      )
    ) {
      setError(
        "Completá el título de la etapa, la cantidad de equipos y cada premio agregado.",
      );
      return;
    }
    if (
      phases.some(
        (phase, index) =>
          index > 0 &&
          phase.qualifiersCount > phases[index - 1].qualifiersCount,
      )
    ) {
      setError(
        "Cada etapa posterior debe tener una cantidad de equipos igual o menor que la etapa anterior.",
      );
      return;
    }
    if (
      phases.some((phase) =>
        phase.awards.some(
          (award) =>
            !Number.isInteger(award.rankPosition) ||
            award.rankPosition < 1 ||
            award.rankPosition > phase.qualifiersCount,
        ),
      )
    ) {
      setError(
        "El puesto de cada premio debe estar entre 1 y la cantidad de equipos que clasifican en su etapa.",
      );
      return;
    }
    setError("");
    const activeBracketIds = new Set(
      phases.flatMap((phase) => (phase.bracketId ? [phase.bracketId] : [])),
    );
    const removedBracketCount = Array.from(persistedBracketIds.current).filter(
      (bracketId) => !activeBracketIds.has(bracketId),
    ).length;
    const activePrizeIds = new Set(
      phases.flatMap((phase) =>
        phase.awards.flatMap((award) => (award.prizeId ? [award.prizeId] : [])),
      ),
    );
    const removedPrizeCount = Array.from(persistedPrizeIds.current).filter(
      (prizeId) => !activePrizeIds.has(prizeId),
    ).length;
    setDialogMessage(
      started
        ? removedPrizeCount
          ? `Se eliminarán ${removedPrizeCount} premio(s).`
          : "Se guardarán los premios. La estructura de etapas permanecerá bloqueada."
        : removedBracketCount
        ? `Se eliminarán ${removedBracketCount} etapa(s) y sus premios asociados. También puede afectar partidos y grupos.`
        : removedPrizeCount
          ? `Se eliminarán ${removedPrizeCount} premio(s).`
          : "¿Querés guardar todas las etapas y premios?",
    );
    setDialog("confirm");
  }

  function discardChanges() {
    setPhases(clonePhaseDrafts(savedPhases.current));
    setDirty(brackets.length === 0);
    setError("");
    setDialog(null);
  }

  async function saveAll() {
    if (dialog !== "confirm" || saving || !dirty) return;
    setSaving(true);
    const committedPhases = clonePhaseDrafts(phases);
    const activeBracketIds = new Set(
      committedPhases.flatMap((phase) =>
        phase.bracketId ? [phase.bracketId] : [],
      ),
    );
    const bracketsToDelete = Array.from(persistedBracketIds.current).filter(
      (bracketId) => !activeBracketIds.has(bracketId),
    );
    const currentPrizeIds = new Set(
      committedPhases.flatMap((phase) =>
        phase.awards.flatMap((award) => (award.prizeId ? [award.prizeId] : [])),
      ),
    );
    const prizesToDelete = Array.from(persistedPrizeIds.current).filter(
      (prizeId) => !currentPrizeIds.has(prizeId),
    );

    try {
      for (const [phaseIndex, phase] of committedPhases.entries()) {
        let bracketId = phase.bracketId;
        if (started) {
          if (!bracketId) {
            throw new Error("No se encontró una etapa guardada para el premio.");
          }
        } else {
          if (!bracketId) {
            const result = await requestApi("brackets", "POST", {
              name: phase.title.trim(),
            });
            if (!result.bracket?.id) {
              throw new Error("No se recibió la etapa creada.");
            }
            bracketId = result.bracket.id;
            phase.bracketId = bracketId;
            persistedBracketIds.current.add(bracketId);
          }

          await requestApi("brackets", "PATCH", {
            bracket_id: bracketId,
            name: phase.title.trim(),
            qualifiers_count: Number(phase.qualifiersCount),
            order_index: phaseIndex,
          });
        }

        for (const award of phase.awards) {
          if (award.prizeId) {
            await requestApi("prizes", "PATCH", {
              prize_id: award.prizeId,
              title: award.title.trim(),
              description: award.description.trim() || null,
              rank_position: award.rankPosition,
            });
          } else {
            const result = await requestApi("prizes", "POST", {
              bracket_id: bracketId,
              title: award.title.trim(),
              description: award.description.trim() || null,
              rank_position: Number(award.rankPosition),
            });
            if (!result.prize) {
              throw new Error("No se recibió el premio creado.");
            }

            const createdPrize = result.prize;
            award.prizeId = createdPrize.id;
            award.description = createdPrize.description ?? "";
            award.rankPosition = createdPrize.rank_position;
            persistedPrizeIds.current.add(createdPrize.id);
          }
        }
      }

      for (const prizeId of prizesToDelete) {
        await requestApi("prizes", "DELETE", { prize_id: prizeId });
        persistedPrizeIds.current.delete(prizeId);
      }
      if (!started) {
        for (const bracketId of bracketsToDelete) {
          await requestApi("brackets", "DELETE", { bracket_id: bracketId });
          persistedBracketIds.current.delete(bracketId);
        }
      }

      setPhases(committedPhases);
      savedPhases.current = clonePhaseDrafts(committedPhases);
      setDirty(false);
      setDialogMessage("Las etapas y premios se guardaron correctamente.");
      setDialog("success");
      try {
        await onSaved();
      } catch {
        setDialogMessage(
          "Las etapas y premios se guardaron, pero no se pudo actualizar la vista.",
        );
      }
    } catch (reason) {
      setPhases(committedPhases);
      setError(reason instanceof Error ? reason.message : String(reason));
      setDialog("error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="panel admin-panel phase-prize-manager">
      <div className="content-heading">
        <div>
          <span className="eyebrow">{t("phases")}</span>
          <h2>Etapas y premios</h2>
        </div>
      </div>
      <p>
        {started
          ? "El torneo está iniciado. La estructura de etapas está bloqueada; solo podés editar sus premios."
          : "Definí las etapas en orden: cada una debe tener menos equipos que la anterior. Cada etapa puede incluir uno o más premios y los cambios se guardan juntos."}
      </p>
      {error && <p className="notice notice-error">{error}</p>}

      <form className="phase-prize-form" onSubmit={requestSave}>
        {phases.map((phase, index) => {
          const isFinal = index === phases.length - 1;
          const maxTeamsForPhase =
            index === 0
              ? teamsCount
              : Math.min(teamsCount, phases[index - 1].qualifiersCount);
          return (
            <fieldset className="phase-prize-card" key={phase.id}>
              <legend className="phase-prize-legend">
                <span>
                  Etapa {index + 1}
                  {isFinal ? " - (última)" : ""}
                </span>
                <span className="phase-prize-legend-controls">
                  <span>
                    Orden {index + 1} de {phases.length}
                  </span>
                  <button
                    aria-label={`Subir etapa ${phase.title || index + 1}`}
                    className="text-button"
                    type="button"
                    disabled={started || saving || index === 0}
                    onClick={() => movePhase(index, -1)}
                  >
                    <ArrowUp size={15} />
                    Subir
                  </button>
                  <button
                    aria-label={`Bajar etapa ${phase.title || index + 1}`}
                    className="text-button"
                    type="button"
                    disabled={started || saving || index === phases.length - 1}
                    onClick={() => movePhase(index, 1)}
                  >
                    <ArrowDown size={15} />
                    Bajar
                  </button>
                </span>
              </legend>
              <div className="phase-prize-fields">
                <label>
                  Título de la etapa
                  <input
                    maxLength={120}
                    required
                    value={phase.title}
                    disabled={started}
                    onChange={(event) =>
                      updatePhase(phase.id, { title: event.target.value })
                    }
                  />
                </label>
                <label>
                  Cantidad de equipos que clasifican
                  <input
                    type="number"
                    min="1"
                    max={maxTeamsForPhase}
                    required
                    value={phase.qualifiersCount}
                    disabled={started}
                    onChange={(event) =>
                      updatePhase(phase.id, {
                        qualifiersCount: Number(event.target.value),
                      })
                    }
                  />
                </label>
              </div>
              <div className="phase-awards">
                {phase.awards.map((award, awardIndex) => (
                  <div className="phase-award-row" key={award.id}>
                    <label>
                      Premio {phase.awards.length > 1 ? awardIndex + 1 : ""}
                      <input
                        maxLength={120}
                        required
                        value={award.title}
                        onChange={(event) =>
                          updateAward(phase.id, award.id, {
                            title: event.target.value,
                          })
                        }
                      />
                    </label>
                    <label>
                      Detalle
                      <input
                        maxLength={2000}
                        value={award.description}
                        onChange={(event) =>
                          updateAward(phase.id, award.id, {
                            description: event.target.value,
                          })
                        }
                      />
                    </label>
                    <label>
                      Puesto
                      <input
                        type="number"
                        min="1"
                        max={phase.qualifiersCount}
                        required
                        value={award.rankPosition}
                        onChange={(event) =>
                          updateAward(phase.id, award.id, {
                            rankPosition: Number(event.target.value),
                          })
                        }
                      />
                    </label>
                    <button
                      aria-label={`Quitar premio ${award.title || awardIndex + 1}`}
                      className="icon-button"
                      type="button"
                      disabled={saving}
                      onClick={() => removeDraftAward(phase, award.id)}
                    >
                      <X size={15} />
                    </button>
                  </div>
                ))}
              </div>
              <div className="phase-item-actions">
                <button
                  className="text-button"
                  type="button"
                  disabled={saving}
                  onClick={() => addAward(phase)}
                >
                  <Plus size={15} />
                  Agregar premio
                </button>
                <button
                  className="text-button"
                  type="button"
                  disabled={started || saving}
                  onClick={() => removeDraftPhase(phase.id)}
                >
                  <X size={15} />
                  Eliminar etapa
                </button>
              </div>
            </fieldset>
          );
        })}
        <div className="phase-prize-actions">
          <button
            className="button button-outline"
            type="button"
            disabled={started || saving}
            onClick={addPhase}
          >
            <Plus size={16} />
            Agregar etapa
          </button>
          {dirty && (
            <button
              className="button button-outline"
              type="button"
              onClick={discardChanges}
              disabled={saving}
            >
              Descartar cambios
            </button>
          )}
          <button className="button" type="submit" disabled={!dirty || saving}>
            <Save size={16} />
            Guardar
          </button>
        </div>
      </form>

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
              ? dialogMessage
              : dialog === "success"
                ? dialogMessage
                : error || t("saveErrorMessage")
          }
          saving={saving}
          confirmLabel={t("confirm")}
          cancelLabel={t("cancel")}
          closeLabel={t("ok")}
          savingLabel={t("loading")}
          onCancel={() => setDialog(null)}
          onConfirm={() => void saveAll()}
          onClose={() => setDialog(null)}
        />
      )}
    </section>
  );
}
