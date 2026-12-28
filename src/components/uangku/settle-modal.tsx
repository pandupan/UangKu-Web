"use client";

import { CheckCircle2, ImagePlus, ShieldCheck, X, XCircle } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Spinner } from "@/components/ui/spinner";
import { formatIDR } from "@/lib/accounting";
import {
  apiFetch,
  dispatchUangkuRefresh,
  getFileUrlFromKey,
  uploadImageFile,
  useModalEntered,
} from "./api";
import type { StickerSelectOption } from "./sticker-select";
import { StickerSelect } from "./sticker-select";
import type { TransactionItem, WalletItem } from "./types";
import { WalletIcon } from "./wallet-icons";

export type SettleModalMode = "SETTLE_EXTERNAL" | "MARK_PAID" | "CONFIRM";

interface SettleModalProps {
  mode: SettleModalMode;
  onClose: () => void;
  onSuccess?: () => void;
  transaction: TransactionItem | null;
  wallets: readonly WalletItem[];
}

function getModalHeading(mode: SettleModalMode, tx: TransactionItem): string {
  if (mode === "CONFIRM") {
    return "Konfirmasi Pelunasan";
  }
  if (mode === "MARK_PAID") {
    return "Tandai Sudah Bayar";
  }
  return tx.type === "RECEIVABLE"
    ? "Tandai Piutang Lunas"
    : "Tandai Hutang Lunas";
}

function getWalletPrompt(mode: SettleModalMode, tx: TransactionItem): string {
  if (mode === "CONFIRM") {
    return "Pilih dompet penerima dana";
  }
  if (mode === "MARK_PAID") {
    return "Pilih dompet yang dipakai membayar";
  }
  return tx.type === "RECEIVABLE"
    ? "Pilih dompet penerima pelunasan"
    : "Pilih dompet untuk membayar hutang";
}

function SettleModalActions({
  mode,
  submitting,
  uploading,
  onClose,
  onAction,
}: {
  mode: SettleModalMode;
  onAction: (
    action: "SETTLE_EXTERNAL" | "MARK_PAID" | "CONFIRM" | "REJECT"
  ) => void;
  onClose: () => void;
  submitting: boolean;
  uploading: boolean;
}) {
  return (
    <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
      <button
        className="sticker-btn t-btn t-focus min-h-10 cursor-pointer rounded-full bg-[#2E2D38] px-4 py-2 text-sm font-bold text-[#FAF8F4]"
        disabled={submitting}
        onClick={onClose}
        type="button"
      >
        Batal
      </button>

      {mode === "CONFIRM" ? (
        <>
          <button
            className="sticker-btn t-btn t-focus inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full bg-[#E85D26] px-4 py-2 text-sm font-bold text-[#111111]"
            data-testid="settle-reject-btn"
            disabled={submitting}
            onClick={() => onAction("REJECT")}
            type="button"
          >
            <XCircle aria-hidden="true" className="h-4 w-4 shrink-0" />
            <span>Tolak</span>
          </button>
          <button
            className="sticker-btn t-btn t-focus inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full bg-[#8AE8A8] px-5 py-2 text-sm font-bold text-[#111111]"
            data-testid="settle-confirm-btn"
            disabled={submitting}
            onClick={() => onAction("CONFIRM")}
            type="button"
          >
            {submitting ? (
              <Spinner size={14} />
            ) : (
              <ShieldCheck aria-hidden="true" className="h-4 w-4 shrink-0" />
            )}
            <span>Konfirmasi Terima</span>
          </button>
        </>
      ) : null}

      {mode === "MARK_PAID" ? (
        <button
          className="sticker-btn t-btn t-focus inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full bg-[#FFD54F] px-5 py-2 text-sm font-bold text-[#111111]"
          data-testid="settle-mark-paid-submit-btn"
          disabled={submitting || uploading}
          onClick={() => onAction("MARK_PAID")}
          type="button"
        >
          {submitting ? (
            <Spinner size={14} />
          ) : (
            <CheckCircle2 aria-hidden="true" className="h-4 w-4 shrink-0" />
          )}
          <span>Kirim Konfirmasi Bayar</span>
        </button>
      ) : null}

      {mode === "SETTLE_EXTERNAL" ? (
        <button
          className="sticker-btn t-btn t-focus inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full bg-[#8AE8A8] px-5 py-2 text-sm font-bold text-[#111111]"
          data-testid="settle-external-submit-btn"
          disabled={submitting}
          onClick={() => onAction("SETTLE_EXTERNAL")}
          type="button"
        >
          {submitting ? (
            <Spinner size={14} />
          ) : (
            <CheckCircle2 aria-hidden="true" className="h-4 w-4 shrink-0" />
          )}
          <span>Tandai Lunas</span>
        </button>
      ) : null}
    </div>
  );
}

function SettleProofUploadField({
  proofKey,
  uploading,
  onClear,
  onUpload,
}: {
  onClear: () => void;
  onUpload: (event: React.ChangeEvent<HTMLInputElement>) => void;
  proofKey: string | null;
  uploading: boolean;
}) {
  return (
    <div className="space-y-2">
      <span className="block text-xs font-bold text-[#FAF8F4]">
        Foto bukti transfer (opsional)
      </span>
      {proofKey ? (
        <div className="flex items-center justify-between gap-3 rounded-2xl border-2 border-[#111111] bg-[#161618] p-2">
          <div className="flex min-w-0 items-center gap-2.5">
            {/* biome-ignore lint/performance/noImgElement: Preview of uploaded settlement proof */}
            <img
              alt="Pratinjau bukti pelunasan"
              className="h-12 w-12 shrink-0 rounded-lg border border-[#111111] object-cover outline-1 -outline-offset-1 outline-white/10"
              height={48}
              src={getFileUrlFromKey(proofKey)}
              width={48}
            />
            <span className="truncate text-xs font-semibold text-[#8AE8A8]">
              Foto bukti terunggah
            </span>
          </div>
          <button
            className="t-btn t-focus shrink-0 rounded-full bg-[#2A2A34] px-3 py-1.5 text-xs font-bold text-[#FAF8F4] hover:bg-[#3A3A48]"
            onClick={onClear}
            type="button"
          >
            Hapus
          </button>
        </div>
      ) : (
        <label className="sticker-btn t-btn flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#2E2D38] px-4 py-2.5 text-xs font-bold text-[#FAF8F4] focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[#FFD54F]">
          {uploading ? (
            <Spinner size={14} />
          ) : (
            <ImagePlus
              aria-hidden="true"
              className="h-4 w-4 shrink-0 text-[#FFD54F]"
            />
          )}
          <span>{uploading ? "Mengunggah..." : "Unggah Foto Bukti"}</span>
          <input
            accept="image/jpeg,image/png,image/webp,image/gif"
            className="sr-only"
            data-testid="settle-proof-input"
            disabled={uploading}
            onChange={onUpload}
            type="file"
          />
        </label>
      )}
    </div>
  );
}

export function SettleModal({
  transaction,
  mode,
  wallets,
  onClose,
  onSuccess,
}: SettleModalProps) {
  const usableWallets = useMemo(
    () => wallets.filter((w) => !w.isArchived),
    [wallets]
  );
  const walletOptions = useMemo<StickerSelectOption[]>(
    () =>
      usableWallets.map((wallet) => ({
        value: wallet.id,
        label: wallet.name,
        subtitle: formatIDR(wallet.balance),
        icon: <WalletIcon icon={wallet.icon} size="xs" type={wallet.type} />,
      })),
    [usableWallets]
  );

  const defaultWalletId = usableWallets[0]?.id ?? "";
  const [selectedWalletId, setSelectedWalletId] = useState<string>("");
  const [proofKey, setProofKey] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const transactionId = transaction?.id ?? null;
  const entered = useModalEntered(Boolean(transactionId));
  const lastTxIdRef = useRef<string | null>(null);
  const defaultWalletRef = useRef(defaultWalletId);
  defaultWalletRef.current = defaultWalletId;

  useEffect(() => {
    if (!transactionId) {
      lastTxIdRef.current = null;
      return;
    }
    if (lastTxIdRef.current === transactionId) {
      return;
    }
    lastTxIdRef.current = transactionId;
    setSelectedWalletId(defaultWalletRef.current);
    setProofKey(null);
    setError(null);
  }, [transactionId]);

  useEffect(() => {
    if (transactionId && !selectedWalletId && defaultWalletId) {
      setSelectedWalletId(defaultWalletId);
    }
  }, [transactionId, selectedWalletId, defaultWalletId]);

  useEffect(() => {
    if (!transactionId) {
      return;
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !submitting) {
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [transactionId, submitting, onClose]);

  if (!transaction) {
    return null;
  }

  async function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }
    setError(null);
    setUploading(true);
    try {
      const uploaded = await uploadImageFile(file, "settlement");
      setProofKey(uploaded.key);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Gagal mengunggah foto bukti."
      );
    } finally {
      setUploading(false);
      event.target.value = "";
    }
  }

  async function handleAction(
    action: "SETTLE_EXTERNAL" | "MARK_PAID" | "CONFIRM" | "REJECT"
  ) {
    if (!transaction) {
      return;
    }
    if (action !== "REJECT" && !selectedWalletId) {
      setError("Pilih dompet terlebih dahulu.");
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      await apiFetch(`/api/transactions/${transaction.id}/settle`, {
        method: "POST",
        body: JSON.stringify({
          action,
          walletId: action === "REJECT" ? undefined : selectedWalletId,
          proofKey: action === "MARK_PAID" ? proofKey : undefined,
        }),
      });
      dispatchUangkuRefresh();
      onSuccess?.();
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Gagal memproses pelunasan."
      );
    } finally {
      setSubmitting(false);
    }
  }

  const existingProof = transaction.settlementProofKey;
  const counterpartyLabel =
    transaction.counterpartyUser?.name ??
    transaction.counterpartyName ??
    "pihak terkait";

  return (
    <div
      aria-labelledby="settle-modal-title"
      aria-modal="true"
      className={`t-modal-backdrop fixed inset-0 z-[65] flex items-center justify-center bg-black/75 p-4 ${entered ? "is-open" : ""}`}
      data-testid="settle-modal"
      role="dialog"
    >
      <div
        className={`t-modal sticker-card-lg flex max-h-[92vh] w-full max-w-md flex-col overflow-hidden rounded-3xl bg-[#222226] ${entered ? "is-open" : ""}`}
      >
        <div className="bg-plum-dots flex items-center justify-between gap-3 border-b-[2.5px] border-[#111111] px-5 py-4">
          <div className="min-w-0">
            <h2
              className="font-display text-xl font-bold text-[#FAF8F4]"
              id="settle-modal-title"
            >
              {getModalHeading(mode, transaction)}
            </h2>
            <p className="truncate text-xs text-[#D0CCDC]">
              {transaction.description}
            </p>
          </div>
          <button
            aria-label="Tutup jendela pelunasan"
            className="sticker-btn t-btn t-focus flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full bg-white text-[#111111]"
            onClick={onClose}
            type="button"
          >
            <X aria-hidden="true" className="h-4 w-4 shrink-0" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto overscroll-contain p-5">
          {/* Summary Box */}
          <div className="rounded-2xl border-2 border-[#111111] bg-[#161618] p-4">
            <div className="flex items-center justify-between gap-3">
              <span className="shrink-0 text-xs font-semibold text-[#A8A4B3]">
                {transaction.type === "RECEIVABLE"
                  ? "Dari Pihak"
                  : "Kepada Pihak"}
              </span>
              <span className="min-w-0 truncate text-sm font-bold text-[#FAF8F4]">
                {counterpartyLabel}
              </span>
            </div>
            <div className="mt-2 flex items-center justify-between gap-3">
              <span className="shrink-0 text-xs font-semibold text-[#A8A4B3]">
                Nominal Pelunasan
              </span>
              <span className="font-display shrink-0 text-2xl font-bold text-[#FFD54F] tabular-nums">
                {formatIDR(transaction.amount)}
              </span>
            </div>
          </div>

          {mode === "MARK_PAID" ? (
            <div className="rounded-2xl border-2 border-[#111111] bg-[#FFD54F] p-3 text-xs font-semibold text-[#111111]">
              Saldo dompet kamu dan {counterpartyLabel} belum berubah sampai{" "}
              {counterpartyLabel} menekan <strong>Konfirmasi Terima</strong>.
            </div>
          ) : null}

          {mode === "CONFIRM" ? (
            <div className="rounded-2xl border-2 border-[#111111] bg-[#8AE8A8] p-3 text-xs font-semibold text-[#111111]">
              Saat kamu menekan <strong>Konfirmasi Terima</strong>, saldo dompet{" "}
              {counterpartyLabel} otomatis berkurang dan saldo dompet pilihanmu
              bertambah {formatIDR(transaction.amount)}.
            </div>
          ) : null}

          {mode === "CONFIRM" && existingProof ? (
            <div className="space-y-1.5">
              <span className="block text-xs font-bold text-[#D0CCDC]">
                Foto bukti dari {counterpartyLabel}
              </span>
              {/* biome-ignore lint/performance/noImgElement: User-uploaded settlement proof served via /api/files */}
              <img
                alt="Lampiran Bukti Pelunasan"
                className="max-h-44 w-full rounded-2xl border-2 border-[#111111] bg-[#161618] object-contain outline-1 -outline-offset-1 outline-white/10"
                height={176}
                src={getFileUrlFromKey(existingProof)}
                width={320}
              />
            </div>
          ) : null}

          {/* Wallet Selector */}
          <div>
            <label
              className="mb-1.5 block text-xs font-bold text-[#FAF8F4]"
              htmlFor="settle-wallet-select"
            >
              {getWalletPrompt(mode, transaction)}
            </label>
            <StickerSelect
              id="settle-wallet-select"
              onChange={setSelectedWalletId}
              options={walletOptions}
              placeholder="Pilih dompet"
              triggerTestId="settle-wallet-select"
              value={selectedWalletId}
            />
          </div>

          {/* Optional Proof Upload for MARK_PAID */}
          {mode === "MARK_PAID" ? (
            <SettleProofUploadField
              onClear={() => setProofKey(null)}
              onUpload={handleFileChange}
              proofKey={proofKey}
              uploading={uploading}
            />
          ) : null}

          {error ? (
            <div
              className="rounded-xl border-2 border-[#111111] bg-[#E85D26] px-3.5 py-2.5 text-xs font-bold text-[#111111]"
              role="alert"
            >
              {error}
            </div>
          ) : null}

          <SettleModalActions
            mode={mode}
            onAction={(action) => void handleAction(action)}
            onClose={onClose}
            submitting={submitting}
            uploading={uploading}
          />
        </div>
      </div>
    </div>
  );
}
