"use client";

import { useState } from "react";

/**
 * Menahan lembar yang masih berisi isian belum disimpan: permintaan tutup
 * pertama bertanya dulu, yang kedua menutup.
 */
export function useDiscardGuard(hasUnsavedInput: boolean, onClose: () => void) {
  const [asking, setAsking] = useState(false);
  const isAsking = asking && hasUnsavedInput;
  return {
    isAsking,
    keepEditing: () => setAsking(false),
    requestClose() {
      if (hasUnsavedInput && !isAsking) {
        setAsking(true);
      } else {
        onClose();
      }
    },
  };
}

function focusButton(button: HTMLButtonElement | null) {
  button?.focus();
}

export function DiscardPrompt({
  onDiscard,
  onKeep,
}: {
  onDiscard: () => void;
  onKeep: () => void;
}) {
  return (
    <div className="grid gap-3" data-testid="discard-prompt" role="alert">
      <p className="text-center font-bold">Tutup tanpa menyimpan?</p>
      <div className="flex gap-3">
        <button
          className="btn btn-danger flex-1"
          data-testid="discard-confirm-btn"
          onClick={onDiscard}
          type="button"
        >
          Buang isian
        </button>
        <button
          className="btn btn-primary flex-1"
          data-testid="discard-keep-btn"
          onClick={onKeep}
          ref={focusButton}
          type="button"
        >
          Lanjut mengisi
        </button>
      </div>
    </div>
  );
}
