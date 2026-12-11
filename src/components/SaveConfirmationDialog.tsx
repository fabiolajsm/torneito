"use client";

import { useEffect, useId, useRef } from "react";

export type SaveDialogStage = "confirm" | "success" | "error";

type SaveConfirmationDialogProps = {
  open: boolean;
  stage: SaveDialogStage;
  title: string;
  description: string;
  saving: boolean;
  confirmLabel: string;
  cancelLabel: string;
  closeLabel: string;
  savingLabel: string;
  onCancel: () => void;
  onConfirm: () => void;
  onClose: () => void;
};

export default function SaveConfirmationDialog({
  open,
  stage,
  title,
  description,
  saving,
  confirmLabel,
  cancelLabel,
  closeLabel,
  savingLabel,
  onCancel,
  onConfirm,
  onClose,
}: SaveConfirmationDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  function closeDialog() {
    if (dialogRef.current?.open) dialogRef.current.close();
  }

  return (
    <dialog
      ref={dialogRef}
      className="save-confirmation"
      role="alertdialog"
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      onCancel={(event) => {
        if (stage !== "confirm" || saving) event.preventDefault();
        else onCancel();
      }}
      onClick={(event) => {
        if (
          stage === "confirm" &&
          !saving &&
          event.target === event.currentTarget
        ) {
          closeDialog();
          onCancel();
        }
      }}
    >
      <h2 id={titleId}>{title}</h2>
      <p id={descriptionId}>{description}</p>
      <div className="save-confirmation-actions">
        {stage === "confirm" ? (
          <>
            <button
              className="button button-outline"
              type="button"
              onClick={() => {
                closeDialog();
                onCancel();
              }}
              disabled={saving}
              autoFocus
            >
              {cancelLabel}
            </button>
            <button
              className="button"
              type="button"
              onClick={onConfirm}
              disabled={saving}
            >
              {saving ? savingLabel : confirmLabel}
            </button>
          </>
        ) : (
          <button
            className="button"
            type="button"
            onClick={() => {
              closeDialog();
              onClose();
            }}
            autoFocus
          >
            {closeLabel}
          </button>
        )}
      </div>
    </dialog>
  );
}
