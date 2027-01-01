import type { WalletDelta } from "../accounting";
import { calculateCreationDeltas, calculatePatunganSplit } from "../accounting";
import type { CreateTransactionInput } from "../api-types";
import { formatD1Timestamp } from "../d1";
import { ApiError } from "../http";
import { parseTransactionDate } from "../period";
import { isOwnedStorageKey } from "../storage-keys";
import type { WriteContext } from "./context";
import {
  requireCategory,
  requirePartnerWallet,
  requireWallet,
} from "./context";
import type { StoredTransaction } from "./rows";

/** Baris catatan yang akan ditulis, tanpa waktu pembuatan. */
export type TransactionDraft = Omit<
  StoredTransaction,
  "createdAt" | "updatedAt"
>;

/** Baris pertama adalah catatan utama, sisanya catatan yang terhubung dengannya. */
export interface TransactionPlan {
  deltas: WalletDelta[];
  rows: [TransactionDraft, ...TransactionDraft[]];
}

function draft(
  context: WriteContext,
  item: CreateTransactionInput,
  changes: Partial<TransactionDraft>
): TransactionDraft {
  return {
    id: crypto.randomUUID(),
    userId: context.user.id,
    walletId: item.walletId ?? null,
    targetWalletId: null,
    partnerWalletId: null,
    categoryId: requireCategory(context, item.categoryId),
    coupleSpaceId: null,
    type: item.type,
    amount: item.amount,
    description: item.description,
    date: formatD1Timestamp(parseTransactionDate(item.date)),
    receiptKey: item.receiptKey ?? null,
    isCoupleShared: false,
    splitMode: null,
    payerShareAmount: null,
    partnerShareAmount: null,
    counterpartyUserId: null,
    counterpartyName: null,
    debtStatus: null,
    linkedTransactionId: null,
    settlementWalletId: null,
    settlementProofKey: null,
    settledAt: null,
    ...changes,
  };
}

function requirePartner(context: WriteContext) {
  const { partner, spaceId } = context;
  if (!spaceId) {
    throw new ApiError(
      400,
      "Kamu harus berada di Ruang Pasangan aktif untuk mencatat pengeluaran berdua."
    );
  }
  if (!partner) {
    throw new ApiError(
      400,
      "Pasangan belum bergabung ke Ruang Pasangan. Undang pasangan dulu sebelum mencatat pengeluaran berdua."
    );
  }
  return { partner, spaceId };
}

/** Pengeluaran berdua: bayar masing-masing, atau Patungan yang dibayari satu orang. */
function planSharedExpense(
  context: WriteContext,
  item: CreateTransactionInput,
  splitMode: "CUSTOM" | "EACH_PAYS" | "EQUAL"
): TransactionPlan {
  const { partner, spaceId } = requirePartner(context);
  if (!item.walletId) {
    throw new ApiError(400, "Dompet kamu wajib dipilih.");
  }
  requireWallet(context.wallets, item.walletId);

  const shares = calculatePatunganSplit(
    item.amount,
    splitMode,
    item.payerShareAmount,
    item.partnerShareAmount
  );
  const shared = {
    coupleSpaceId: spaceId,
    isCoupleShared: true,
    counterpartyUserId: partner.id,
    counterpartyName: partner.name,
  };
  const main = draft(context, item, {
    ...shared,
    ...shares,
    splitMode,
    partnerWalletId:
      splitMode === "EACH_PAYS"
        ? requirePartnerWallet(context, item.partnerWalletId)
        : null,
  });
  const deltas = calculateCreationDeltas(main);
  if (splitMode === "EACH_PAYS" || shares.partnerShareAmount === 0) {
    return { rows: [main], deltas };
  }

  const receivable = draft(context, item, {
    ...shared,
    type: "RECEIVABLE",
    walletId: null,
    amount: shares.partnerShareAmount,
    description: `Patungan: ${item.description}`,
    debtStatus: "UNPAID",
    linkedTransactionId: main.id,
  });
  return { rows: [main, receivable, mirror(context, receivable)], deltas };
}

/** Catatan yang sama dari sisi pihak lain: piutangku adalah hutangnya. */
function mirror(
  context: WriteContext,
  source: TransactionDraft
): TransactionDraft {
  return {
    ...source,
    id: crypto.randomUUID(),
    userId: source.counterpartyUserId ?? "",
    type: source.type === "DEBT" ? "RECEIVABLE" : "DEBT",
    walletId: null,
    categoryId: null,
    counterpartyUserId: context.user.id,
    counterpartyName: context.user.name,
  };
}

/** Hutang atau piutang dengan pasangan atau teman: dicatat di kedua akun. */
function planLoan(
  context: WriteContext,
  item: CreateTransactionInput
): TransactionPlan {
  const isPartner = item.counterpartyUserId === context.partner?.id;
  const other = isPartner
    ? context.partner
    : context.friends.find(({ id }) => id === item.counterpartyUserId);
  if (!other) {
    throw new ApiError(403, "Pengguna tujuan bukan teman yang terhubung.");
  }
  const main = draft(context, item, {
    walletId: item.type === "RECEIVABLE" ? (item.walletId ?? null) : null,
    coupleSpaceId: isPartner ? context.spaceId : null,
    isCoupleShared: isPartner,
    counterpartyUserId: other.id,
    counterpartyName: other.name,
    debtStatus: "UNPAID",
  });
  if (main.walletId) {
    requireWallet(context.wallets, main.walletId);
  }
  const deltas = calculateCreationDeltas(main);
  const mirrored = {
    ...mirror(context, main),
    linkedTransactionId: main.id,
  };
  return {
    rows: [{ ...main, linkedTransactionId: mirrored.id }, mirrored],
    deltas,
  };
}

function planSimple(
  context: WriteContext,
  item: CreateTransactionInput
): TransactionPlan {
  const isTransfer = item.type === "TRANSFER";
  const isLoan = item.type === "DEBT" || item.type === "RECEIVABLE";
  const wallet = item.walletId
    ? requireWallet(context.wallets, item.walletId)
    : null;
  if (item.targetWalletId) {
    requireWallet(context.wallets, item.targetWalletId);
  }
  const isCoupleShared =
    context.spaceId !== null &&
    (item.isCoupleShared === true || wallet?.type === "SHARED");

  const main = draft(context, item, {
    walletId: item.type === "DEBT" ? null : (item.walletId ?? null),
    targetWalletId: isTransfer ? (item.targetWalletId ?? null) : null,
    ...(isTransfer ? { categoryId: null } : {}),
    coupleSpaceId: isCoupleShared ? context.spaceId : null,
    isCoupleShared,
    splitMode: item.type === "EXPENSE" ? "NONE" : null,
    counterpartyName: item.counterpartyName?.trim() || null,
    debtStatus: isLoan ? "UNPAID" : null,
  });
  return { rows: [main], deltas: calculateCreationDeltas(main) };
}

/** Menyusun baris dan perubahan saldo untuk satu catatan baru, tanpa menyentuh database. */
export function planTransaction(
  context: WriteContext,
  item: CreateTransactionInput
): TransactionPlan {
  if (
    item.receiptKey &&
    !isOwnedStorageKey(item.receiptKey, "receipts", context.user.id)
  ) {
    throw new ApiError(
      403,
      "Lampiran struk bukan milik akun kamu.",
      "INVALID_RECEIPT_KEY"
    );
  }
  if (item.type === "EXPENSE" && item.splitMode && item.splitMode !== "NONE") {
    return planSharedExpense(context, item, item.splitMode);
  }
  const isLoan = item.type === "DEBT" || item.type === "RECEIVABLE";
  if (isLoan && item.counterpartyUserId) {
    return planLoan(context, item);
  }
  return planSimple(context, item);
}
