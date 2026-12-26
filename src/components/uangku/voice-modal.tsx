"use client";

import {
  CheckCircle2,
  Cpu,
  Mic,
  ShieldAlert,
  Sparkles,
  Square,
  Wand2,
  X,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { Spinner } from "@/components/ui/spinner";
import { ThinkingLoader } from "@/components/ui/thinking-loader";
import type { ToolCallStatus } from "@/components/ui/tool-call-card";
import { ToolCallCard } from "@/components/ui/tool-call-card";
import { apiFetch, dispatchUangkuRefresh, getTodayDateInput } from "./api";
import type {
  CategoryItem,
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
  } | null;
  categories: readonly CategoryItem[];
  onClose: () => void;
  onSaved?: () => void;
  open: boolean;
  wallets: readonly WalletItem[];
}

interface StageTrace {
  durationMs?: number;
  error?: string;
  model?: string;
  result?: unknown;
  status: "idle" | ToolCallStatus;
  summary: string;
}

const EXAMPLE_PROMPTS = [
  "Beli kopi susu 25rb pakai Tunai dan makan bareng pasangan 100rb patungan 50 50",
  "Gajian 5jt masuk Tunai, terus Budi pinjam 50rb pakai Tunai",
  "Bayar listrik 250rb dan belanja bulanan 300rb pakai Tunai",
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

function mapSingleDraftToItem(
  draft: VoiceDraftItem,
  defaultWalletId: string | null,
  activeCoupleSpace: VoiceModalProps["activeCoupleSpace"]
) {
  const coupleId = activeCoupleSpace?.partnerId ? activeCoupleSpace.id : null;
  const isSplit =
    draft.type === "EXPENSE" &&
    Boolean(coupleId) &&
    (draft.splitMode === "EQUAL" || draft.splitMode === "CUSTOM");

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
    description: draft.description.trim() || "Catatan Suara AI",
    date: draft.date || getTodayDateInput(),
    walletId,
    targetWalletId: draft.type === "TRANSFER" ? draft.targetWalletId : null,
    categoryId,
    receiptKey: null,
    isCoupleShared: isSplit || draft.isCoupleShared,
    coupleSpaceId: isSplit ? coupleId : null,
    splitMode: isSplit ? draft.splitMode : "NONE",
    payerShareAmount: isSplit ? draft.payerShareAmount : null,
    partnerShareAmount: isSplit ? draft.partnerShareAmount : null,
    counterpartyName,
    counterpartyUserId: null,
  };
}

function VoicePipelineTrace({
  sttStage,
  llmStage,
  draftCount,
}: {
  draftCount: number;
  llmStage: StageTrace;
  sttStage: StageTrace;
}) {
  return (
    <div className="space-y-2" data-testid="voice-pipeline-trace">
      <div className="uangku-tool-card">
        <ToolCallCard
          duration={sttStage.durationMs}
          error={sttStage.error}
          icon={<Mic className="h-3.5 w-3.5 text-[#FFD54F]" />}
          name="1. Whisper STT"
          result={sttStage.result}
          status={sttStage.status === "idle" ? "success" : sttStage.status}
          summary={sttStage.summary}
        />
      </div>

      <div className="uangku-tool-card">
        <ToolCallCard
          duration={llmStage.durationMs}
          error={llmStage.error}
          icon={<Cpu className="h-3.5 w-3.5 text-[#A78BFA]" />}
          name="2. Gemini Flash"
          result={llmStage.result}
          status={llmStage.status === "idle" ? "success" : llmStage.status}
          summary={llmStage.summary}
        />
      </div>

      <div
        className={`sticker-card-sm flex flex-wrap items-center justify-between gap-2.5 rounded-xl px-3 py-2.5 ${
          draftCount > 0
            ? "bg-[#FFD54F] text-[#111111]"
            : "bg-[#1E1C36] text-[#D0CCDC]"
        }`}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-[7px] border-2 border-[#111111] bg-white text-[#111111]">
            <CheckCircle2 className="h-3.5 w-3.5" />
          </span>
          <div className="flex min-w-0 flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
            <code className="font-mono-code shrink-0 text-[12.5px] font-bold">
              3. Kartu Konfirmasi
            </code>
            <span className="text-[13px] font-medium opacity-90">
              {draftCount > 0
                ? `${draftCount} Draft Transaksi AI menunggu persetujuan kamu`
                : "Menunggu Konfirmasi Kamu sebelum saldo berubah"}
            </span>
          </div>
        </div>

        <span
          className={`font-mono-code shrink-0 rounded-full border-2 border-[#111111] px-2.5 py-0.5 text-[11px] font-bold ${
            draftCount > 0
              ? "bg-white text-[#111111]"
              : "bg-[#161618] text-[#A8A4B3]"
          }`}
        >
          {draftCount > 0 ? "Siap Ditinjau" : "Menunggu"}
        </span>
      </div>
    </div>
  );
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
  const [transcript, setTranscript] = useState("");
  const [summaryText, setSummaryText] = useState("");
  const [drafts, setDrafts] = useState<VoiceDraftItem[]>([]);
  const [saving, setSaving] = useState(false);
  const [globalError, setGlobalError] = useState<string | null>(null);
  const [sttNotice, setSttNotice] = useState<string | null>(null);

  const [sttStage, setSttStage] = useState<StageTrace>({
    status: "idle",
    summary: "Siap merekam atau menerima teks langsung",
  });
  const [llmStage, setLlmStage] = useState<StageTrace>({
    status: "idle",
    summary: "Menunggu transkrip untuk diekstrak",
  });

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
    setSttNotice(null);
  }, [open, stopRecordingStream]);

  const runCategorize = useCallback(async (inputTranscript: string) => {
    const cleaned = inputTranscript.trim();
    if (!cleaned) {
      setGlobalError("Silakan rekam suara atau tulis catatan terlebih dahulu.");
      transcriptInputRef.current?.focus();
      return;
    }

    setGlobalError(null);
    setLlmStage({
      status: "running",
      summary: "Mengekstrak transaksi Bahasa Indonesia dengan Gemini Flash...",
    });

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
      setLlmStage({
        status: "success",
        durationMs: data.latencyMs,
        model: data.model,
        summary: `${data.drafts.length} Draft Transaksi AI berhasil diekstrak (${data.model})`,
        result: {
          model: data.model,
          draftCount: data.drafts.length,
          summary: data.summary,
        },
      });
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "Gagal mengelompokkan transaksi dengan AI.";
      setGlobalError(msg);
      setLlmStage({
        status: "error",
        summary: "Gagal menganalisis transkrip",
        error: msg,
      });
    }
  }, []);

  const uploadAndTranscribe = useCallback(
    async (audioBlob: Blob) => {
      setGlobalError(null);
      setSttNotice(null);
      setSttStage({
        status: "running",
        summary: "Mentranskrip audio di memori via Cloudflare Whisper...",
      });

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
        setSttStage({
          status: "success",
          durationMs: result.latencyMs,
          model: result.model,
          summary: `Transkrip selesai via ${result.model} (audio langsung dibuang)`,
          result: {
            provider: result.provider,
            model: result.model,
            transcript: result.transcript,
          },
        });

        await runCategorize(result.transcript);
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : "Transkripsi suara gagal. Silakan ketik catatan secara langsung.";
        setSttNotice(msg);
        setSttStage({
          status: "error",
          summary: "STT sedang tidak aktif — gunakan kolom teks di bawah",
          error: msg,
        });
        transcriptInputRef.current?.focus();
      }
    },
    [runCategorize]
  );

  async function startRecording() {
    setGlobalError(null);
    setSttNotice(null);

    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      setSttNotice(
        "Mikrofon tidak tersedia di browser ini. Kamu tetap bisa mengetik atau memilih contoh catatan di bawah!"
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
      setSttNotice(
        "Izin mikrofon ditolak atau tidak ditemukan. Ketik langsung catatan keuanganmu di kolom teks!"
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

    const hasInvalid = items.some(
      (item) => !Number.isSafeInteger(item.amount) || item.amount <= 0
    );
    if (hasInvalid) {
      setGlobalError(
        "Pastikan setiap Draft Transaksi AI memiliki nominal IDR lebih dari Rp 0."
      );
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
      setSttStage({
        status: "idle",
        summary: "Siap merekam atau menerima teks langsung",
      });
      setLlmStage({
        status: "idle",
        summary: "Menunggu transkrip untuk diekstrak",
      });
      onSaved?.();
      onClose();
    } catch (err) {
      setGlobalError(
        err instanceof Error
          ? err.message
          : "Gagal menyimpan Draft Transaksi AI."
      );
    } finally {
      setSaving(false);
    }
  }

  if (!open) {
    return null;
  }

  const isRunningPipeline =
    sttStage.status === "running" || llmStage.status === "running";
  const thinkingPhase = sttStage.status === "running" ? 0 : 1;

  return (
    <div
      aria-modal="true"
      className="fixed inset-0 z-[65] flex items-center justify-center bg-black/80 p-3 sm:p-5"
      data-testid="voice-modal"
      role="dialog"
    >
      <div className="sticker-card-lg flex max-h-[94vh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl bg-[#222226]">
        {/* Dotted Plum Night-Sky Header */}
        <div className="bg-plum-dots flex flex-wrap items-center justify-between gap-3 border-b-[2.5px] border-[#111111] px-5 py-4">
          <div className="flex items-center gap-3">
            <button
              aria-label={recording ? "Hentikan rekaman" : "Mulai rekam suara"}
              className={`sticker-btn flex h-12 w-12 items-center justify-center rounded-full ${
                recording
                  ? "animate-pulse bg-[#E85D26] text-[#111111]"
                  : "bg-[#FFD54F] text-[#111111]"
              }`}
              data-testid="voice-record-btn"
              disabled={isRunningPipeline}
              onClick={recording ? stopRecordingStream : startRecording}
              type="button"
            >
              {recording ? (
                <Square className="h-5 w-5 fill-current" />
              ) : (
                <Mic className="h-5 w-5" />
              )}
            </button>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-xl font-bold text-[#FAF8F4]">
                  Catatan Suara AI
                </h2>
                <Badge
                  live={recording}
                  size="md"
                  tone={recording ? "danger" : "purple"}
                >
                  {recording
                    ? `Merekam ${formatTimer(recordSeconds)}`
                    : "2-Tahap AI"}
                </Badge>
              </div>
              <p className="text-xs text-[#D0CCDC]">
                Cloudflare Whisper STT → Gemini Flash → Kartu Konfirmasi
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {recording ? (
              <div
                aria-hidden="true"
                className="flex h-8 items-center gap-1 rounded-full border-2 border-[#111111] bg-[#161618] px-3"
              >
                {WAVE_BARS.map((delayMs) => (
                  <span
                    className="voice-wave-bar h-4 w-1 rounded-full bg-[#E85D26]"
                    key={delayMs}
                    style={{ animationDelay: `${delayMs}ms` }}
                  />
                ))}
              </div>
            ) : null}
            <button
              aria-label="Tutup modal Catatan Suara"
              className="sticker-btn flex h-9 w-9 items-center justify-center rounded-full bg-white text-[#111111]"
              data-testid="voice-close-btn"
              onClick={onClose}
              type="button"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {isRunningPipeline ? (
            <div className="uangku-thinking flex justify-center">
              <ThinkingLoader
                phase={thinkingPhase}
                phases={[
                  "Tahap 1: Mentranskrip suara (Cloudflare Whisper)...",
                  "Tahap 2: Mengekstrak Draft Transaksi AI (Gemini Flash)...",
                ]}
              />
            </div>
          ) : null}

          {/* 3-Step Transparent Pipeline Trace (affectUI ToolCallCard) */}
          <VoicePipelineTrace
            draftCount={drafts.length}
            llmStage={llmStage}
            sttStage={sttStage}
          />

          {/* Editable Cream Transcript Sticker Box */}
          <div className="sticker-card-sm rounded-2xl bg-[#FAF8F4] p-4 text-[#111111]">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <label
                className="font-display text-sm font-bold text-[#111111]"
                htmlFor="voice-transcript-textarea"
              >
                Transkrip Suara / Ketik Catatan Langsung
              </label>
              <span className="font-mono-code rounded-full border border-[#111111] bg-[#FFD54F] px-2.5 py-0.5 text-[10px] font-bold">
                Dukung Multi-Transaksi & Patungan
              </span>
            </div>

            <textarea
              className="w-full resize-none rounded-xl border-2 border-[#111111] bg-white p-3 text-sm font-semibold text-[#111111] placeholder:text-[#787484] focus:ring-2 focus:ring-[#E85D26] focus:outline-none"
              data-testid="voice-transcript-input"
              id="voice-transcript-textarea"
              onChange={(e) => setTranscript(e.target.value)}
              placeholder="Tekan tombol mikrofon di atas atau ketik langsung, misal: Beli kopi susu 25rb pakai Tunai dan makan bareng pasangan 100rb patungan 50 50"
              ref={transcriptInputRef}
              rows={3}
              value={transcript}
            />

            {sttNotice ? (
              <p className="mt-2 rounded-xl border-2 border-[#111111] bg-[#FFD54F] px-3 py-1.5 text-xs font-bold text-[#111111]">
                {sttNotice}
              </p>
            ) : null}

            <div className="mt-3 space-y-1.5">
              <span className="block text-[11px] font-bold text-[#524E5E]">
                Contoh cepat (klik untuk coba):
              </span>
              <div className="flex flex-wrap gap-1.5">
                {EXAMPLE_PROMPTS.map((sample, idx) => (
                  <button
                    className="rounded-full border-2 border-[#111111] bg-[#EFECE4] px-3 py-1 text-left text-[11px] font-bold text-[#111111] transition hover:bg-[#FFD54F]"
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

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <p className="text-[11px] font-medium text-[#524E5E]">
                Audio hanya diproses di memori & tidak pernah disimpan ke R2.
              </p>
              <button
                className="sticker-btn inline-flex items-center gap-1.5 rounded-full bg-[#111111] px-4 py-2 text-xs font-bold text-white"
                data-testid="voice-categorize-btn"
                disabled={isRunningPipeline || !transcript.trim()}
                onClick={() => void runCategorize(transcript)}
                type="button"
              >
                {llmStage.status === "running" ? (
                  <Spinner size={13} />
                ) : (
                  <Wand2 className="h-3.5 w-3.5 text-[#FFD54F]" />
                )}
                Analisis dengan AI
              </button>
            </div>
          </div>

          {globalError ? (
            <div
              className="flex items-start gap-2 rounded-2xl border-2 border-[#111111] bg-[#E85D26] p-3 text-xs font-bold text-[#111111]"
              data-testid="voice-error-banner"
            >
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{globalError}</span>
            </div>
          ) : null}

          {/* Kartu Konfirmasi (Approval Card Section) */}
          <div className="space-y-3" data-testid="voice-approval-section">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-lg font-bold text-[#FAF8F4]">
                  Kartu Konfirmasi (Draft Transaksi AI)
                </h3>
                {summaryText ? (
                  <p className="text-xs text-[#C8C3D6]">{summaryText}</p>
                ) : null}
              </div>
              {drafts.length > 0 ? (
                <Badge size="md" tone="warning">
                  {drafts.length} Draft Siap Ditinjau
                </Badge>
              ) : null}
            </div>

            {drafts.length === 0 ? (
              <div className="uangku-empty">
                <EmptyState
                  icon={<Sparkles className="h-5 w-5" />}
                  text="Rekam suara atau ketik beberapa transaksi sekaligus dalam satu kalimat, lalu klik Analisis dengan AI."
                  title="Belum ada Draft Transaksi AI"
                />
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

        {/* Sticky Footer with Trust Guarantee */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t-[2.5px] border-[#111111] bg-[#161618] px-5 py-3.5">
          <p className="text-xs font-semibold text-[#FFD54F]">
            Saldo Dompet tidak berubah sebelum kamu konfirmasi.
          </p>
          <div className="flex items-center gap-2.5">
            <button
              className="sticker-btn rounded-full bg-[#2E2D38] px-4 py-2 text-xs font-bold text-[#FAF8F4]"
              disabled={saving}
              onClick={onClose}
              type="button"
            >
              Batal
            </button>
            <button
              className="sticker-btn inline-flex items-center gap-2 rounded-full bg-[#8AE8A8] px-5 py-2 text-sm font-extrabold text-[#111111]"
              data-testid="voice-save-drafts-btn"
              disabled={saving || drafts.length === 0 || isRunningPipeline}
              onClick={() => void handleSaveAllDrafts()}
              type="button"
            >
              {saving ? (
                <Spinner size={14} />
              ) : (
                <CheckCircle2 className="h-4 w-4" />
              )}
              Simpan Semua ({drafts.length})
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
