"use client";

import { useState } from "react";
import { formatIDR } from "@/lib/accounting";
import { apiFetch, dispatchUangkuRefresh, getFileUrlFromKey } from "./api";
import { WalletField } from "./choice-field";
import { Notice } from "./controls";
import { PhotoField } from "./photo-field";
import { Sheet } from "./sheet";
import { getCounterpartyName } from "./transaction-row";
import type { TransactionItem, WalletItem } from "./types";

export type SettleModalMode = "SETTLE_EXTERNAL" | "MARK_PAID" | "CONFIRM";

interface SettleModalProps {
  mode: SettleModalMode;
  onClose: () => void;
  onSuccess?: () => void;
  transaction: TransactionItem | null;
  wallets: readonly WalletItem[];
}

const SUBMIT = {
  SETTLE_EXTERNAL: {
    label: "Tandai lunas",
    testId: "settle-external-submit-btn",
  },
  MARK_PAID: {
    label: "Tandai sudah dibayar",
    testId: "settle-mark-paid-submit-btn",
  },
  CONFIRM: { label: "Uang sudah masuk", testId: "settle-confirm-btn" },
} as const;

/** Halaman boleh memasangnya terus dan mengisi `transaction` saat dibutuhkan. */
export function SettleModal({ transaction, ...props }: SettleModalProps) {
  return transaction ? (
    <SettleSheet key={transaction.id} transaction={transaction} {...props} />
  ) : null;
}

function getHint(mode: SettleModalMode, isReceiving: boolean, name: string) {
  if (mode === "MARK_PAID") {
    return `Saldo belum berubah sampai ${name} memastikan uangnya masuk.`;
  }
  if (mode === "CONFIRM") {
    return `Saldo dompet ini bertambah dan saldo ${name} berkurang.`;
  }
  return `Saldo dompet ini akan ${isReceiving ? "bertambah" : "berkurang"}.`;
}

function SettleSheet({
  mode,
  onClose,
  onSuccess,
  transaction: tx,
  wallets,
}: SettleModalProps & { transaction: TransactionItem }) {
  const usableWallets = wallets.filter((wallet) => !wallet.isArchived);
  const [pickedWalletId, setPickedWalletId] = useState("");
  const [proofKey, setProofKey] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const walletId = pickedWalletId || (usableWallets[0]?.id ?? "");
  const name = getCounterpartyName(tx) ?? "Dia";
  // Spasi tak terputus, supaya "Rp" tidak tertinggal di baris sebelumnya.
  const amount = formatIDR(tx.amount).replace(" ", "\u00a0");
  const isReceiving = tx.type === "RECEIVABLE";
  const submit = SUBMIT[mode];

  async function send(action: SettleModalMode | "REJECT") {
    if (action !== "REJECT" && !walletId) {
      setError("Pilih dompetnya dulu.");
      return;
    }
    setError(null);
    setSaving(true);
    try {
      await apiFetch(`/api/transactions/${tx.id}/settle`, {
        method: "POST",
        body: JSON.stringify({
          action,
          proofKey: action === "MARK_PAID" ? proofKey : undefined,
          walletId: action === "REJECT" ? undefined : walletId,
        }),
      });
      onClose();
      dispatchUangkuRefresh();
      onSuccess?.();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Pelunasan belum tersimpan. Coba lagi ya."
      );
      setSaving(false);
    }
  }

  return (
    <Sheet
      footer={
        <div className="grid grid-cols-1 gap-3">
          {error ? <Notice>{error}</Notice> : null}
          <button
            className="btn btn-mint"
            data-testid={submit.testId}
            disabled={saving || uploading}
            onClick={() => void send(mode)}
            type="button"
          >
            {submit.label}
          </button>
          {mode === "CONFIRM" ? (
            <button
              className="btn btn-danger"
              data-testid="settle-reject-btn"
              disabled={saving}
              onClick={() => void send("REJECT")}
              type="button"
            >
              Uang belum masuk
            </button>
          ) : null}
        </div>
      }
      locked={saving}
      onClose={onClose}
      open
      testId="settle-modal"
      title={
        isReceiving
          ? `${name} sudah bayar ${amount}`
          : `Kamu sudah bayar ${name} ${amount}`
      }
    >
      <div className="grid grid-cols-1 gap-4">
        <p className="text-soft break-words">Untuk {tx.description}</p>
        {mode === "CONFIRM" && tx.settlementProofKey ? (
          <a
            href={getFileUrlFromKey(tx.settlementProofKey)}
            rel="noopener noreferrer"
            target="_blank"
          >
            {/* biome-ignore lint/performance/noImgElement: foto milik pengguna dari /api/files */}
            <img
              alt={`Bukti bayar dari ${name}`}
              className="max-h-48 rounded-2xl object-contain"
              height={192}
              src={getFileUrlFromKey(tx.settlementProofKey)}
              width={320}
            />
          </a>
        ) : null}
        <div>
          <WalletField
            label={isReceiving ? "Masuk ke dompet" : "Bayar dari dompet"}
            onChange={setPickedWalletId}
            spending={isReceiving ? 0 : tx.amount}
            testId="settle-wallet-select"
            value={walletId}
            wallets={usableWallets}
          />
          <p className="text-soft mt-3 text-[15px]">
            {getHint(mode, isReceiving, name)}
          </p>
        </div>
        {mode === "MARK_PAID" ? (
          <PhotoField
            folder="settlement"
            label="Lampirkan bukti bayar"
            onBusyChange={setUploading}
            onChange={setProofKey}
            testId="settle-proof-input"
            value={proofKey}
          />
        ) : null}
      </div>
    </Sheet>
  );
}
