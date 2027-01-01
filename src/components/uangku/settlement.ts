import type { SettleModalMode } from "./settle-modal";
import type { TransactionItem } from "./types";

export interface SettleAction {
  /** Penerima boleh menolak bila uangnya belum masuk. */
  canReject?: boolean;
  label: string;
  mode: SettleModalMode;
}

/**
 * Langkah pelunasan yang boleh dilakukan pengguna ini, atau null.
 * Catatan berpasangan (dengan teman atau pasangan) butuh dua langkah:
 * yang berhutang menandai sudah bayar, lalu penerima mengonfirmasi.
 */
export function getSettleAction(
  tx: TransactionItem,
  currentUserId: string,
  activeCoupleSpaceId: string | null
): SettleAction | null {
  const isDebtRecord = tx.type === "DEBT" || tx.type === "RECEIVABLE";
  if (
    !isDebtRecord ||
    tx.debtStatus === "SETTLED" ||
    tx.userId !== currentUserId
  ) {
    return null;
  }

  const inActiveSpace =
    activeCoupleSpaceId !== null && tx.coupleSpaceId === activeCoupleSpaceId;
  const isPaired =
    Boolean(tx.counterpartyUserId) &&
    (Boolean(tx.linkedTransactionId) || inActiveSpace);

  if (!isPaired) {
    return {
      mode: "SETTLE_EXTERNAL",
      label: tx.type === "RECEIVABLE" ? "Sudah dibayar" : "Sudah kubayar",
    };
  }
  if (tx.type === "DEBT" && tx.debtStatus === "UNPAID") {
    return { mode: "MARK_PAID", label: "Sudah kubayar" };
  }
  if (tx.type === "RECEIVABLE" && tx.debtStatus === "PENDING_CONFIRMATION") {
    return { mode: "CONFIRM", label: "Uang sudah masuk", canReject: true };
  }
  return null;
}

/** Catatan yang terhubung ke orang lain atau sedang dilunasi tidak bisa diubah isinya. */
export function canEditTransaction(
  tx: TransactionItem,
  currentUserId: string
): boolean {
  return (
    tx.userId === currentUserId &&
    !tx.linkedTransactionId &&
    tx.debtStatus !== "SETTLED" &&
    tx.debtStatus !== "PENDING_CONFIRMATION"
  );
}
