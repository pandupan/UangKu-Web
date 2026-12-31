"use client";

import { Camera, ImagePlus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  formatMonthLabel,
  getCurrentMonthKey,
  getTodayDateInput,
} from "@/lib/dates";
import { apiFetch, dispatchUangkuRefresh } from "./api";
import { CameraView } from "./camera-view";
import { EmptyState, Notice } from "./controls";
import { DiscardPrompt, useDiscardGuard } from "./discard-guard";
import { draftToPayload, validateDraftItems } from "./draft-payload";
import { Sheet } from "./sheet";
import type { ActiveCoupleContextInfo } from "./shell-context";
import type {
  CategoryItem,
  VoiceCategorizeResponse,
  VoiceDraftItem,
  WalletItem,
} from "./types";
import { VoiceDraftCard } from "./voice-draft-card";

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
function useReceipt({
  activeCoupleSpace,
  onClose,
  wallets,
}: Pick<ReceiptModalProps, "activeCoupleSpace" | "onClose" | "wallets">) {
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [busy, setBusy] = useState<"reading" | "saving" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState("");
  /** `null` berarti belum ada foto yang berhasil dibaca. */
  const [drafts, setDrafts] = useState<VoiceDraftItem[] | null>(null);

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
  }

  async function read(file: File) {
    setBusy("reading");
    setError(null);
    const body = new FormData();
    body.append("image", file);
    body.append("clientDate", getTodayDateInput());
    try {
      const result = await apiFetch<VoiceCategorizeResponse>(
        "/api/receipt/scan",
        { method: "POST", body }
      );
      setDrafts(result.drafts);
      setSummary(result.summary);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Struk belum terbaca. Coba foto di tempat yang lebih terang."
      );
    } finally {
      setBusy(null);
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

  async function save() {
    const defaultWalletId =
      wallets.find((wallet) => !wallet.isArchived)?.id ?? null;
    const items = (drafts ?? []).map((draft) =>
      draftToPayload(draft, defaultWalletId, activeCoupleSpace)
    );
    const problem = validateDraftItems(items);
    if (problem) {
      setError(problem);
      return;
    }
    setBusy("saving");
    setError(null);
    try {
      await apiFetch("/api/transactions", {
        method: "POST",
        body: JSON.stringify({ items }),
      });
      onClose();
      dispatchUangkuRefresh({
        savedCount: items.length,
        savedDates: items.map((item) => item.date),
        source: "receipt",
      });
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Catatan belum tersimpan. Coba lagi ya."
      );
      setBusy(null);
    }
  }

  return {
    busy,
    cameraOpen,
    drafts,
    error,
    photo,
    pickPhoto,
    readAgain: () => photo && void read(photo.file),
    restart,
    save,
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
    busy,
    cameraOpen,
    drafts,
    error,
    photo,
    pickPhoto,
    readAgain,
    restart,
    save,
    setCameraOpen,
    setDrafts,
    setError,
    summary,
  } = useReceipt({ activeCoupleSpace, onClose, wallets });
  const count = drafts?.length ?? 0;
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
            {photo && busy !== "reading" ? (
              <PhotoActions
                count={count}
                isSaving={busy === "saving"}
                onRead={drafts === null ? readAgain : null}
                onRestart={restart}
                onSave={() => void save()}
              />
            ) : null}
          </div>
        )
      }
      locked={busy === "saving"}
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
        <PhotoReview
          isReading={busy === "reading"}
          isSmall={count > 0}
          url={photo.url}
        >
          {drafts ? (
            <DraftList
              activeCoupleSpace={activeCoupleSpace}
              categories={categories}
              drafts={drafts}
              onChange={(next) => {
                setError(null);
                if (next.length === 0) {
                  restart();
                } else {
                  setDrafts(next);
                }
              }}
              summary={summary}
              wallets={wallets}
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

function DraftList({
  activeCoupleSpace,
  categories,
  drafts,
  onChange,
  summary,
  wallets,
}: Pick<ReceiptModalProps, "activeCoupleSpace" | "categories" | "wallets"> & {
  drafts: VoiceDraftItem[];
  onChange: (drafts: VoiceDraftItem[]) => void;
  summary: string;
}) {
  if (drafts.length === 0) {
    return (
      <EmptyState title="Nominalnya belum terbaca">
        {summary ||
          "Coba foto lagi. Pastikan terang, tidak buram, dan totalnya terlihat."}
      </EmptyState>
    );
  }

  const currentMonth = getCurrentMonthKey();
  const isOtherMonth = (draft: VoiceDraftItem) =>
    draft.date.slice(0, 7) !== currentMonth;
  const otherMonths = new Set(
    drafts
      .filter(isOtherMonth)
      .map((draft) => formatMonthLabel(draft.date.slice(0, 7)))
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
                onChange(
                  drafts.map((draft) =>
                    isOtherMonth(draft)
                      ? { ...draft, date: getTodayDateInput() }
                      : draft
                  )
                )
              }
              type="button"
            >
              Pakai hari ini
            </button>
          }
          testId="receipt-other-month-notice"
          tone="info"
        >
          Tanggal di struk: {[...otherMonths].join(", ")}. Catatannya masuk ke
          bulan itu.
        </Notice>
      ) : null}
      {drafts.map((draft, index) => (
        <VoiceDraftCard
          activeCoupleSpace={activeCoupleSpace}
          categories={categories}
          draft={draft}
          index={index}
          key={draft.tempId}
          onChange={(updated) => onChange(drafts.with(index, updated))}
          onRemove={() => onChange(drafts.toSpliced(index, 1))}
          wallets={wallets}
        />
      ))}
    </div>
  );
}
