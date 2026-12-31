"use client";

import { X } from "lucide-react";
import type { ReactNode } from "react";
import { useEffect, useId, useRef } from "react";

const SIZE = {
  sm: "md:max-w-sm",
  md: "md:max-w-lg",
  lg: "md:max-w-2xl",
} as const;

const TONE = {
  card: "bg-card",
  plum: "bg-plum",
} as const;

export interface SheetProps {
  children: ReactNode;
  /** Isi yang selalu terlihat di bawah, biasanya tombol utama. */
  footer?: ReactNode;
  /** Cegah lembar tertutup saat sedang menyimpan. */
  locked?: boolean;
  onClose: () => void;
  open: boolean;
  size?: keyof typeof SIZE;
  testId?: string;
  title: ReactNode;
  tone?: keyof typeof TONE;
}

/**
 * Lembar tunggal untuk semua dialog: naik dari bawah di HP, kotak di tengah di
 * desktop. Memakai <dialog> bawaan browser, jadi fokus, Esc, dan latar belakang
 * yang tidak bisa diklik sudah diurus browser.
 */
export function Sheet(props: SheetProps) {
  return props.open ? <OpenSheet {...props} /> : null;
}

function OpenSheet({
  children,
  footer,
  locked = false,
  onClose,
  size = "md",
  testId,
  title,
  tone = "card",
}: SheetProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const titleId = useId();
  const pressedBackdrop = useRef(false);

  useEffect(() => {
    const opener = document.activeElement;
    const dialog = dialogRef.current;
    dialog?.showModal();
    // Fokus ke judul supaya pembaca layar menyebut isi lembar dan papan ketik HP tidak langsung muncul.
    (
      dialog?.querySelector<HTMLElement>("[data-autofocus]") ?? titleRef.current
    )?.focus();
    return () => {
      if (opener instanceof HTMLElement) {
        opener.focus({ preventScroll: true });
      }
    };
  }, []);

  function requestClose() {
    if (!locked) {
      onClose();
    }
  }

  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: Esc sudah ditangani browser lewat onCancel
    <dialog
      aria-labelledby={titleId}
      className={`sheet ${SIZE[size]} ${TONE[tone]}`}
      data-testid={testId}
      onCancel={(event) => {
        // Batal memilih file dan Esc pada lembar di dalam lembar ini juga sampai ke sini.
        if (event.target === event.currentTarget) {
          event.preventDefault();
          requestClose();
        }
      }}
      onClick={(event) => {
        // Menyeret pilihan teks sampai ke luar lembar bukan ketukan di luar.
        if (event.target === event.currentTarget && pressedBackdrop.current) {
          requestClose();
        }
      }}
      onClose={(event) => {
        // Esc dua kali beruntun ditutup browser tanpa bertanya. Buka lagi bila lembarnya harus tetap ada.
        if (event.target === event.currentTarget) {
          requestClose();
          requestAnimationFrame(() => {
            if (dialogRef.current?.open === false) {
              dialogRef.current.showModal();
            }
          });
        }
      }}
      onPointerDown={(event) => {
        pressedBackdrop.current = event.target === event.currentTarget;
      }}
      ref={dialogRef}
    >
      <div className="flex max-h-[92dvh] flex-col">
        <header className="flex items-center justify-between gap-3 px-5 pt-5 pb-3">
          <h2
            className="font-display text-cream min-w-0 text-xl font-semibold break-words outline-none"
            id={titleId}
            ref={titleRef}
            tabIndex={-1}
          >
            {title}
          </h2>
          <button
            aria-label="Tutup"
            className="icon-btn"
            data-testid={testId ? `${testId}-close` : undefined}
            disabled={locked}
            onClick={requestClose}
            type="button"
          >
            <X aria-hidden="true" className="h-5 w-5" />
          </button>
        </header>
        <div className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-5">
          {children}
        </div>
        {footer ? (
          <footer className="px-5 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
            {footer}
          </footer>
        ) : null}
      </div>
    </dialog>
  );
}
