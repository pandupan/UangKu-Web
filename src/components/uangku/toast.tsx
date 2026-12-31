"use client";

import { CheckCircle2, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

const TOAST_MS = 7000;

export interface ToastContent {
  action?: { label: string; run: () => Promise<void> };
  id: string;
  link?: { href: string; label: string };
  message: string;
  testId: string;
}

/** Pemberitahuan sebentar di bawah layar. Berhenti menghitung mundur selama disentuh atau difokus. */
export function Toast({
  onClose,
  toast,
}: {
  onClose: () => void;
  toast: ToastContent;
}) {
  const [held, setHeld] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (held || busy) {
      return;
    }
    const timer = setTimeout(onClose, TOAST_MS);
    return () => clearTimeout(timer);
  }, [busy, held, onClose]);

  async function runAction() {
    setBusy(true);
    setError(null);
    try {
      await toast.action?.run();
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Coba lagi ya.");
      setBusy(false);
    }
  }

  return (
    // biome-ignore lint/a11y/noNoninteractiveElementInteractions: hanya menahan hitungan mundur, bukan aksi
    <div
      className="toast-position sticker-card bg-mint text-ink flex items-center gap-2.5 rounded-2xl py-1.5 pr-1.5 pl-4"
      data-testid={toast.testId}
      onBlur={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onMouseEnter={() => setHeld(true)}
      onMouseLeave={() => setHeld(false)}
      role="status"
    >
      <CheckCircle2 aria-hidden="true" className="h-5 w-5 shrink-0" />
      <span className="mr-auto text-[15px] font-bold">
        {error ?? toast.message}
      </span>
      {toast.link ? (
        <Link
          className="t-focus--dark inline-flex min-h-11 items-center rounded-xl px-3 text-[15px] font-extrabold underline"
          data-testid={`${toast.testId}-link`}
          href={toast.link.href}
          onClick={onClose}
        >
          {toast.link.label}
        </Link>
      ) : null}
      {toast.action ? (
        <button
          className="t-focus--dark min-h-11 rounded-xl px-3 text-[15px] font-extrabold underline"
          data-testid={`${toast.testId}-action`}
          disabled={busy}
          onClick={() => void runAction()}
          type="button"
        >
          {toast.action.label}
        </button>
      ) : null}
      <button
        aria-label="Tutup pemberitahuan"
        className="t-focus--dark flex h-11 w-11 shrink-0 items-center justify-center rounded-xl"
        onClick={onClose}
        type="button"
      >
        <X aria-hidden="true" className="h-4 w-4" />
      </button>
    </div>
  );
}
