"use client";

import { Mic, Square } from "lucide-react";
import { useId, useRef, useState } from "react";
import { getTodayDateInput } from "@/lib/dates";
import { apiFetch } from "./api";
import { EmptyState, Notice } from "./controls";
import { DiscardPrompt, useDiscardGuard } from "./discard-guard";
import { DraftReview } from "./draft-review";
import type { Drafts } from "./drafts";
import { countDrafts, getDraftContext, toDrafts } from "./drafts";
import { Sheet } from "./sheet";
import type { ActiveCoupleContextInfo } from "./shell-context";
import type {
  CategoryItem,
  VoiceCategorizeResponse,
  VoiceTranscribeResponse,
  WalletItem,
} from "./types";
import { useDraftSaving } from "./use-draft-saving";
import { useRecorder } from "./use-recorder";

const MAX_LENGTH = 2000;
const EXAMPLES = [
  "Beli kopi susu 25rb pakai Tunai dan Budi pinjam 50rb",
  "Gajian 5jt masuk BCA lalu bayar listrik 250rb",
  "Tambah dompet SeaBank saldo 500rb dan kategori Skincare",
];
const COUPLE_EXAMPLE = "Jajan berdua masing-masing 50rb pakai GoPay";
const WAVE_DELAYS = [0, 120, 240, 80, 320, 160, 40, 280];

interface VoiceModalProps {
  activeCoupleSpace: ActiveCoupleContextInfo | null;
  categories: readonly CategoryItem[];
  onClose: () => void;
  open: boolean;
  wallets: readonly WalletItem[];
}

type Step = "listening" | "writing";

const STEP_LABEL: Record<Step, string> = {
  listening: "Mendengarkan rekamanmu",
  writing: "Menulis catatannya",
};

/** Alurnya: bicara atau mengetik, dibaca di server, dicek pengguna, lalu disimpan. */
export function VoiceModal(props: VoiceModalProps) {
  const [say, setSay] = useState("");
  /** `null` selama belum ada ucapan yang berhasil dibaca. */
  const [drafts, setDrafts] = useState<Drafts | null>(null);
  return drafts ? (
    <VoiceReview {...props} drafts={drafts} say={say} setDrafts={setDrafts} />
  ) : (
    <VoiceInput {...props} onRead={setDrafts} say={say} setSay={setSay} />
  );
}

function VoiceInput({
  activeCoupleSpace: couple,
  onClose,
  onRead,
  open,
  say,
  setSay,
}: VoiceModalProps & {
  onRead: (drafts: Drafts) => void;
  say: string;
  setSay: (say: string) => void;
}) {
  const [step, setStep] = useState<Step | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const sayRef = useRef<HTMLTextAreaElement>(null);
  const guard = useDiscardGuard(say.trim() !== "", onClose);
  const recorder = useRecorder({
    onError: typeInstead,
    onRecorded: (audio) => void listen(audio),
  });
  const isRecording = recorder.seconds !== null;
  const examples = couple?.partnerId ? [COUPLE_EXAMPLE, ...EXAMPLES] : EXAMPLES;

  function typeInstead(message: string) {
    setProblem(message);
    setStep(null);
    sayRef.current?.focus();
  }

  function changeSay(value: string) {
    setSay(value);
    setProblem(null);
    guard.keepEditing();
  }

  async function write(transcript: string) {
    setStep("writing");
    setProblem(null);
    try {
      const response = await apiFetch<VoiceCategorizeResponse>(
        "/api/voice/categorize",
        {
          body: JSON.stringify({ clientDate: getTodayDateInput(), transcript }),
          method: "POST",
        }
      );
      const drafts = toDrafts(response);
      const isEmpty = countDrafts(drafts) + drafts.settlements.length === 0;
      if (response.isOutOfContext || isEmpty) {
        typeInstead(response.summary);
      } else {
        onRead(drafts);
      }
    } catch (cause) {
      typeInstead(
        cause instanceof Error ? cause.message : "Belum berhasil. Coba lagi ya."
      );
    }
  }

  async function listen(audio: Blob) {
    setStep("listening");
    setProblem(null);
    const body = new FormData();
    const extension = audio.type.includes("mp4") ? "mp4" : "webm";
    body.append("audio", audio, `catatan-suara.${extension}`);
    try {
      const { transcript } = await apiFetch<VoiceTranscribeResponse>(
        "/api/voice/transcribe",
        { body, method: "POST" }
      );
      setSay(transcript);
      await write(transcript);
    } catch (cause) {
      typeInstead(
        cause instanceof Error
          ? cause.message
          : "Rekamannya belum terbaca. Coba lagi, atau ketik saja."
      );
    }
  }

  return (
    <Sheet
      footer={
        guard.isAsking ? (
          <DiscardPrompt onDiscard={onClose} onKeep={guard.keepEditing} />
        ) : (
          <div className="grid grid-cols-1 gap-3">
            {problem ? (
              <Notice testId="voice-error" tone="danger">
                {problem}
              </Notice>
            ) : null}
            <button
              className="btn btn-primary"
              data-testid="voice-write-btn"
              disabled={step !== null || isRecording || !say.trim()}
              onClick={() => void write(say.trim())}
              type="button"
            >
              {step ? STEP_LABEL[step] : "Buat catatan"}
            </button>
            <p className="text-soft text-center text-sm">
              Rekaman tidak disimpan. Hasilnya kamu cek dulu.
            </p>
          </div>
        )
      }
      onClose={guard.requestClose}
      open={open}
      testId="voice-modal"
      title="Cerita saja, nanti dicatatkan"
      tone="plum"
    >
      <div className="grid grid-cols-1 gap-5">
        <RecordButton
          onStart={() => {
            setProblem(null);
            void recorder.start();
          }}
          onStop={recorder.stop}
          seconds={recorder.seconds}
          step={step}
        />
        <SayField
          disabled={step !== null || isRecording}
          inputRef={sayRef}
          onChange={changeSay}
          value={say}
        />
        {say ? null : (
          <div className="grid grid-cols-1 gap-2">
            <p className="text-soft text-sm">Contoh, ketuk untuk memakai</p>
            {examples.map((example) => (
              <button
                className="bg-raised rounded-2xl px-4 py-3 text-left text-[15px] font-semibold"
                data-testid="voice-example"
                disabled={isRecording}
                key={example}
                onClick={() => {
                  changeSay(example);
                  sayRef.current?.focus();
                }}
                type="button"
              >
                “{example}”
              </button>
            ))}
          </div>
        )}
      </div>
    </Sheet>
  );
}

function VoiceReview({
  activeCoupleSpace: couple,
  categories,
  drafts,
  onClose,
  open,
  say,
  setDrafts,
  wallets,
}: VoiceModalProps & {
  drafts: Drafts;
  say: string;
  setDrafts: (drafts: Drafts | null) => void;
}) {
  const context = getDraftContext(drafts, { categories, couple, wallets });
  const saving = useDraftSaving({ onClose, setDrafts, source: "voice" });
  const guard = useDiscardGuard(true, onClose);
  const count = countDrafts(drafts);
  return (
    <Sheet
      footer={
        guard.isAsking ? (
          <DiscardPrompt onDiscard={onClose} onKeep={guard.keepEditing} />
        ) : (
          <div className="grid grid-cols-1 gap-3">
            {saving.error ? (
              <Notice testId="voice-error">{saving.error}</Notice>
            ) : null}
            {count > 0 ? (
              <button
                className="btn btn-primary"
                data-testid="voice-save-btn"
                disabled={saving.busy}
                onClick={() => void saving.save(drafts, context)}
                type="button"
              >
                {saving.busy ? "Menyimpan" : `Simpan ${count} catatan`}
              </button>
            ) : null}
            <button
              className="btn"
              data-testid="voice-again-btn"
              disabled={saving.busy}
              onClick={() => setDrafts(null)}
              type="button"
            >
              <Mic aria-hidden="true" className="h-4.5 w-4.5" />
              Ulangi atau ubah kalimat
            </button>
          </div>
        )
      }
      locked={saving.busy}
      onClose={guard.requestClose}
      open={open}
      testId="voice-modal"
      title="Sudah benar?"
      tone="plum"
    >
      <p className="text-soft mb-4 break-words">“{say.trim()}”</p>
      {count + drafts.settlements.length > 0 ? (
        <DraftReview
          context={context}
          drafts={drafts}
          onChange={(next) => {
            saving.setError(null);
            guard.keepEditing();
            setDrafts(next);
          }}
        />
      ) : (
        <EmptyState title="Semuanya sudah dibuang">
          Ulangi atau ubah kalimatnya untuk mencatat yang lain.
        </EmptyState>
      )}
    </Sheet>
  );
}

function RecordButton({
  onStart,
  onStop,
  seconds,
  step,
}: {
  onStart: () => void;
  onStop: () => void;
  seconds: number | null;
  step: Step | null;
}) {
  const isRecording = seconds !== null;
  const Icon = isRecording ? Square : Mic;
  let status = "Bisa beberapa catatan sekaligus";
  if (step) {
    status = STEP_LABEL[step];
  } else if (isRecording) {
    status = "Ketuk lagi kalau sudah selesai";
  }
  return (
    <div className="flex flex-col items-center gap-3">
      <button
        aria-label={isRecording ? "Selesai merekam" : "Mulai merekam"}
        className="border-ink bg-bata text-ink flex h-28 w-28 items-center justify-center rounded-full border-[2.5px] shadow-[4px_4px_0_var(--color-ink)] active:translate-0.5 disabled:opacity-55"
        data-testid="voice-record-btn"
        disabled={step !== null}
        onClick={isRecording ? onStop : onStart}
        type="button"
      >
        <Icon
          aria-hidden="true"
          className={`h-11 w-11 ${isRecording ? "fill-current" : ""}`}
        />
      </button>
      {isRecording ? (
        <div className="flex items-center gap-3">
          <span aria-hidden="true" className="flex h-8 items-center gap-1">
            {WAVE_DELAYS.map((delay) => (
              <span
                className="voice-wave-bar bg-kuning h-4 w-1 rounded-full"
                key={delay}
                style={{ animationDelay: `${delay}ms` }}
              />
            ))}
          </span>
          <span
            className="font-display text-xl font-semibold tabular-nums"
            role="timer"
          >
            {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}
          </span>
        </div>
      ) : null}
      <p className="text-soft" role="status">
        {status}
      </p>
    </div>
  );
}

function SayField({
  disabled,
  inputRef,
  onChange,
  value,
}: {
  disabled: boolean;
  inputRef: React.Ref<HTMLTextAreaElement>;
  onChange: (value: string) => void;
  value: string;
}) {
  const id = useId();
  return (
    <div>
      <label className="field-label" htmlFor={id}>
        Atau ketik di sini
      </label>
      <textarea
        className="field resize-none"
        data-testid="voice-say-input"
        id={id}
        maxLength={MAX_LENGTH}
        onChange={(event) => onChange(event.target.value)}
        placeholder="Misalnya beli kopi 25 ribu pakai Tunai"
        readOnly={disabled}
        ref={inputRef}
        rows={3}
        value={value}
      />
    </div>
  );
}
