"use client";

import { Camera, Mic, Pencil, Plus } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

export interface FloatingFabProps {
  onOpenManual: () => void;
  onOpenReceipt: () => void;
  onOpenVoice: () => void;
}

const MORPH_CLOSE_MS = 250;

export function FloatingFab({
  onOpenVoice,
  onOpenReceipt,
  onOpenManual,
}: FloatingFabProps) {
  const [mounted, setMounted] = useState(false);
  const [isOpen, setIsOpen] = useState(false);

  const fabRef = useRef<HTMLButtonElement | null>(null);
  const voiceBtnRef = useRef<HTMLButtonElement | null>(null);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const openFrameRef = useRef<number | null>(null);

  const clearTimers = useCallback(() => {
    if (closeTimerRef.current !== null) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    if (openFrameRef.current !== null) {
      cancelAnimationFrame(openFrameRef.current);
      openFrameRef.current = null;
    }
  }, []);

  const closeMenu = useCallback(
    (restoreFocus = false) => {
      clearTimers();
      setIsOpen(false);
      closeTimerRef.current = setTimeout(() => {
        setMounted(false);
        closeTimerRef.current = null;
      }, MORPH_CLOSE_MS);
      if (restoreFocus) {
        fabRef.current?.focus();
      }
    },
    [clearTimers]
  );

  const openMenu = useCallback(() => {
    clearTimers();
    setMounted(true);
    openFrameRef.current = requestAnimationFrame(() => {
      setIsOpen(true);
      openFrameRef.current = null;
    });
  }, [clearTimers]);

  useEffect(() => clearTimers, [clearTimers]);

  useEffect(() => {
    if (!mounted) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        closeMenu(true);
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [closeMenu, mounted]);

  function handleToggle() {
    if (isOpen) {
      closeMenu(false);
    } else {
      openMenu();
    }
  }

  function handleVoiceClick() {
    closeMenu(false);
    onOpenVoice();
  }

  function handleReceiptClick() {
    closeMenu(false);
    onOpenReceipt();
  }

  function handleManualClick() {
    closeMenu(false);
    onOpenManual();
  }

  return (
    <>
      {mounted ? (
        <div
          aria-hidden="true"
          className={`fixed inset-0 z-30 bg-black/35 transition-opacity duration-200 ease-out ${
            isOpen ? "opacity-100" : "pointer-events-none opacity-0"
          }`}
          onClick={() => closeMenu(false)}
        />
      ) : null}

      <div className="fixed right-5 bottom-22 z-40 flex flex-col items-end gap-3 md:right-7 md:bottom-7">
        {mounted ? (
          <fieldset
            className="t-morph-stack m-0 flex flex-col items-end gap-2.5 border-0 p-0"
            data-open={isOpen ? "true" : "false"}
            id="floating-fab-actions"
          >
            <legend className="sr-only">Pilihan catat transaksi</legend>
            <button
              className="sticker-btn t-btn t-focus inline-flex min-h-[46px] items-center gap-2.5 rounded-full border-[2.5px] border-[#111111] bg-[#FFD54F] py-2 pr-4 pl-2.5 text-sm font-extrabold text-[#111111] shadow-[4px_4px_0_#111111]"
              data-testid="fab-voice-btn"
              disabled={!isOpen}
              onClick={handleVoiceClick}
              ref={voiceBtnRef}
              type="button"
            >
              <span
                aria-hidden="true"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#111111] text-[#FFD54F]"
              >
                <Mic className="h-4 w-4 shrink-0" strokeWidth={2.5} />
              </span>
              <span className="whitespace-nowrap">Catat Suara</span>
            </button>

            <button
              className="sticker-btn t-btn t-focus inline-flex min-h-[46px] items-center gap-2.5 rounded-full border-[2.5px] border-[#111111] bg-[#C4B5FD] py-2 pr-4 pl-2.5 text-sm font-extrabold text-[#111111] shadow-[4px_4px_0_#111111]"
              data-testid="fab-receipt-btn"
              disabled={!isOpen}
              onClick={handleReceiptClick}
              type="button"
            >
              <span
                aria-hidden="true"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#111111] text-[#C4B5FD]"
              >
                <Camera className="h-4 w-4 shrink-0" strokeWidth={2.5} />
              </span>
              <span className="whitespace-nowrap">Foto Struk</span>
            </button>

            <button
              className="sticker-btn t-btn t-focus inline-flex min-h-[46px] items-center gap-2.5 rounded-full border-[2.5px] border-[#111111] bg-[#8AE8A8] py-2 pr-4 pl-2.5 text-sm font-extrabold text-[#111111] shadow-[4px_4px_0_#111111]"
              data-testid="fab-manual-btn"
              disabled={!isOpen}
              onClick={handleManualClick}
              type="button"
            >
              <span
                aria-hidden="true"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#111111] text-[#8AE8A8]"
              >
                <Pencil className="h-4 w-4 shrink-0" strokeWidth={2.5} />
              </span>
              <span className="whitespace-nowrap">Catat Manual</span>
            </button>
          </fieldset>
        ) : null}

        <button
          aria-controls="floating-fab-actions"
          aria-expanded={isOpen}
          aria-label={
            isOpen ? "Tutup menu catat transaksi" : "Menu catat transaksi"
          }
          className="sticker-btn t-btn t-btn--icon t-focus flex h-[58px] w-[58px] items-center justify-center rounded-[20px] border-[2.5px] border-[#111111] bg-[#FFD54F] text-[#111111] shadow-[4px_4px_0_#111111]"
          data-testid="floating-fab-btn"
          onClick={handleToggle}
          ref={fabRef}
          type="button"
        >
          <Plus
            aria-hidden="true"
            className="t-morph-icon h-7 w-7 shrink-0"
            data-open={isOpen ? "true" : "false"}
            strokeWidth={3}
          />
        </button>
      </div>
    </>
  );
}
