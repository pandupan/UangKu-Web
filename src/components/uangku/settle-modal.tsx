"use client";

import { CheckCircle2, ImagePlus, ShieldCheck, X, XCircle } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Spinner } from "@/components/ui/spinner";
import { formatIDR } from "@/lib/accounting";
import {
  apiFetch,
  dispatchUangkuRefresh,
  getFileUrlFromKey,
  uploadImageFile,
} from "./api";
import type { TransactionItem, WalletItem } from "./types";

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
    return "Pilih Dompet tujuan penerima dana";
  }
  if (mode === "MARK_PAID") {
    return "Pilih Dompet yang kamu pakai untuk membayar";
  }
  return tx.type === "RECEIVABLE"
    ? "Pilih Dompet penerima pelunasan"
    : "Pilih Dompet untuk membayar Hutang";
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
        className="sticker-btn rounded-full bg-[#2E2D38] px-4 py-2 text-sm font-bold text-[#FAF8F4]"
        disabled={submitting}
        onClick={onClose}
        type="button"
      >
        Batal
      </button>

      {mode === "CONFIRM" ? (
        <>
          <button
            className="sticker-btn inline-flex items-center gap-1.5 rounded-full bg-[#E85D26] px-4 py-2 text-sm font-bold text-[#111111]"
            data-testid="settle-reject-btn"
            disabled={submitting}
            onClick={() => onAction("REJECT")}
            type="button"
          >
            <XCircle className="h-4 w-4" />
            Tolak
          </button>
          <button
            className="sticker-btn inline-flex items-center gap-1.5 rounded-full bg-[#8AE8A8] px-5 py-2 text-sm font-bold text-[#111111]"
            data-testid="settle-confirm-btn"
            disabled={submitting}
            onClick={() => onAction("CONFIRM")}
            type="button"
          >
            {submitting ? (
              <Spinner size={14} />
            ) : (
              <ShieldCheck className="h-4 w-4" />
            )}
            Konfirmasi Terima
          </button>
        </>
      ) : null}

      {mode === "MARK_PAID" ? (
        <button
          className="sticker-btn inline-flex items-center gap-1.5 rounded-full bg-[#FFD54F] px-5 py-2 text-sm font-bold text-[#111111]"
          data-testid="settle-mark-paid-submit-btn"
          disabled={submitting || uploading}
          onClick={() => onAction("MARK_PAID")}
          type="button"
        >
          {submitting ? (
            <Spinner size={14} />
          ) : (
            <CheckCircle2 className="h-4 w-4" />
          )}
          Kirim Konfirmasi Bayar
        </button>
      ) : null}

      {mode === "SETTLE_EXTERNAL" ? (
        <button
          className="sticker-btn inline-flex items-center gap-1.5 rounded-full bg-[#8AE8A8] px-5 py-2 text-sm font-bold text-[#111111]"
          data-testid="settle-external-submit-btn"
          disabled={submitting}
          onClick={() => onAction("SETTLE_EXTERNAL")}
          type="button"
        >
          {submitting ? (
            <Spinner size={14} />
          ) : (
            <CheckCircle2 className="h-4 w-4" />
          )}
          Tandai Lunas
        </button>
      ) : null}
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
  const usableWallets = wallets.filter((w) => !w.isArchived);
  const defaultWalletId = usableWallets[0]?.id ?? "";
  const [selectedWalletId, setSelectedWalletId] = useState<string>("");
  const [proofKey, setProofKey] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const transactionId = transaction?.id ?? null;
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
        err instanceof Error ? err.message : "Gagal mengunggah Lampiran Bukti."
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
      setError("Silakan pilih Dompet terlebih dahulu.");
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

  return (
    <div
      aria-modal="true"
      className="fixed inset-0 z-[65] flex items-center justify-center bg-black/75 p-4"
      data-testid="settle-modal"
      role="dialog"
    >
      <div className="sticker-card-lg w-full max-w-md overflow-hidden rounded-3xl bg-[#222226]">
        <div className="bg-plum-dots flex items-center justify-between border-b-[2.5px] border-[#111111] px-5 py-4">
          <div>
            <h2 className="font-display text-xl font-bold text-[#FAF8F4]">
              {getModalHeading(mode, transaction)}
            </h2>
            <p className="text-xs text-[#D0CCDC]">{transaction.description}</p>
          </div>
          <button
            aria-label="Tutup modal pelunasan"
            className="sticker-btn flex h-9 w-9 items-center justify-center rounded-full bg-white text-[#111111]"
            onClick={onClose}
            type="button"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          {/* Summary Box */}
          <div className="rounded-2xl border-2 border-[#111111] bg-[#161618] p-4">
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs font-semibold text-[#A8A4B3]">
                {transaction.type === "RECEIVABLE"
                  ? "Dari Pihak"
                  : "Kepada Pihak"}
              </span>
              <span className="text-sm font-bold text-[#FAF8F4]">
                {transaction.counterpartyUser?.name ??
                  transaction.counterpartyName ??
                  "Pihak terkait"}
              </span>
            </div>
            <div className="mt-2 flex items-center justify-between gap-3">
              <span className="text-xs font-semibold text-[#A8A4B3]">
                Nominal Pelunasan
              </span>
              <span className="font-display text-2xl font-bold text-[#FFD54F] tabular-nums">
                {formatIDR(transaction.amount)}
              </span>
            </div>
          </div>

          {/* Info explanation */}
          {mode === "MARK_PAID" && (
            <div className="rounded-2xl border-2 border-[#111111] bg-[#FFD54F] p-3 text-xs font-semibold text-[#111111]">
              Saldo Dompet kamu dan pasangan belum berubah sampai pasanganmu
              menekan <strong>Konfirmasi Terima</strong>.
            </div>
          )}

          {mode === "CONFIRM" && (
            <div className="rounded-2xl border-2 border-[#111111] bg-[#8AE8A8] p-3 text-xs font-semibold text-[#111111]">
              Saat kamu menekan <strong>Konfirmasi Terima</strong>, saldo Dompet
              pembayar otomatis berkurang dan saldo Dompet pilihanmu bertambah{" "}
              {formatIDR(transaction.amount)}.
            </div>
          )}

          {/* Existing settlement proof for CONFIRM mode */}
          {mode === "CONFIRM" && existingProof && (
            <div className="space-y-1.5">
              <span className="block text-xs font-bold text-[#D0CCDC]">
                Lampiran Bukti dari Pasangan
              </span>
              {/* biome-ignore lint/performance/noImgElement: User-uploaded settlement proof served via /api/files */}
              <img
                alt="Lampiran Bukti Pelunasan"
                className="max-h-44 w-full rounded-2xl border-2 border-[#111111] bg-[#161618] object-contain"
                height={176}
                src={getFileUrlFromKey(existingProof)}
                width={320}
              />
            </div>
          )}

          {/* Wallet Selector */}
          <div>
            <label
              className="mb-1.5 block text-xs font-bold text-[#FAF8F4]"
              htmlFor="settle-wallet-select"
            >
              {getWalletPrompt(mode, transaction)}
            </label>
            <select
              className="w-full rounded-xl border-2 border-[#111111] bg-[#FAF8F4] px-3.5 py-2.5 text-sm font-bold text-[#111111] focus:ring-2 focus:ring-[#FFD54F] focus:outline-none"
              data-testid="settle-wallet-select"
              id="settle-wallet-select"
              onChange={(e) => setSelectedWalletId(e.target.value)}
              value={selectedWalletId}
            >
              {usableWallets.map((wallet) => (
                <option key={wallet.id} value={wallet.id}>
                  {wallet.name} ({formatIDR(wallet.balance)})
                </option>
              ))}
            </select>
          </div>

          {/* Optional Proof Upload for MARK_PAID */}
          {mode === "MARK_PAID" && (
            <div className="space-y-2">
              <span className="block text-xs font-bold text-[#FAF8F4]">
                Lampiran Bukti Transfer (Opsional)
              </span>
              {proofKey ? (
                <div className="flex items-center justify-between gap-3 rounded-xl border-2 border-[#111111] bg-[#161618] p-2.5">
                  <div className="flex items-center gap-2.5">
                    {/* biome-ignore lint/performance/noImgElement: Preview of uploaded settlement proof */}
                    <img
                      alt="Pratinjau bukti pelunasan"
                      className="h-12 w-12 rounded-lg border border-[#111111] object-cover"
                      height={48}
                      src={getFileUrlFromKey(proofKey)}
                      width={48}
                    />
                    <span className="text-xs font-semibold text-[#8AE8A8]">
                      Lampiran Bukti terunggah
                    </span>
                  </div>
                  <button
                    className="rounded-full bg-[#2A2A34] px-2.5 py-1 text-xs font-bold text-[#FAF8F4]"
                    onClick={() => setProofKey(null)}
                    type="button"
                  >
                    Hapus
                  </button>
                </div>
              ) : (
                <label className="sticker-btn flex cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#2E2D38] px-4 py-2.5 text-xs font-bold text-[#FAF8F4]">
                  {uploading ? (
                    <Spinner size={14} />
                  ) : (
                    <ImagePlus className="h-4 w-4 text-[#FFD54F]" />
                  )}
                  <span>
                    {uploading
                      ? "Mengunggah..."
                      : "Unggah Foto Bukti (Opsional)"}
                  </span>
                  <input
                    accept="image/jpeg,image/png,image/webp,image/gif"
                    className="sr-only"
                    data-testid="settle-proof-input"
                    disabled={uploading}
                    onChange={handleFileChange}
                    type="file"
                  />
                </label>
              )}
            </div>
          )}

          {error ? (
            <div className="rounded-xl border-2 border-[#111111] bg-[#E85D26] px-3.5 py-2.5 text-xs font-bold text-[#111111]">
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
