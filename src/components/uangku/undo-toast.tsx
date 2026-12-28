"use client";

import { RotateCcw, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Spinner } from "@/components/ui/spinner";
import type { UndoToastState } from "./types";

const DEFAULT_DURATION_MS = 7000;
const TOAST_CLOSE_MS = 250;

export interface UndoToastProps {
  onDismiss: () => void;
  onUndo: () => Promise<void>;
  toast: UndoToastState | null;
}

export function UndoToast({ toast, onUndo, onDismiss }: UndoToastProps) {
  const [renderedToast, setRenderedToast] = useState<UndoToastState | null>(
    toast
  );
  const [isOpen, setIsOpen] = useState(false);
  const [isHovered, setIsHovered] = useState(false);
  const [isFocused, setIsFocused] = useState(false);
  const [undoing, setUndoing] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);

  const cardRef = useRef<HTMLDivElement | null>(null);
  const activeIdRef = useRef<string | null>(null);
  const remainingRef = useRef<number>(DEFAULT_DURATION_MS);
  const startedAtRef = useRef<number | null>(null);
  const dismissTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const closeAnimTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const openFrameRef = useRef<number | null>(null);

  const paused = isHovered || isFocused;

  const clearDismissTimer = useCallback(() => {
    if (dismissTimerRef.current !== null) {
      clearTimeout(dismissTimerRef.current);
      dismissTimerRef.current = null;
    }
  }, []);

  const clearTransitionTimers = useCallback(() => {
    if (closeAnimTimerRef.current !== null) {
      clearTimeout(closeAnimTimerRef.current);
      closeAnimTimerRef.current = null;
    }
    if (openFrameRef.current !== null) {
      cancelAnimationFrame(openFrameRef.current);
      openFrameRef.current = null;
    }
  }, []);

  useEffect(() => {
    clearTransitionTimers();

    if (!toast) {
      activeIdRef.current = null;
      clearDismissTimer();
      setIsOpen(false);
      setIsHovered(false);
      setIsFocused(false);
      setErrorText(null);
      closeAnimTimerRef.current = setTimeout(() => {
        setRenderedToast(null);
        closeAnimTimerRef.current = null;
      }, TOAST_CLOSE_MS);
      return;
    }

    const isNewToast = activeIdRef.current !== toast.id;
    activeIdRef.current = toast.id;
    setRenderedToast(toast);

    if (isNewToast) {
      remainingRef.current = toast.durationMs ?? DEFAULT_DURATION_MS;
      startedAtRef.current = null;
      setUndoing(false);
      setErrorText(null);
    }

    openFrameRef.current = requestAnimationFrame(() => {
      setIsOpen(true);
      openFrameRef.current = null;
    });
  }, [clearDismissTimer, clearTransitionTimers, toast]);

  // Attach hover and keyboard-focus pause listeners on the toast container
  const activeToastId = renderedToast?.id ?? null;
  useEffect(() => {
    const node = cardRef.current;
    if (!(node && activeToastId)) {
      return;
    }
    const handleEnter = () => setIsHovered(true);
    const handleLeave = () => setIsHovered(false);
    const handleFocusIn = () => setIsFocused(true);
    const handleFocusOut = (event: FocusEvent) => {
      if (
        event.relatedTarget instanceof Node &&
        node.contains(event.relatedTarget)
      ) {
        return;
      }
      setIsFocused(false);
    };

    node.addEventListener("pointerenter", handleEnter);
    node.addEventListener("pointerleave", handleLeave);
    node.addEventListener("focusin", handleFocusIn);
    node.addEventListener("focusout", handleFocusOut);
    return () => {
      node.removeEventListener("pointerenter", handleEnter);
      node.removeEventListener("pointerleave", handleLeave);
      node.removeEventListener("focusin", handleFocusIn);
      node.removeEventListener("focusout", handleFocusOut);
    };
  }, [activeToastId]);

  useEffect(() => {
    if (!toast || paused || undoing) {
      if (startedAtRef.current !== null) {
        const elapsed = Date.now() - startedAtRef.current;
        remainingRef.current = Math.max(0, remainingRef.current - elapsed);
        startedAtRef.current = null;
      }
      clearDismissTimer();
      return;
    }

    const remaining = remainingRef.current;
    if (remaining <= 0) {
      onDismiss();
      return;
    }

    startedAtRef.current = Date.now();
    dismissTimerRef.current = setTimeout(() => {
      startedAtRef.current = null;
      remainingRef.current = 0;
      dismissTimerRef.current = null;
      onDismiss();
    }, remaining);

    return clearDismissTimer;
  }, [clearDismissTimer, onDismiss, paused, toast, undoing]);

  useEffect(
    () => () => {
      clearDismissTimer();
      clearTransitionTimers();
    },
    [clearDismissTimer, clearTransitionTimers]
  );

  async function handleUndoClick() {
    if (undoing) {
      return;
    }
    setErrorText(null);
    setUndoing(true);
    try {
      await onUndo();
    } catch {
      setErrorText("Belum berhasil mengembalikan. Coba lagi.");
      setUndoing(false);
    }
  }

  const durationMs = renderedToast?.durationMs ?? DEFAULT_DURATION_MS;

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed right-4 bottom-[156px] left-4 z-[70] mx-auto max-w-[380px] md:right-auto md:bottom-7 md:left-7 md:mx-0 md:w-[380px]"
      role="status"
    >
      {renderedToast ? (
        <div
          className={`t-toast sticker-card overflow-hidden rounded-2xl bg-[#222226] text-[#FAF8F4] ${isOpen ? "is-open" : ""}`}
          data-testid="undo-toast"
          ref={cardRef}
        >
          <div className="flex items-center justify-between gap-3 px-4 py-3">
            <div className="min-w-0 flex-1">
              <p className="text-sm leading-snug font-bold text-[#FAF8F4]">
                {renderedToast.message}
              </p>
              {errorText ? (
                <p className="mt-0.5 text-xs font-semibold text-[#E85D26]">
                  {errorText}
                </p>
              ) : null}
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <button
                className="sticker-btn t-btn t-focus inline-flex min-h-9 items-center gap-1.5 rounded-full bg-[#FFD54F] px-3.5 py-1.5 text-xs font-extrabold text-[#111111]"
                data-testid="undo-toast-btn"
                disabled={undoing}
                onClick={() => void handleUndoClick()}
                type="button"
              >
                {undoing ? (
                  <Spinner size={12} />
                ) : (
                  <RotateCcw
                    aria-hidden="true"
                    className="h-3.5 w-3.5 shrink-0"
                  />
                )}
                <span>Urungkan</span>
              </button>

              <button
                aria-label="Tutup pemberitahuan"
                className="t-btn t-focus flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 border-[#111111] bg-[#2E2D38] text-[#FAF8F4] hover:bg-[#3E3C4C]"
                data-testid="undo-toast-dismiss-btn"
                disabled={undoing}
                onClick={onDismiss}
                type="button"
              >
                <X aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
              </button>
            </div>
          </div>

          <div aria-hidden="true" className="h-1 w-full bg-[#161618]">
            <div
              className="t-toast-progress h-full w-full bg-[#FFD54F]"
              key={renderedToast.id}
              style={{
                animationDuration: `${durationMs}ms`,
                animationPlayState: paused || undoing ? "paused" : "running",
              }}
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}
