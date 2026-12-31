"use client";

import { Camera, ImagePlus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  formatMonthLabel,
  getCurrentMonthKey,
  getTodayDateInput,
} from "@/lib/dates";
import { apiFetch } from "./api";
import { CameraView } from "./camera-view";
import { EmptyState, Notice } from "./controls";
import { DiscardPrompt, useDiscardGuard } from "./discard-guard";
import { DraftReview } from "./draft-review";
import type { Drafts } from "./drafts";
import { countDrafts, getDraftContext, toDrafts } from "./drafts";
import { Sheet } from "./sheet";
import type { ActiveCoupleContextInfo } from "./shell-context";
import type { FormContext } from "./transaction-form";
import type {
  CategoryItem,
  VoiceCategorizeResponse,
  WalletItem,
} from "./types";
import { useDraftSaving } from "./use-draft-saving";

const MAX_PHOTO_BYTES = 5 * 1024 * 1024;

interface ReceiptModalProps {
  activeCoupleSpace: ActiveCoupleContextInfo | null;
  categories: readonly CategoryItem[];
  onClose: () => void;
  open: boolean;
  wallets: readonly WalletItem[];
}

interface Photo {
  file: File;
  url: string;
}

/** Alurnya: pilih foto, dibaca di server, dicek pengguna, lalu disimpan. */
function useReceipt(onClose: () => void) {
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [isReading, setIsReading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState("");
  /** `null` berarti belum ada foto yang berhasil dibaca. */
  const [drafts, setDrafts] = useState<Drafts | null>(null);
  const saving = useDraftSaving({ onClose, setDrafts, source: "receipt" });

  const photoUrl = photo?.url;
  useEffect(
    () => () => {
      if (photoUrl) {
        URL.revokeObjectURL(photoUrl);
      }
    },
    [photoUrl]
  );

  function restart() {
    setPhoto(null);
    setDrafts(null);
    setError(null);
    saving.setError(null);
  }

  async function read(file: File) {
    setIsReading(true);
    setError(null);
    const body = new FormData();
    body.append("image", file);
    body.append("clientDate", getTodayDateInput());
    try {
      const result = await apiFetch<VoiceCategorizeResponse>(
        "/api/receipt/scan",
        { method: "POST", body }
      );
      setDrafts(toDrafts(result));
      setSummary(result.summary);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Struk belum terbaca. Coba foto di tempat yang lebih terang."
      );
    } finally {
      setIsReading(false);
    }
  }

  function pickPhoto(file: File) {
    setCameraOpen(false);
    if (!file.type.startsWith("image/")) {
      setError("Pilih file gambar, misalnya JPG atau PNG.");
      return;
    }
    if (file.size > MAX_PHOTO_BYTES) {
      setError("Fotonya terlalu besar. Pakai yang di bawah 5 MB ya.");
      return;
    }
    setPhoto({ file, url: URL.createObjectURL(file) });
    void read(file);
  }

  return {
    cameraOpen,
    drafts,
    error: error ?? saving.error,
    isReading,
    photo,
    pickPhoto,
    readAgain: () => photo && void read(photo.file),
    restart,
    saving,
    setCameraOpen,
    setDrafts,
    setError,
    summary,
  };
}

/** Foto struk dibaca menjadi catatan, lalu dicek pengguna sebelum disimpan. */
export function ReceiptModal({
  activeCoupleSpace,
  categories,
  onClose,
  open,
  wallets,
}: ReceiptModalProps) {
  const {
    cameraOpen,
    drafts,
    error,
    isReading,
    photo,
    pickPhoto,
    readAgain,
    restart,
    saving,
    setCameraOpen,
    setDrafts,
    setError,
    summary,
  } = useReceipt(onClose);
  const count = drafts ? countDrafts(drafts) : 0;
  const context =
    drafts &&
    getDraftContext(drafts, { categories, couple: activeCoupleSpace, wallets });
  const guard = useDiscardGuard(count > 0, onClose);

  const isIdle = !(photo || cameraOpen);

  return (
    <Sheet
      footer={
        guard.isAsking ? (
          <DiscardPrompt onDiscard={onClose} onKeep={guard.keepEditing} />
        ) : (
          <div className="grid grid-cols-1 gap-3">
            {error ? (
              <Notice testId="receipt-error-banner">{error}</Notice>
            ) : null}
            {photo && !isReading ? (
              <PhotoActions
                count={count}
                isSaving={saving.busy}
                onRead={drafts === null ? readAgain : null}
                onRestart={restart}
                onSave={() => {
                  if (drafts && context) {
                    void saving.save(drafts, context);
                  }
                }}
              />
            ) : null}
          </div>
        )
      }
      locked={saving.busy}
      onClose={guard.requestClose}
      open={open}
      size={count > 0 ? "lg" : "md"}
      testId="receipt-modal"
      title={count > 0 ? "Sudah benar?" : "Foto struk"}
    >
      {isIdle ? (
        <PhotoSource
          onOpenCamera={() => {
            setError(null);
            setCameraOpen(true);
          }}
          onPick={pickPhoto}
        />
      ) : null}
      {cameraOpen ? (
        <CameraView
          onCapture={pickPhoto}
          onError={(message) => {
            setCameraOpen(false);
            setError(message);
          }}
        />
      ) : null}
      {photo ? (
        <PhotoReview isReading={isReading} isSmall={count > 0} url={photo.url}>
          {drafts && context ? (
            <ReceiptDrafts
              context={context}
              drafts={drafts}
              onChange={(next) => {
                saving.setError(null);
                if (countDrafts(next) === 0) {
                  restart();
                } else {
                  setDrafts(next);
                }
              }}
              summary={summary}
            />
          ) : null}
        </PhotoReview>
      ) : null}
    </Sheet>
  );
}

function PhotoSource({
  onOpenCamera,
  onPick,
}: {
  onOpenCamera: () => void;
  onPick: (photo: File) => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  return (
    <div className="grid grid-cols-1 gap-3">
      <p className="text-soft">
        Struk belanja, nota, atau bukti bayar. Fotonya hanya dibaca, tidak
        disimpan.
      </p>
      <input
        accept="image/*"
        data-testid="receipt-file-input"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) {
            onPick(file);
          }
        }}
        ref={fileRef}
        type="file"
      />
      <button
        className="btn btn-primary"
        data-testid="receipt-pick-btn"
        onClick={() => fileRef.current?.click()}
        type="button"
      >
        <ImagePlus aria-hidden="true" className="h-5 w-5" />
        Ambil atau pilih foto
      </button>
      <button
        className="btn"
        data-testid="receipt-camera-btn"
        onClick={onOpenCamera}
        type="button"
      >
        <Camera aria-hidden="true" className="h-5 w-5" />
        Buka kamera di sini
      </button>
    </div>
  );
}

function PhotoReview({
  children,
  isReading,
  isSmall,
  url,
}: {
  children: React.ReactNode;
  isReading: boolean;
  isSmall: boolean;
  url: string;
}) {
  return (
    <div className="grid grid-cols-1 gap-4">
      {/* biome-ignore lint/performance/noImgElement: foto lokal yang belum diunggah */}
      <img
        alt="Struk yang kamu pilih"
        className={`w-full rounded-2xl object-contain ${isSmall ? "max-h-40" : "max-h-[45dvh]"}`}
        height={320}
        src={url}
        width={480}
      />
      {isReading ? (
        <p
          className="text-center font-bold"
          data-testid="receipt-loading-pill"
          role="status"
        >
          Membaca struk, tunggu sebentar
        </p>
      ) : null}
      {children}
    </div>
  );
}

function PhotoActions({
  count,
  isSaving,
  onRead,
  onRestart,
  onSave,
}: {
  count: number;
  isSaving: boolean;
  /** `null` bila fotonya sudah berhasil dibaca. */
  onRead: (() => void) | null;
  onRestart: () => void;
  onSave: () => void;
}) {
  return (
    <>
      {count > 0 ? (
        <button
          className="btn btn-primary"
          data-testid="receipt-save-all-btn"
          disabled={isSaving}
          onClick={onSave}
          type="button"
        >
          {isSaving ? "Menyimpan" : `Simpan ${count} catatan`}
        </button>
      ) : null}
      {onRead ? (
        <button
          className="btn btn-primary"
          data-testid="receipt-scan-btn"
          onClick={onRead}
          type="button"
        >
          Coba baca lagi
        </button>
      ) : null}
      <button
        className="btn"
        data-testid="receipt-retake-btn"
        disabled={isSaving}
        onClick={onRestart}
        type="button"
      >
        Ganti foto
      </button>
    </>
  );
}

function ReceiptDrafts({
  context,
  drafts,
  onChange,
  summary,
}: {
  context: FormContext;
  drafts: Drafts;
  onChange: (drafts: Drafts) => void;
  summary: string;
}) {
  const { notes } = drafts;
  if (notes.length === 0) {
    return (
      <EmptyState title="Nominalnya belum terbaca">
        {summary ||
          "Coba foto lagi. Pastikan terang, tidak buram, dan totalnya terlihat."}
      </EmptyState>
    );
  }

  const currentMonth = getCurrentMonthKey();
  const otherMonths = new Set(
    notes
      .map(({ form }) => form.date.slice(0, 7))
      .filter((month) => month !== currentMonth)
  );

  return (
    <div
      className="grid grid-cols-1 gap-3"
      data-testid="receipt-approval-section"
    >
      {otherMonths.size > 0 ? (
        <Notice
          action={
            <button
              className="btn"
              data-testid="receipt-set-today-btn"
              onClick={() =>
                onChange({
                  ...drafts,
                  notes: notes.map((note) =>
                    otherMonths.has(note.form.date.slice(0, 7))
                      ? {
                          ...note,
                          form: { ...note.form, date: getTodayDateInput() },
                        }
                      : note
                  ),
                })
              }
              type="button"
            >
              Pakai hari ini
            </button>
          }
          testId="receipt-other-month-notice"
          tone="info"
        >
          Tanggal di struk: {[...otherMonths].map(formatMonthLabel).join(", ")}.
          Catatannya masuk ke bulan itu.
        </Notice>
      ) : null}
      <DraftReview context={context} drafts={drafts} onChange={onChange} />
    </div>
  );
}
