"use client";

import type { ReactNode } from "react";
import { Notice } from "./controls";
import { Sheet } from "./sheet";
import { useAction } from "./use-action";

/** Lembar kecil yang menjelaskan akibat sebuah tindakan sebelum dijalankan. */
export function ConfirmSheet({
  children,
  confirmLabel,
  confirmTestId,
  onClose,
  onConfirm,
  testId,
  title,
}: {
  children: ReactNode;
  confirmLabel: string;
  confirmTestId: string;
  onClose: () => void;
  /** Lembar tertutup sendiri bila berhasil. */
  onConfirm: () => Promise<void>;
  testId: string;
  title: string;
}) {
  const { busy, error, run } = useAction();
  return (
    <Sheet
      footer={
        <button
          className="btn btn-primary w-full"
          data-testid={confirmTestId}
          disabled={busy}
          onClick={() =>
            void run(async () => {
              await onConfirm();
              onClose();
            })
          }
          type="button"
        >
          {confirmLabel}
        </button>
      }
      locked={busy}
      onClose={onClose}
      open
      size="sm"
      testId={testId}
      title={title}
    >
      <div className="text-soft grid grid-cols-1 gap-3">
        {children}
        {error ? <Notice>{error}</Notice> : null}
      </div>
    </Sheet>
  );
}
