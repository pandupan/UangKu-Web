"use client";

import {
  CheckCircle2,
  Mic,
  NotebookPen,
  ShieldAlert,
  Square,
  X,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Spinner } from "@/components/ui/spinner";
import {
  apiFetch,
  dispatchUangkuRefresh,
  getTodayDateInput,
  splitEqualIDR,
  useModalEntered,
} from "./api";
import type {
  CategoryItem,
  CreateTransactionInput,
  PartnerWalletBrief,
  VoiceCategorizeResponse,
  VoiceDraftItem,
  VoiceTranscribeResponse,
  WalletItem,
} from "./types";
import { VoiceDraftCard } from "./voice-draft-card";

interface VoiceModalProps {
  activeCoupleSpace: {
    id: string;
    name: string;
    partnerId: string | null;
    partnerName: string | null;
    partnerWallets: PartnerWalletBrief[];
  } | null;
  categories: readonly CategoryItem[];
  onClose: () => void;
  onSaved?: () => void;
  open: boolean;
  wallets: readonly WalletItem[];
}

type ProcessingPhase = "idle" | "transcribing" | "categorizing";

const EXAMPLE_PROMPTS = [
  "Jajan berdua masing-masing 50rb pakai GoPay",
  "Beli kopi susu 25rb pakai Tunai dan Budi pinjam 50rb",
  "Gajian 5jt masuk BCA lalu bayar listrik 250rb",
] as const;

const WAVE_BARS = [0, 120, 240, 80, 320, 160, 40, 280] as const;

function formatTimer(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function pickSupportedAudioMimeType(): string {
  if (MediaRecorder.isTypeSupported("audio/webm")) {
    return "audio/webm";
  }
  if (MediaRecorder.isTypeSupported("audio/mp4")) {
    return "audio/mp4";
  }
  return "";
}

function resolveDraftCoupleFields(
  draft: VoiceDraftItem,
  activeCoupleSpace: VoiceModalProps["activeCoupleSpace"]
) {
  const coupleId = activeCoupleSpace?.partnerId ? activeCoupleSpace.id : null;
  const { splitMode: draftSplitMode } = draft;
  const canShare = draft.type === "EXPENSE" && Boolean(coupleId);
  const isEachPays = canShare && draftSplitMode === "EACH_PAYS";
  const isTalangi =
    canShare && (draftSplitMode === "EQUAL" || draftSplitMode === "CUSTOM");

  if (!(isEachPays || isTalangi)) {
    return {
      isCoupleShared: draft.isCoupleShared,
      coupleSpaceId: null,
      splitMode: "NONE" as const,
      payerShareAmount: null,
      partnerShareAmount: null,
      partnerWalletId: null,
    };
  }

  const equalFallback = splitEqualIDR(draft.amount);
  const resolvedSplitMode: CreateTransactionInput["splitMode"] = isEachPays
    ? "EACH_PAYS"
    : draftSplitMode;

  return {
    isCoupleShared: true,
    coupleSpaceId: coupleId,
    splitMode: resolvedSplitMode,
    payerShareAmount: draft.payerShareAmount ?? equalFallback.payerShareAmount,
    partnerShareAmount:
      draft.partnerShareAmount ?? equalFallback.partnerShareAmount,
    partnerWalletId: isEachPays
      ? (draft.partnerWalletId ??
        activeCoupleSpace?.partnerWallets[0]?.id ??
        null)
      : null,
  };
}

function mapSingleDraftToItem(
  draft: VoiceDraftItem,
  defaultWalletId: string | null,
  activeCoupleSpace: VoiceModalProps["activeCoupleSpace"]
): CreateTransactionInput {
  const coupleFields = resolveDraftCoupleFields(draft, activeCoupleSpace);
  const walletId =
    draft.type === "DEBT" ? null : (draft.walletId ?? defaultWalletId);
  const categoryId =
    draft.type === "EXPENSE" || draft.type === "INCOME"
      ? draft.categoryId
      : null;
  const counterpartyName =
    draft.type === "DEBT" || draft.type === "RECEIVABLE"
      ? draft.counterpartyName
      : null;

  return {
    type: draft.type,
    amount: draft.amount,
    description: draft.description.trim() || "Catatan Suara",
    date: draft.date || getTodayDateInput(),
    walletId,
    targetWalletId: draft.type === "TRANSFER" ? draft.targetWalletId : null,
    categoryId,
    receiptKey: null,
    ...coupleFields,
    counterpartyName,
    counterpartyUserId: null,
  };
}

function VoiceRecordPanel({
  recording,
  recordSeconds,
  isProcessing,
  onToggleRecord,
}: {
  isProcessing: boolean;
  onToggleRecord: () => void;
  recordSeconds: number;
  recording: boolean;
}) {
  return (
    <div className="sticker-card-sm flex flex-col items-center justify-between gap-4 rounded-2xl bg-[#1E1C36] p-4 sm:flex-row sm:px-5">
      <div className="flex items-center gap-3.5">
        <button
          aria-label={recording ? "Berhenti merekam" : "Rekam suara"}
          className={`sticker-btn t-btn t-focus inline-flex min-h-12 items-center gap-2.5 rounded-full px-5 py-2.5 text-sm font-extrabold text-[#111111] ${
            recording
              ? "bg-[#E85D26] motion-safe:animate-pulse"
              : "bg-[#FFD54F]"
          }`}
          data-testid="voice-record-btn"
          disabled={isProcessing}
          onClick={onToggleRecord}
          type="button"
        >
          {recording ? (
            <Square
              aria-hidden="true"
              className="h-4 w-4 shrink-0 fill-current"
            />
          ) : (
            <Mic aria-hidden="true" className="h-5 w-5 shrink-0" />
          )}
          <span>{recording ? "Berhenti Merekam" : "Rekam Suara"}</span>
        </button>

        {recording ? (
          <div className="flex items-center gap-2.5">
            <span className="font-mono-code rounded-full border-2 border-[#111111] bg-[#E85D26] px-2.5 py-1 text-xs font-extrabold text-[#111111] tabular-nums">
              {formatTimer(recordSeconds)}
            </span>
            <div
              aria-hidden="true"
              className="flex h-8 items-center gap-1 rounded-full border-2 border-[#111111] bg-[#161618] px-3"
            >
              {WAVE_BARS.map((delayMs) => (
                <span
                  className="voice-wave-bar h-4 w-1 rounded-full bg-[#FFD54F]"
                  key={delayMs}
                  style={{ animationDelay: `${delayMs}ms` }}
                />
              ))}
            </div>
          </div>
        ) : (
          <p className="text-xs font-medium text-[#D8D3E8]">
            Bisa sebut beberapa transaksi sekaligus dalam satu kalimat.
          </p>
        )}
      </div>
    </div>
  );
}

function validateDraftItems(
  items: readonly CreateTransactionInput[]
): string | null {
  for (const item of items) {
    if (!Number.isSafeInteger(item.amount) || item.amount <= 0) {
      return "Pastikan setiap draf catatan memiliki nominal lebih dari Rp 0.";
    }
    if (item.splitMode === "EACH_PAYS" || item.splitMode === "CUSTOM") {
      const payer = item.payerShareAmount ?? 0;
      const partner = item.partnerShareAmount ?? 0;
      if (payer + partner !== item.amount) {
        return `Total porsi kamu dan pasangan pada "${item.description}" harus sama dengan nominal transaksi.`;
      }
    }
  }
  return null;
}

export function VoiceModal({
  open,
  wallets,
  categories,
  activeCoupleSpace,
  onClose,
  onSaved,
}: VoiceModalProps) {
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [phase, setPhase] = useState<ProcessingPhase>("idle");
  const [transcript, setTranscript] = useState("");
  const [summaryText, setSummaryText] = useState("");
  const [drafts, setDrafts] = useState<VoiceDraftItem[]>([]);
  const [saving, setSaving] = useState(false);
  const [globalError, setGlobalError] = useState<string | null>(null);
  const [micNotice, setMicNotice] = useState<string | null>(null);

  const entered = useModalEntered(open);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const transcriptInputRef = useRef<HTMLTextAreaElement | null>(null);

  const stopRecordingStream = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== "inactive") {
      recorder.stop();
    }
    setRecording(false);
  }, []);

  useEffect(() => {
    if (!open) {
      stopRecordingStream();
      return;
    }
    setGlobalError(null);
    setMicNotice(null);
  }, [open, stopRecordingStream]);

  useEffect(() => {
    if (!open) {
      return;
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !saving) {
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, saving, onClose]);

  const runCategorize = useCallback(async (inputTranscript: string) => {
    const cleaned = inputTranscript.trim();
    if (!cleaned) {
      setGlobalError("Rekam suara atau tulis catatan transaksi dulu.");
      transcriptInputRef.current?.focus();
      return;
    }

    setGlobalError(null);
    setPhase("categorizing");

    try {
      const data = await apiFetch<VoiceCategorizeResponse>(
        "/api/voice/categorize",
        {
          method: "POST",
          body: JSON.stringify({
            transcript: cleaned,
            clientDate: getTodayDateInput(),
          }),
        }
      );

      setDrafts(data.drafts);
      setSummaryText(data.summary);
    } catch (err) {
      setGlobalError(
        err instanceof Error
          ? err.message
          : "Tidak bisa menyiapkan draf catatan. Coba lagi sebentar."
      );
    } finally {
      setPhase("idle");
    }
  }, []);

  const uploadAndTranscribe = useCallback(
    async (audioBlob: Blob) => {
      setGlobalError(null);
      setMicNotice(null);
      setPhase("transcribing");

      const formData = new FormData();
      const extension = audioBlob.type.includes("mp4") ? "mp4" : "webm";
      formData.append("audio", audioBlob, `catatan-suara.${extension}`);

      try {
        const result = await apiFetch<VoiceTranscribeResponse>(
          "/api/voice/transcribe",
          {
            method: "POST",
            body: formData,
          }
        );

        setTranscript(result.transcript);
        await runCategorize(result.transcript);
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : "Rekaman belum terbaca. Coba ulang atau ketik catatan langsung di bawah.";
        setMicNotice(msg);
        setPhase("idle");
        transcriptInputRef.current?.focus();
      }
    },
    [runCategorize]
  );

  async function startRecording() {
    setGlobalError(null);
    setMicNotice(null);

    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      setMicNotice(
        "Mikrofon belum tersedia di browser ini. Kamu bisa ketik catatan langsung di kolom bawah."
      );
      transcriptInputRef.current?.focus();
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = pickSupportedAudioMimeType();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      audioChunksRef.current = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };
      recorder.onstop = () => {
        for (const track of stream.getTracks()) {
          track.stop();
        }
        const blob = new Blob(audioChunksRef.current, {
          type: recorder.mimeType || "audio/webm",
        });
        if (blob.size > 0) {
          void uploadAndTranscribe(blob);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
      setRecordSeconds(0);
      timerRef.current = window.setInterval(() => {
        setRecordSeconds((prev) => prev + 1);
      }, 1000);
    } catch {
      setMicNotice(
        "Izin mikrofon belum aktif. Aktifkan izin mikrofon atau ketik catatan langsung di bawah."
      );
      transcriptInputRef.current?.focus();
    }
  }

  async function handleSaveAllDrafts() {
    if (drafts.length === 0) {
      return;
    }
    setGlobalError(null);
    const defaultWalletId = wallets.find((w) => !w.isArchived)?.id ?? null;
    const items = drafts.map((draft) =>
      mapSingleDraftToItem(draft, defaultWalletId, activeCoupleSpace)
    );

    const validationError = validateDraftItems(items);
    if (validationError) {
      setGlobalError(validationError);
      return;
    }

    setSaving(true);
    try {
      await apiFetch("/api/transactions", {
        method: "POST",
        body: JSON.stringify({ items }),
      });
      dispatchUangkuRefresh();
      setDrafts([]);
      setTranscript("");
      setSummaryText("");
      onSaved?.();
      onClose();
    } catch (err) {
      setGlobalError(
        err instanceof Error
          ? err.message
          : "Tidak bisa menyimpan catatan. Periksa koneksi lalu coba lagi."
      );
    } finally {
      setSaving(false);
    }
  }

  if (!open) {
    return null;
  }

  const isProcessing = phase !== "idle";

  return (
    <div
      aria-labelledby="voice-modal-title"
      aria-modal="true"
      className={`t-modal-backdrop fixed inset-0 z-[65] flex items-center justify-center bg-black/80 p-3 sm:p-5 ${entered ? "is-open" : ""}`}
      data-testid="voice-modal"
      role="dialog"
    >
      <div
        className={`t-modal sticker-card-lg flex max-h-[94vh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl bg-[#222226] ${entered ? "is-open" : ""}`}
      >
        {/* Header */}
        <div className="bg-plum-dots flex items-start justify-between gap-3 border-b-[2.5px] border-[#111111] px-5 py-4">
          <div>
            <h2
              className="font-display text-xl font-bold text-[#FAF8F4] sm:text-2xl"
              id="voice-modal-title"
            >
              Catat Pakai Suara
            </h2>
            <p className="mt-0.5 text-xs text-[#E2DCF0] sm:text-sm">
              Ucapkan transaksi kamu secara santai, lalu cek hasilnya sebelum
              disimpan.
            </p>
          </div>
          <button
            aria-label="Tutup jendela Catat Pakai Suara"
            className="sticker-btn t-btn t-focus flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white text-[#111111]"
            data-testid="voice-close-btn"
            onClick={onClose}
            type="button"
          >
            <X aria-hidden="true" className="h-4 w-4 shrink-0" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 space-y-5 overflow-y-auto overscroll-contain p-5">
          <VoiceRecordPanel
            isProcessing={isProcessing}
            onToggleRecord={recording ? stopRecordingStream : startRecording}
            recording={recording}
            recordSeconds={recordSeconds}
          />

          {/* Friendly Animated Progress Pill */}
          {isProcessing ? (
            <div
              className="sticker-card-sm space-y-2 rounded-2xl bg-[#161618] px-4 py-3.5"
              data-testid="voice-progress-pill"
            >
              <div className="flex items-center gap-2.5 text-sm font-bold text-[#FFD54F]">
                <Spinner size={15} />
                <span>
                  {phase === "transcribing"
                    ? "Mendengarkan suaramu..."
                    : "Menyiapkan draf catatan..."}
                </span>
              </div>
              <div className="h-2.5 overflow-hidden rounded-full border-2 border-[#111111] bg-[#2B2B34]">
                <div
                  className={`h-full w-full origin-left rounded-full bg-[#FFD54F] transition-transform duration-500 ease-out motion-reduce:transition-none ${
                    phase === "transcribing" ? "scale-x-50" : "scale-x-[0.833]"
                  }`}
                />
              </div>
            </div>
          ) : null}

          {/* Plain-Text Input Box */}
          <div className="sticker-card-sm rounded-2xl bg-[#FAF8F4] p-4 text-[#111111]">
            <label
              className="font-display mb-2 block text-sm font-bold text-[#111111]"
              htmlFor="voice-transcript-textarea"
            >
              Catatan suara (bisa diedit atau ketik langsung)
            </label>

            <textarea
              className="w-full resize-none rounded-xl border-2 border-[#111111] bg-white p-3 text-base font-semibold text-[#111111] placeholder:text-[#6B6778] focus:ring-2 focus:ring-[#E85D26] focus:outline-none sm:text-sm"
              data-testid="voice-transcript-input"
              id="voice-transcript-textarea"
              onChange={(e) => setTranscript(e.target.value)}
              placeholder="Misal: Jajan berdua masing-masing 50rb pakai GoPay, atau beli kopi susu 25rb"
              ref={transcriptInputRef}
              rows={3}
              value={transcript}
            />

            {micNotice ? (
              <p className="mt-2 rounded-xl border-2 border-[#111111] bg-[#FFD54F] px-3 py-2 text-xs font-bold text-[#111111]">
                {micNotice}
              </p>
            ) : null}

            <div className="mt-3 space-y-1.5">
              <span className="block text-[11px] font-bold text-[#4C4858]">
                Contoh cepat (pilih untuk mencoba):
              </span>
              <div className="flex flex-wrap gap-1.5">
                {EXAMPLE_PROMPTS.map((sample, idx) => (
                  <button
                    className="t-btn t-focus rounded-full border-2 border-[#111111] bg-[#EFECE4] px-3 py-1.5 text-left text-xs font-bold text-[#111111] hover:bg-[#FFD54F]"
                    data-testid={`voice-example-chip-${idx}`}
                    key={sample}
                    onClick={() => setTranscript(sample)}
                    type="button"
                  >
                    &ldquo;{sample}&rdquo;
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2.5">
              <p className="text-[11px] font-medium text-[#524E5E]">
                Rekaman suara hanya dipakai untuk menulis catatan ini dan tidak
                disimpan.
              </p>
              <button
                className="sticker-btn t-btn t-focus inline-flex min-h-10 items-center gap-2 rounded-full bg-[#111111] px-4 py-2 text-xs font-extrabold text-white"
                data-testid="voice-categorize-btn"
                disabled={isProcessing || !transcript.trim()}
                onClick={() => void runCategorize(transcript)}
                type="button"
              >
                {phase === "categorizing" ? (
                  <Spinner size={13} />
                ) : (
                  <NotebookPen
                    aria-hidden="true"
                    className="h-3.5 w-3.5 shrink-0 text-[#FFD54F]"
                  />
                )}
                <span>Buat Draf Catatan</span>
              </button>
            </div>
          </div>

          {globalError ? (
            <div
              className="flex items-start gap-2 rounded-2xl border-2 border-[#111111] bg-[#E85D26] p-3 text-xs font-bold text-[#111111]"
              data-testid="voice-error-banner"
              role="alert"
            >
              <ShieldAlert
                aria-hidden="true"
                className="mt-0.5 h-4 w-4 shrink-0"
              />
              <span>{globalError}</span>
            </div>
          ) : null}

          {/* Confirmation Cards Section */}
          <div className="space-y-3" data-testid="voice-approval-section">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-lg font-bold text-[#FAF8F4]">
                  Cek Draf Catatan
                </h3>
                {summaryText ? (
                  <p className="text-xs text-[#C8C3D6]">{summaryText}</p>
                ) : null}
              </div>
              {drafts.length > 0 ? (
                <span className="rounded-full border-2 border-[#111111] bg-[#FFD54F] px-3 py-0.5 text-xs font-extrabold text-[#111111]">
                  {drafts.length} draf siap dicek
                </span>
              ) : null}
            </div>

            {drafts.length === 0 ? (
              <div className="rounded-2xl border-2 border-dashed border-[#4D4A5E] bg-[#161618] px-5 py-7 text-center">
                <div className="mx-auto mb-2.5 flex h-11 w-11 items-center justify-center rounded-2xl border-2 border-[#111111] bg-[#2E2D38] text-[#FFD54F]">
                  <Mic aria-hidden="true" className="h-5 w-5" />
                </div>
                <p className="font-display text-base font-bold text-[#FAF8F4]">
                  Belum ada draf catatan
                </p>
                <p className="mx-auto mt-1 max-w-md text-xs text-[#A8A4B3]">
                  Rekam suara atau ketik transaksi kamu di atas, lalu tekan Buat
                  Draf Catatan. Kamu masih bisa mengubah semua rincian sebelum
                  disimpan.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {drafts.map((draft, idx) => (
                  <VoiceDraftCard
                    activeCoupleSpace={activeCoupleSpace}
                    categories={categories}
                    draft={draft}
                    index={idx}
                    key={draft.tempId}
                    onChange={(updated) => {
                      setDrafts((prev) =>
                        prev.map((item) =>
                          item.tempId === updated.tempId ? updated : item
                        )
                      );
                    }}
                    onRemove={(tempId) => {
                      setDrafts((prev) =>
                        prev.filter((item) => item.tempId !== tempId)
                      );
                    }}
                    wallets={wallets}
                  />
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Sticky Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t-[2.5px] border-[#111111] bg-[#161618] px-5 py-3.5">
          <p className="text-xs font-semibold text-[#FFD54F]">
            Saldo dompet belum berubah sebelum kamu tekan Simpan Semua.
          </p>
          <div className="flex items-center gap-2.5">
            <button
              className="sticker-btn t-btn t-focus min-h-10 rounded-full bg-[#2E2D38] px-4 py-2 text-xs font-bold text-[#FAF8F4]"
              disabled={saving}
              onClick={onClose}
              type="button"
            >
              Batal
            </button>
            <button
              className="sticker-btn t-btn t-focus inline-flex min-h-10 items-center gap-2 rounded-full bg-[#8AE8A8] px-5 py-2 text-sm font-extrabold text-[#111111]"
              data-testid="voice-save-all-btn"
              disabled={saving || drafts.length === 0 || isProcessing}
              onClick={() => void handleSaveAllDrafts()}
              type="button"
            >
              {saving ? (
                <Spinner size={14} />
              ) : (
                <CheckCircle2 aria-hidden="true" className="h-4 w-4 shrink-0" />
              )}
              <span>
                {drafts.length > 0
                  ? `Simpan Semua (${drafts.length})`
                  : "Simpan Semua"}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
