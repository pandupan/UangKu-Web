"use client";

import { Image as ImageIcon, Pencil, Trash2 } from "lucide-react";
import type { ReactNode } from "react";
import { useState } from "react";
import { formatIDR } from "@/lib/accounting";
import { formatDateID, formatDayLabel } from "@/lib/dates";
import { apiFetch, dispatchUangkuRefresh, getFileUrlFromKey } from "./api";
import { Notice } from "./controls";
import { canEditTransaction, getSettleAction } from "./settlement";
import { Sheet } from "./sheet";
import { useUangkuShell } from "./shell-context";
import { DEBT_STATUS_META, TRANSACTION_TYPE_META } from "./stickers";
import {
  formatSignedAmount,
  getCounterpartyName,
  TransactionIcon,
} from "./transaction-row";
import type { TransactionItem, TransactionUndoSnapshot } from "./types";

const SPLIT_LABEL = {
  EQUAL: "Patungan, bagi rata",
  CUSTOM: "Patungan, porsi diatur",
  EACH_PAYS: "Bayar masing-masing",
} as const;

function getSplitLabel(tx: TransactionItem): string | null {
  if (tx.splitMode && tx.splitMode in SPLIT_LABEL) {
    return SPLIT_LABEL[tx.splitMode as keyof typeof SPLIT_LABEL];
  }
  return tx.isCoupleShared ? "Bersama" : null;
}

function getFacts(tx: TransactionItem): [label: string, value: ReactNode][] {
  const hasShares =
    tx.payerShareAmount !== null && tx.partnerShareAmount !== null;
  const facts: [string, ReactNode][] = [
    ["Jenis", TRANSACTION_TYPE_META[tx.type].label],
    ["Tanggal", `${formatDayLabel(tx.date)}`],
    ["Dompet", tx.wallet?.name],
    ["Ke dompet", tx.targetWallet?.name],
    ["Dompet pasangan", tx.partnerWallet?.name],
    ["Kategori", tx.category?.name],
    [tx.type === "DEBT" ? "Pinjam dari" : "Dengan", getCounterpartyName(tx)],
    ["Berdua", getSplitLabel(tx)],
    [
      "Porsi yang bayar",
      hasShares ? formatIDR(tx.payerShareAmount ?? 0) : null,
    ],
    [
      "Porsi pasangan",
      hasShares ? formatIDR(tx.partnerShareAmount ?? 0) : null,
    ],
    ["Status", tx.debtStatus ? DEBT_STATUS_META[tx.debtStatus].label : null],
    ["Dilunasi", tx.settledAt ? formatDateID(tx.settledAt) : null],
    ["Dompet pelunasan", tx.settlementWallet?.name],
  ];
  return facts.filter(([, value]) => Boolean(value));
}

/** Rincian satu catatan beserta semua aksinya: lunasi, tolak, ubah, hapus, lihat bukti. */
export function TransactionDetail({
  onClose,
  tx,
}: {
  onClose: () => void;
  tx: TransactionItem;
}) {
  const {
    activeCoupleSpace,
    openSettle,
    openTransactionModal,
    showUndoToast,
    user,
  } = useUangkuShell();
  const userId = user?.id ?? "";
  const settle = getSettleAction(tx, userId, activeCoupleSpace?.id ?? null);
  const isOwner = tx.userId === userId;
  const proofs = [
    { key: tx.receiptKey, label: "Lihat foto struk" },
    { key: tx.settlementProofKey, label: "Lihat bukti bayar" },
  ].filter((proof) => proof.key);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(action: () => Promise<void>, fallbackMessage: string) {
    setBusy(true);
    setError(null);
    try {
      await action();
      onClose();
      dispatchUangkuRefresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : fallbackMessage);
      setBusy(false);
    }
  }

  function remove() {
    return run(async () => {
      const { undoSnapshot } = await apiFetch<{
        undoSnapshot?: TransactionUndoSnapshot[];
      }>(`/api/transactions/${tx.id}`, { method: "DELETE" });
      if (undoSnapshot?.length) {
        showUndoToast({
          message: "Catatan dihapus.",
          snapshot: undoSnapshot,
        });
      }
    }, "Catatan belum terhapus. Coba lagi ya.");
  }

  function reject() {
    return run(async () => {
      await apiFetch(`/api/transactions/${tx.id}/settle`, {
        method: "POST",
        body: JSON.stringify({ action: "REJECT" }),
      });
    }, "Belum berhasil ditolak. Coba lagi ya.");
  }

  return (
    <Sheet
      footer={
        <div className="grid grid-cols-1 gap-3">
          {settle ? (
            <button
              className="btn btn-mint"
              data-testid="tx-settle-btn"
              disabled={busy}
              onClick={() => openSettle(tx, settle.mode)}
              type="button"
            >
              {settle.label}
            </button>
          ) : null}
          {settle?.canReject ? (
            <button
              className="btn btn-danger"
              data-testid="tx-reject-btn"
              disabled={busy}
              onClick={() => void reject()}
              type="button"
            >
              Uang belum masuk
            </button>
          ) : null}
          {isOwner ? (
            <div className="flex gap-3">
              {canEditTransaction(tx, userId) ? (
                <button
                  className="btn flex-1"
                  data-testid="tx-edit-btn"
                  disabled={busy}
                  onClick={() => openTransactionModal(null, tx)}
                  type="button"
                >
                  <Pencil aria-hidden="true" className="h-4.5 w-4.5" />
                  Ubah
                </button>
              ) : null}
              <button
                className="btn btn-danger flex-1"
                data-testid="tx-delete-btn"
                disabled={busy}
                onClick={() => void remove()}
                type="button"
              >
                <Trash2 aria-hidden="true" className="h-4.5 w-4.5" />
                Hapus
              </button>
            </div>
          ) : null}
        </div>
      }
      locked={busy}
      onClose={onClose}
      open
      testId="transaction-detail"
      title="Rincian"
    >
      <div className="grid justify-items-center gap-1 pb-5 text-center">
        <TransactionIcon tx={tx} />
        <p className="mt-2 text-lg font-bold wrap-anywhere">{tx.description}</p>
        <p className="font-display text-3xl font-semibold tabular-nums">
          {formatSignedAmount(tx)}
        </p>
      </div>
      <dl className="grid gap-2.5">
        {getFacts(tx).map(([label, value]) => (
          <div className="flex justify-between gap-6" key={label}>
            <dt className="text-soft shrink-0">{label}</dt>
            <dd className="min-w-0 text-right font-bold wrap-anywhere">
              {value}
            </dd>
          </div>
        ))}
      </dl>
      {proofs.map((proof) => (
        <a
          className="btn mt-4 w-full"
          data-testid="tx-view-receipt"
          href={getFileUrlFromKey(proof.key)}
          key={proof.key}
          rel="noopener noreferrer"
          target="_blank"
        >
          <ImageIcon aria-hidden="true" className="h-4.5 w-4.5" />
          {proof.label}
        </a>
      ))}
      {error ? (
        <div className="mt-4">
          <Notice>{error}</Notice>
        </div>
      ) : null}
    </Sheet>
  );
}
